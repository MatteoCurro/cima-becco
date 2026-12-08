#!/usr/bin/env python3
"""Independent source acquisition; only evidence and candidate relations, no publication."""
import argparse,csv,io,json,math,re,time,sqlite3,hashlib,unicodedata,copy
from collections import Counter,defaultdict
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import unquote,urlsplit,quote
from urllib.request import Request,urlopen
from macro_import import Fetcher,details,load_catalog,save,read,table,norm,wd_claim_targets,vals,labels,UA
from collect_first_ascents import hashid,timevalues,crosswalk
ROOT=Path(__file__).resolve().parents[2]
WIKI='https://en.wikipedia.org/w/api.php'
C2C='https://api.camptocamp.org'
# Bounds are sample strata, not administrative boundaries. API bbox is EPSG:3857.
REGIONS=[
 ('western_alps',5.5,43.8,7.6,46.6),
 ('mont_blanc_valais',6.6,45.4,8.5,46.7),
 ('bernese_alps',7.0,46.3,9.3,47.1),
 ('ticino_lombardia',8.2,45.5,10.6,46.7),
 ('graubunden_tyrol',9.4,46.2,12.0,47.6),
 ('dolomites',11.0,45.8,12.9,47.0),
 ('julian_alps',12.6,45.7,14.4,47.0),
 ('northern_eastern_alps',12.0,46.9,16.0,48.2),
 ('apennines_north',9.5,43.0,12.2,45.0),
 ('apennines_central',12.0,41.5,14.7,43.9)]
ACT={'mountain_climbing','rock_climbing','snow_ice_mixed','ice_climbing'}
YEAR=re.compile(r'(?<!\d)(1[5-9]\d{2}|20[0-2]\d)(?!\d)')
QID=re.compile(r'^Q[1-9]\d*$')
LINK=re.compile(r'\[\[([^|\]#]+)(?:#[^|\]]*)?(?:\|[^\]]*)?\]\]')
ASCENT_FIELD=re.compile(r'(?im)^[ \t]*\|[ \t]*(first[_ ]ascent|first[_ ]ascensionists?|first[_ ]ascenders?|first[_ ]climbers?|first[_ ]ascent[_ ]date|first[_ ]ascent[_ ]by|prima[_ ]ascensione|primi[_ ]salitori|erstbesteigung|premi[eè]re[_ ]ascension)[ \t]*=[ \t]*(.*(?:\n(?![ \t]*\||[ \t]*\}\})[^\n]*)*)')
def namestr(s):return str(s or '').strip()
def merc(lon,lat):
    return [6378137*math.radians(lon),6378137*math.log(math.tan(math.pi/4+math.radians(lat)/2))]
def lonlat(p):
    if not isinstance(p,(list,tuple)) or len(p)<2:return None
    x,y=p[:2]
    if not isinstance(x,(int,float)) or not isinstance(y,(int,float)):return None
    return [math.degrees(2*math.atan(math.exp(y/6378137))-math.pi/2),math.degrees(x/6378137)]
def bbox(s):
    _,a,b,c,d=s
    return ','.join(str(round(x)) for x in merc(a,b)+merc(c,d))
def point(doc):
    g=doc.get('geometry') or {};p=g.get('geom')
    if isinstance(p,str):
        try:p=json.loads(p)
        except ValueError:return None
    if isinstance(p,dict) and p.get('type')=='Point':return lonlat(p.get('coordinates'))
def valid_point(p,s):
    if not p:return False
    _,a,b,c,d=s
    return a-.02<=p[1]<=c+.02 and b-.02<=p[0]<=d+.02
def listdocs(x):
    if isinstance(x.get('documents'),list):return x['documents'],x.get('total')
    if isinstance(x.get('routes'),dict):return listdocs(x['routes'])
    raise ValueError('unexpected list schema: '+str(list(x)))
def selected_route(d,region):
    rid=d.get('document_id')
    if not isinstance(rid,int) or not (set(d.get('activities') or []) & ACT):return None
    p=point(d)
    if not valid_point(p,region):return None
    return {'routeId':rid,'region':region[0],'coordinates':p,'activities':d.get('activities'),'titleCandidates':[{'lang':l.get('lang'),'title':l.get('title'),'titlePrefix':l.get('title_prefix')} for l in d.get('locales',[]) if l.get('title')],'version':d.get('version'),'sourceUrl':'https://www.camptocamp.org/routes/'+str(rid),'publicationAllowed':False}
def c2c_collect(fetch,out,errors,limit):
    inventory={};coverage=[];sample=[]
    for region in REGIONS:
        seen={};totals=[];complete=False
        for offset in range(0,200,50):
            try:
                d=fetch(C2C+'/routes',{'bbox':bbox(region),'act':','.join(sorted(ACT)),'limit':50,'offset':offset})
                docs,total=listdocs(d);totals.append(total)
                if not docs:complete=True;break
                for item in docs:
                    rec=selected_route(item,region)
                    if rec:
                        rid=rec['routeId'];seen[rid]=rec
                        if rid not in inventory:inventory[rid]=rec
                if len(docs)<50 or isinstance(total,int) and offset+len(docs)>=total:complete=True;break
            except Exception as e:
                errors.append({'source':'camptocamp','stage':'list','region':region[0],'error':str(e)});break
        coverage.append({'region':region[0],'observedTotals':totals,'eligibleUniqueRoutes':len(seen),'listingCompleteWithinCap':complete})
        # Spread detail acquisition geographically; dedup route IDs.
        sample.extend(list(seen)[:limit])
        print('C2C listing',region[0],len(seen),totals,flush=True)
    table(out,'c2c_route_inventory',list(inventory.values()));table(out,'c2c_coverage',coverage)
    rows=[];detail_count=0;done=set();empty=0;consecutive=0
    for rid in sample:
        if rid in done:continue
        done.add(rid)
        try:
            d=fetch(C2C+'/routes/'+str(rid),{})
            if d.get('document_id')!=rid:raise ValueError('route identity mismatch')
            detail_count+=1;consecutive=0
            found=False
            for loc in d.get('locales') or []:
                raw=namestr(loc.get('route_history'))
                if not raw:continue
                found=True
                # Preserve raw collaborative history as separately licensed evidence.
                # No recent outings, user accounts or personal trip reports exported.
                rows.append({'evidenceId':'c2c:'+hashid(rid,loc.get('lang'),loc.get('version'),raw),
                    'source':'camptocamp','sourceUrl':'https://www.camptocamp.org/routes/'+str(rid),
                    'licence':'CC BY-SA 3.0 (collaborative topoguide; verify revision and attribution)',
                    'attributionReviewRequired':True,'routeId':rid,'documentVersion':d.get('version'),
                    'localeVersion':loc.get('version'),'language':loc.get('lang'),'title':loc.get('title'),
                    'titlePrefix':loc.get('title_prefix'),'historyText':raw,
                    'yearCandidates':sorted(set(int(y) for y in YEAR.findall(raw))),
                    'mainWaypointId':d.get('main_waypoint_id'),
                    'coordinates':point(d) or inventory[rid]['coordinates'],'activities':d.get('activities'),
                    'associatedWaypoints':[{'id':w.get('document_id'),'type':w.get('waypoint_type'),'locales':w.get('locales')} for w in (d.get('associations') or {}).get('waypoints',[])],
                    'eventType':'route_history_unclassified','publicationAllowed':False})
            if not found:empty+=1
            if detail_count%50==0:
                table(out,'c2c_history_evidence',rows)
                print('C2C details',detail_count,'history locales',len(rows),flush=True)
            time.sleep(.65)
        except Exception as e:
            consecutive+=1;errors.append({'source':'camptocamp','stage':'detail','routeId':rid,'error':str(e)})
            if consecutive>=5:break
    table(out,'c2c_history_evidence',rows)
    return {'uniqueListedRoutes':len(inventory),'detailRequestsSuccessful':detail_count,'detailsWithoutHistory':empty,'historyLocaleRows':len(rows),'uniqueRoutesWithHistory':len({r['routeId'] for r in rows}),'coverage':coverage}
def wiki_title(l):
    href=unquote(str(l.get('href') or ''));title=namestr(l.get('title'))
    if href.startswith('/wiki/'):title=href[6:].split('#')[0].replace('_',' ')
    if not title or ':' in title or title.startswith('#') or title.isdigit():return None
    return title
def wiki_pages(fetch,titles,full=False,errors=None):
    results={}
    for i in range(0,len(titles),20 if full else 40):
        group=titles[i:i+(20 if full else 40)]
        p={'action':'query','format':'json','formatversion':'2','prop':'pageprops'+('|revisions' if full else ''),'ppprop':'wikibase_item','redirects':'1','titles':'|'.join(group)}
        if full:p.update({'rvprop':'ids|content','rvslots':'main'})
        try:
            d=fetch(WIKI,p)['query'];m={}
            for r in d.get('normalized',[])+d.get('redirects',[]):m[r['from']]=r['to']
            def canonical(t):
                for _ in range(5):
                    if t not in m:return t
                    t=m[t]
                return t
            pages={v['title']:v for v in d.get('pages',[]) if not v.get('missing')}
            for title in group:
                if canonical(title) in pages:results[title]=pages[canonical(title)]
        except Exception as e:
            if errors is not None:errors.append({'source':'wikipedia','stage':'page_batch','titles':group,'error':str(e)})
    return results
def first_fields(txt):
    # Limit extraction to an infobox mountain (balanced template).
    start=re.search(r'\{\{\s*Infobox[ _]+(?:mountain|peak)\b',txt,re.I)
    if not start:return []
    level=0;end=None
    for m in re.finditer(r'\{\{|\}\}',txt[start.start():]):
        if m.group()=='{{':level+=1
        else:level-=1
        if level==0:end=start.start()+m.end();break
    if end is None:return []
    body=txt[start.start():end]
    return [{'field':m.group(1).strip(),'raw':m.group(2).strip()} for m in ASCENT_FIELD.finditer(body) if m.group(2).strip()]
def wiki_collect(fetch,out,prior,errors):
    if not (prior/'wikipedia_first_ascent_evidence.json').exists():return {'error':'missing previous evidence'}
    old=read(prior/'wikipedia_first_ascent_evidence.json')
    titles=defaultdict(list);participant_titles=set()
    for r in old:
        # Use the actual linked source title, never broad name-only discovery.
        links=[wiki_title(l) for l in r.get('peakLinks',[])];links=[t for t in links if t]
        if links:titles[links[0]].append(r['evidenceId'])
        participant_titles.update(t for l in r.get('participantLinks',[]) if (t:=wiki_title(l)))
    pages=wiki_pages(fetch,sorted(titles),True,errors)
    rows=[];peak_title_to_qid={}
    for title,p in pages.items():
        q=p.get('pageprops',{}).get('wikibase_item')
        if not QID.fullmatch(str(q or '')):continue
        peak_title_to_qid[title]=q
        rev=(p.get('revisions') or [{}])[0]
        txt=(rev.get('slots') or {}).get('main',{}).get('content','')
        fields=first_fields(txt)
        if not fields:continue
        links=sorted(set(t.replace('_',' ').strip() for f in fields for t in LINK.findall(f['raw']) if ':' not in t))
        participant_titles.update(links)
        rows.append({'evidenceId':'wp-infobox:'+hashid(q,rev.get('revid')),
            'source':'wikipedia','licence':'CC BY-SA 4.0','sourceUrl':'https://en.wikipedia.org/w/index.php?oldid='+str(rev.get('revid')),
            'title':p['title'],'peakQid':q,'sourceEvidenceIds':titles[title],
            'firstAscentFields':fields,'linkedTitles':links,'publicationAllowed':False})
    table(out,'wikipedia_infobox_ascent_evidence',rows)
    people_pages=wiki_pages(fetch,sorted(participant_titles),False,errors)
    candidates={t:p.get('pageprops',{}).get('wikibase_item') for t,p in people_pages.items()}
    candidates={t:q for t,q in candidates.items() if QID.fullmatch(str(q or ''))}
    prior_people=read(prior/'participant_entities.json') if (prior/'participant_entities.json').exists() else {}
    new_details={q:prior_people[q] for q in set(candidates.values()) if q in prior_people}
    new_details.update(details(fetch,[q for q in set(candidates.values()) if q not in new_details]))
    humans={q for q,e in new_details.items() if 'Q5' in wd_claim_targets(e,'P31')}
    people_rows=[{'qid':q,'names':sorted(labels(new_details[q])),'sourceUrl':'https://www.wikidata.org/wiki/'+q,
                  'birthDate':timevalues(vals(new_details[q],'P569')),'deathDate':timevalues(vals(new_details[q],'P570')),
                  'birthPlaceQids':sorted(wd_claim_targets(new_details[q],'P19')),'photoReferences':vals(new_details[q],'P18'),'publicationAllowed':False} for q in sorted(humans)]
    edges=[]
    for row in rows:
        for q in sorted({candidates[t] for t in row['linkedTitles'] if t in candidates and candidates[t] in humans}):
            edges.append({'evidenceId':row['evidenceId'],'peakQid':row['peakQid'],'participantQid':q,'status':'human_link_in_first_ascent_field_review','publicationAllowed':False})
    for row in old:
        for q in sorted({candidates[t] for l in row.get('participantLinks',[]) if (t:=wiki_title(l)) in candidates and candidates[t] in humans}):
            edges.append({'evidenceId':row['evidenceId'],'participantQid':q,'status':'human_link_in_participant_cell_review','publicationAllowed':False})
    table(out,'wikipedia_participant_candidates',people_rows);table(out,'wikipedia_participant_edges',edges)
    save(out/'wikipedia_peak_title_qids.json',peak_title_to_qid)
    return {'sourceRows':len(old),'linkedPeakTitles':len(titles),'resolvedPeakTitles':len(peak_title_to_qid),'infoboxEvidenceRows':len(rows),'humanCandidates':len(humans),'participantEdges':len(edges)}
def github_collect(out,errors):
    # Public pre-exported dataset: only factual selected rows, scope by existing
    # atlas site/sector names. Source data terms, not repository code MIT, apply.
    catalog=read(ROOT/'public/data/atlas/climbing-curated-public-v1.json')
    by_id={r.get('id'):r for r in catalog.get('records',[])}
    by_loc=defaultdict(list);by_route=defaultdict(list)
    for r in by_id.values():
        n=norm(namestr(r.get('name')))
        if r.get('kind') in ('site','sector') and n:by_loc[n].append(r)
        if r.get('kind')=='route' and n:by_route[n].append(r)
    def ancestors(r):
        out=[];seen=set()
        for _ in range(8):
            pid=r.get('parentId')
            if pid in seen or pid not in by_id:break
            seen.add(pid);r=by_id[pid];out.append(r)
        return out
    rows=[];counts={}
    base='https://raw.githubusercontent.com/joeykang21-arch/sport-climbing-grade-analysis/main/data/processed/'
    for filename in ('sport_routes.csv','boulders.csv'):
        try:
            with urlopen(Request(base+filename,headers={'User-Agent':UA}),timeout=45) as f:
                raw=f.read(4_000_001)
            if len(raw)>4_000_000:raise ValueError('unexpected export size')
            sha=hashlib.sha256(raw).hexdigest();data=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
            counts[filename]={'rowsRead':len(data),'sha256':sha,'candidateRows':0}
            for r in data:
                loc=norm(namestr(r.get('location')));name=norm(namestr(r.get('climb_name')))
                if not loc or not name or not namestr(r.get('first_climber')):continue
                site_candidates=by_loc.get(loc,[])
                route_candidates=[]
                for rr in by_route.get(name,[]):
                    if loc in {norm(namestr(x.get('name'))) for x in ancestors(rr)}:route_candidates.append(rr)
                if not site_candidates and not route_candidates:continue
                # Names are candidates, not proof of location. Do not import
                # transformed first_ascent dates (year-only was set to Jan 1).
                rows.append({'evidenceId':'climbing-history:'+namestr(r.get('climb_id')),
                    'source':'climbing-history','sourceUrl':r.get('climb_url'),'exportUrl':base+filename,'exportSha256':sha,
                    'licence':'source terms apply; attribution and rights review before publication',
                    'routeName':r.get('climb_name'),'locationText':r.get('location'),
                    'firstClimberText':r.get('first_climber'),'firstStyle':r.get('first_style'),
                    'originalDateText':r.get('first_ascent_date'),'originalGrade':r.get('grade'),
                    'climbType':r.get('climb_type'),'siteCandidates':[x['id'] for x in site_candidates],
                    'routeCandidates':[x['id'] for x in route_candidates],
                    'eventType':'first_recorded_climb_style_review','publicationAllowed':False})
                counts[filename]['candidateRows']+=1
        except Exception as e:errors.append({'source':'github_export','file':filename,'error':str(e)})
    table(out,'github_climbing_history_candidates',rows)
    return {'files':counts,'candidateRows':len(rows),'exactRouteParentCandidates':sum(len(r['routeCandidates'])==1 for r in rows),'uniqueSourceClimbs':len({r['evidenceId'] for r in rows})}
def selftest():
    assert abs(lonlat(merc(11,46))[0]-46)<.00001
    assert valid_point([46,11],('test',10,45,12,47))
    f=first_fields('{{Infobox mountain\n| name = Foo\n| first_ascent = 1865 by [[John Smith]]\n| elevation = 2000\n}}')
    assert len(f)==1 and '1865' in f[0]['raw']
    assert not first_fields('{{Infobox person\n| first_ascent = 1865\n}}')
    assert listdocs({'documents':[],'total':0})==([],0)
    print('source collector tests OK')
def main():
    a=argparse.ArgumentParser();a.add_argument('--out',type=Path,required=True);a.add_argument('--previous',type=Path,required=True);a.add_argument('--source',choices=['wiki','camptocamp','github'],required=True);a.add_argument('--detail-per-region',type=int,default=80);a.add_argument('--self-test',action='store_true');args=a.parse_args()
    if args.self_test:selftest();return
    out=args.out;out.mkdir(parents=True,exist_ok=True);fetch=Fetcher(out);errors=[]
    report={'source':args.source,'generatedAt':datetime.now(timezone.utc).isoformat(),'publicationAllowed':0}
    try:
        if args.source=='wiki':report.update(wiki_collect(fetch,out,args.previous,errors))
        elif args.source=='camptocamp':report.update(c2c_collect(fetch,out,errors,args.detail_per_region))
        else:report.update(github_collect(out,errors))
    except Exception as e:errors.append({'source':args.source,'stage':'fatal','error':repr(e)});report['status']='partial'
    table(out,'errors',errors+fetch.failures);report['errors']=len(errors)+len(fetch.failures)
    # Store normalized evidence tables in SQLite as well as JSON/CSV.
    con=sqlite3.connect(out/'source_evidence.sqlite')
    for f in sorted(out.glob('*.json')):
        data=read(f)
        if not isinstance(data,list) or not all(isinstance(r,dict) for r in data):continue
        keys=sorted({k for r in data for k in r}) or ['evidenceId'];n=f.stem
        con.execute('DROP TABLE IF EXISTS '+n)
        con.execute('CREATE TABLE '+n+' ('+','.join('"'+k.replace('"','""')+'" TEXT' for k in keys)+')')
        con.executemany('INSERT INTO '+n+' VALUES ('+','.join('?' for _ in keys)+')',[[json.dumps(r.get(k),ensure_ascii=False) if isinstance(r.get(k),(dict,list)) else r.get(k) for k in keys] for r in data])
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok';con.commit();con.close()
    save(out/'report.json',report);print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
