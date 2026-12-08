#!/usr/bin/env python3
"""Atlas-wide historical ascent evidence collection. Never writes public/data."""
import argparse, csv, json, math, re, sqlite3, shutil, hashlib, unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit
from macro_import import Fetcher, details, load_catalog, norm, distance, coords, elevation, vals, labels, desc, save, read, table, wd_claim_targets, aid
import macro_import as macro
# WDQS worked in previous run; QLever is fallback, not first choice.
macro.SPARQL_ENDPOINTS=('https://query.wikidata.org/sparql','https://qlever.dev/api/wikidata')
WIKI='https://en.wikipedia.org/w/api.php'
PAGES=[
 ('List of prominent mountains of the Alps above 3000 m','prominence'),
 ('List of prominent mountains of the Alps (2500–2999 m)','prominence'),
 ('List of first ascents of mountain summits','chronology'),
 ('List of mountains of Switzerland above 3000 m','swiss'),
 ('List of mountains of the Alps over 4000 metres','fourthousand')]
COUNTRIES={'IT':'Q38','CH':'Q39','AT':'Q40','FR':'Q142','SI':'Q215'}
FIRST='Q1194369'
QID=re.compile(r'^Q[1-9]\d*$')
YEAR=re.compile(r'(?<!\d)(1[0-9]{3}|20[0-2][0-9])(?!\d)')
def hashid(*parts):return hashlib.sha256('|'.join(map(str,parts)).encode()).hexdigest()[:24]
def clean(s):return re.sub(r'\s+',' ',re.sub(r'\[[^\]]{1,40}\]','',s)).strip()
class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.tables=[];self.level=0;self.t=None;self.row=None;self.cell=None;self.ignore=0;self.ital=0
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='table':
            self.level+=1
            if self.level==1:self.t=[]
        if self.level!=1:return
        if tag=='tr':self.row=[]
        if tag in ('td','th') and self.row is not None:self.cell={'text':'','links':[],'italic':False,'header':tag=='th','colspan':int(a.get('colspan','1')) if a.get('colspan','1').isdigit() else 1}
        if self.cell is None:return
        if tag=='sup':self.ignore+=1
        if tag in ('i','em'):self.ital+=1
        if tag in ('br','p','li'):self.cell['text']+=' '
        if tag=='a' and not self.ignore:
            self.cell['links'].append({'href':a.get('href',''),'title':a.get('title','')})
    def handle_endtag(self,tag):
        if tag=='table':
            if self.level==1 and self.t is not None:self.tables.append(self.t);self.t=None;self.row=None;self.cell=None
            self.level=max(0,self.level-1);return
        if self.level!=1:return
        if tag=='sup':self.ignore=max(0,self.ignore-1)
        if tag in ('i','em'):self.ital=max(0,self.ital-1)
        if tag in ('td','th') and self.cell is not None and self.row is not None:
            self.cell['text']=clean(self.cell['text']);self.row.append(self.cell);self.cell=None;self.ital=0;self.ignore=0
        if tag=='tr' and self.row is not None and self.t is not None:self.t.append(self.row);self.row=None
    def handle_data(self,d):
        if self.level==1 and self.cell is not None and not self.ignore:
            self.cell['text']+=d
            if self.ital and d.strip():self.cell['italic']=True
def getcell(row,i):return row[i] if isinstance(i,int) and 0<=i<len(row) else {'text':'','links':[],'italic':False}
def index(h,patterns):
    for i,c in enumerate(h):
        if any(re.search(p,c['text'],re.I) for p in patterns):return i
def wikipedia_rows(fetch,title,kind):
    doc=fetch(WIKI,{'action':'parse','page':title,'prop':'text|revid','redirects':'1','format':'json','formatversion':'2'})
    p=doc['parse'];parser=Tables();parser.feed(p['text']);revision=p.get('revid')
    url='https://en.wikipedia.org/w/index.php?oldid='+str(revision) if revision else 'https://en.wikipedia.org/wiki/'+quote(title.replace(' ','_'))
    result=[]
    for ti,t in enumerate(parser.tables):
        for hi,h in enumerate(t[:6]):
            mountain=index(h,[r'^mountain\b',r'^peak\b',r'^summit\b'])
            first=index(h,[r'first\s*ascent',r'^date\b',r'^year\b'])
            if mountain is None or first is None:continue
            elev=index(h,[r'^height\b',r'^elevation\b'])
            loc=index(h,[r'^coordinates?\b'])
            country=index(h,[r'^country\b',r'^countries\b'])
            region=index(h,[r'^range\b',r'^mountain range\b'])
            party=index(h,[r'^climbers?\b',r'^ascensionists?\b',r'^first ascenders?\b',r'^persons?\b',r'^first summiter',r'^participants?\b'])
            for ri,row in enumerate(t[hi+1:],hi+1):
                n=getcell(row,mountain);f=getcell(row,first);name=n['text'];raw=f['text']
                if not name or not YEAR.search(raw):continue
                rang=getcell(row,region)['text'];ctr=getcell(row,country)['text']
                if kind=='chronology' and not re.search(r'Alps|Prealps|Apennines',rang,re.I):continue
                if kind=='prominence' and not re.search(r'\b(IT|CH|AT|FR|SI)\b',ctr):continue
                cs=getcell(row,loc)['text'];match=re.search(r'(-?\d{1,2}\.\d+)\s*[;°]?\s*([NS])?\s*[,;/]\s*(-?\d{1,3}\.\d+)',cs)
                if not match:
                    # GeoHack often carries decimal params even when visual coordinates are DMS.
                    for l in getcell(row,loc)['links']:
                        m=re.search(r'params=(-?\d{1,2}\.\d+)_([NS])_(-?\d{1,3}\.\d+)_([EW])',unquote(l['href']))
                        if m:match=(float(m[1])*(-1 if m[2]=='S' else 1),float(m[3])*(-1 if m[4]=='W' else 1));break
                xy=None
                if isinstance(match,tuple):xy=list(match)
                elif match:xy=[float(match[1])*(-1 if match[2]=='S' else 1),float(match[3])]
                e=re.search(r'\d[\d, .]*',getcell(row,elev)['text']);height=None
                if e:
                    try:height=int(re.sub(r'\D','',e.group()))
                    except ValueError:pass
                people=getcell(row,party)['text']
                # Some 4000m lists combine date and party in the same cell.
                # Preserve raw date text; never infer or split persons from prose here.
                result.append({'evidenceId':'wp:'+hashid(revision,ti,ri),'source':'wikipedia','sourceUrl':url,'licence':'CC BY-SA 4.0','sourceTitle':title,'peakName':name,'peakLinks':n['links'],'elevationM':height,'coordinates':xy,'countryText':ctr,'rangeText':rang,'dateText':raw,'yearCandidates':[int(y) for y in YEAR.findall(raw)],'participantText':people,'participantLinks':getcell(row,party)['links'],'earlierAscentIndicated':f['italic'] if kind=='prominence' else None,'eventType':'first_recorded_summit_ascent_candidate','publicationAllowed':False})
            break
    return result
def qfrom(v):return v.get('id') if isinstance(v,dict) and QID.fullmatch(str(v.get('id',''))) else None
def snakvals(s,p):return [x['datavalue']['value'] for x in s.get('qualifiers',{}).get(p,[]) if 'datavalue' in x]
def timevalues(v):
    return [dict(time=x.get('time'),precision=x.get('precision'),calendarmodel=x.get('calendarmodel'),before=x.get('before'),after=x.get('after')) for x in v if isinstance(x,dict) and x.get('time')]
def region_ok(cs,cc):
    return any(35<=c['latitude']<=47.3 and 6.4<=c['longitude']<=19 if cc=='IT' else 43<=c['latitude']<=48.6 and 4.5<=c['longitude']<=17.6 for c in cs)
def entity_first(item,events,scope,discovery):
    out=[]
    for s in item.get('claims',{}).get('P793',[]):
        if s.get('rank')=='deprecated':continue
        q=qfrom(s.get('mainsnak',{}).get('datavalue',{}).get('value'))
        ev=events.get(q,{})
        if q!=FIRST and FIRST not in wd_claim_targets(ev,'P31') and FIRST not in wd_claim_targets(ev,'P279') and q not in discovery:continue
        dates=timevalues(snakvals(s,'P585')) or timevalues(vals(ev,'P585'))
        participants=sorted(set(filter(None,[qfrom(v) for v in snakvals(s,'P710')]+[qfrom(v) for v in vals(ev,'P710')])))
        if not dates and not participants:continue
        out.append({'evidenceId':'wd:'+str(s.get('id') or hashid(item['id'],q,dates,participants)),'source':'wikidata','sourceUrl':'https://www.wikidata.org/wiki/'+item['id'],'licence':'CC0','peakQid':item['id'],'peakName':sorted(labels(item))[0] if labels(item) else item['id'],'eventQid':q,'eventType':'first_ascent_candidate_scope_review','dates':dates,'participantQids':participants,'references':s.get('references',[]),'eventReferences':{p:ev.get('claims',{}).get(p,[]) for p in ('P585','P710')},'scope':scope,'publicationAllowed':False})
    return out
def crosswalk(geo,cs,height,names,gns):
    gns=set(gns);gn_hits=sorted(gns & geo.keys())
    if cs:
        distances=lambda r:min(distance(c[0],c[1],r[2],r[3]) for c in cs)
    else:distances=lambda r:None
    def rec(r):
        d=distances(r);return {'catalogId':'gn'+str(r[0]),'geoNamesId':str(r[0]),'name':r[1],'distanceM':round(d,1) if d is not None else None,'elevationM':r[4],'country':r[6],'type':r[7]}
    if gn_hits:
        matches=[rec(geo[g]) for g in gn_hits]
        valid=len(gns)==1 and len(matches)==1 and matches[0]['distanceM'] is not None and matches[0]['distanceM']<=500 and matches[0]['type'] in ('MT','PK') and (height is None or matches[0]['elevationM'] is None or abs(height-matches[0]['elevationM'])<=100)
        return ('id_coordinate_candidate' if valid else 'id_conflict_review'),matches
    if not cs:return 'no_coordinates_review',[]
    ns={norm(n) for n in names if n}
    matches=[]
    for r in geo.values():
        d=distances(r)
        if d<=1500:matches.append((d,r))
    matches.sort(key=lambda t:t[0])
    cand=[rec(r) for _,r in matches[:8]]
    close=[rec(r) for d,r in matches if d<=500 and r[7] in ('MT','PK') and norm(r[1]) in ns and (height is None or r[4] is None or abs(height-r[4])<=100)]
    if len(close)==1:return 'name_coordinate_candidate_review',close
    return ('nearby_review' if cand else 'new_peak_candidate_review'),cand
def selftest():
    p=Tables();p.feed('<table><tr><th>Mountain</th><th>First ascent</th></tr><tr><td>Test</td><td><i>1862</i><sup>[1]</sup></td></tr></table>')
    assert p.tables[0][1][1]['text']=='1862' and p.tables[0][1][1]['italic']
    assert crosswalk({'1':[1,'Test',45,10,3000,'s','IT','PK']},[[45,10]],3000,['Test'],['1'])[0]=='id_coordinate_candidate'
    assert crosswalk({'1':[1,'Test',45,10,3000,'s','IT','PK']},[[45,10]],3000,['Test'],[])[0]=='name_coordinate_candidate_review'
    assert timevalues([{'time':'+1850-00-00T00:00:00Z','precision':9}])[0]['precision']==9
    print('historical evidence tests OK')
def main():
    a=argparse.ArgumentParser();a.add_argument('--out',type=Path,required=True);a.add_argument('--previous',type=Path);a.add_argument('--self-test',action='store_true');args=a.parse_args()
    if args.self_test:selftest();return
    out=args.out;out.mkdir(parents=True,exist_ok=True)
    geo,existing,towns=load_catalog();fetch=Fetcher(out)
    prev=args.previous;errors=[];prev_report={}
    if prev and (prev/'report.json').exists():
        prev_report=read(prev/'report.json')
        # Preserve verified previous payload without downloading the same data again.
        if (prev/'cache').exists():shutil.copytree(prev/'cache',out/'cache',dirs_exist_ok=True)
    wp=[];counts={}
    for title,kind in PAGES:
        try:
            rows=wikipedia_rows(fetch,title,kind);wp.extend(rows);counts[title]=len(rows)
            print('Wikipedia',title,len(rows),flush=True)
        except Exception as e:errors.append({'phase':'wiki_table','title':title,'error':str(e)})
    for row in wp:
        status,links=crosswalk(geo,[row['coordinates']] if row['coordinates'] else [],row['elevationM'],re.split(r'[/()]',row['peakName']),[])
        row['catalogStatus']=status;row['catalogCandidates']=links
    table(out,'wikipedia_first_ascent_evidence',wp)
    # Country-wide query, then inspect statement-level qualifiers on entities.
    discovered=defaultdict(set);country_counts={}
    for cc,q in COUNTRIES.items():
        query='PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX p: <http://www.wikidata.org/prop/> PREFIX ps: <http://www.wikidata.org/prop/statement/> SELECT DISTINCT ?peak ?event WHERE { ?peak wdt:P17 wd:'+q+'; wdt:P625 ?coord; p:P793 ?s. ?s ps:P793 ?event. { FILTER(?event=wd:Q1194369) } UNION { ?event wdt:P31 wd:Q1194369 } UNION { ?event wdt:P279 wd:Q1194369 } }'
        try:
            rows=macro.sparql(fetch,query);country_counts[cc]=len(rows)
            for x in rows:
                pid=x['peak']['value'].rsplit('/',1)[-1];ev=x['event']['value'].rsplit('/',1)[-1]
                if QID.fullmatch(pid) and QID.fullmatch(ev):discovered[pid].add((cc,ev))
            print('WD country',cc,len(rows),flush=True)
        except Exception as e:errors.append({'phase':'wd_country','country':cc,'error':str(e)})
    # Already retrieved peak entities provide an independent fallback.
    prior={}
    if prev and (prev/'wikidata_entities.json').exists():
        prior=read(prev/'wikidata_entities.json')
        for q,e in prior.items():
            cs=coords(e)
            if not cs or 'Q5' in wd_claim_targets(e,'P31'):continue
            for cc,c in COUNTRIES.items():
                if c in wd_claim_targets(e,'P17') and region_ok(cs,cc):
                    for ev in wd_claim_targets(e,'P793'):discovered[q].add((cc,ev))
    table(out,'wikidata_discovery',[{'qid':q,'countries':sorted({cc for cc,_ in es}),'eventQids':sorted({ev for _,ev in es})} for q,es in discovered.items()])
    peak_entities={q:prior[q] for q in discovered if q in prior}
    peak_entities.update(details(fetch,[q for q in discovered if q not in peak_entities]))
    event_ids={q for es in discovered.values() for _,q in es if q!=FIRST}
    event_entities={q:prior[q] for q in event_ids if q in prior}
    event_entities.update(details(fetch,[q for q in event_ids if q not in event_entities]))
    save(out/'peak_entities.json',peak_entities);save(out/'event_entities.json',event_entities)
    wd=[];peak_links=[];people=set()
    for q,e in peak_entities.items():
        cs=coords(e);countries={cc for cc,_ in discovered[q]}
        if not any(region_ok(cs,cc) for cc in countries):continue
        # Treat scope as a candidate, not an absolute summit assertion.
        direct_events={ev for _,ev in discovered[q] if ev==FIRST or FIRST in wd_claim_targets(event_entities.get(ev,{}),'P31') or FIRST in wd_claim_targets(event_entities.get(ev,{}),'P279')}
        evs=entity_first(e,event_entities,sorted(countries),direct_events)
        if not evs:continue
        es=elevation(e);height=es[0] if len(set(es))==1 else None
        status,cands=crosswalk(geo,[[c['latitude'],c['longitude']] for c in cs],height,labels(e),[str(x) for x in vals(e,'P1566')])
        peak_links.append({'qid':q,'names':sorted(labels(e)),'coordinates':cs,'elevationM':es,'catalogStatus':status,'catalogCandidates':cands,'publicationAllowed':False})
        for row in evs:
            row['catalogStatus']=status;row['catalogCandidates']=cands;wd.append(row);people.update(row['participantQids'])
    table(out,'wikidata_first_ascent_evidence',wd);table(out,'peak_crosswalk',peak_links)
    person_entities={q:prior[q] for q in people if q in prior}
    person_entities.update(details(fetch,[q for q in people if q not in person_entities]))
    save(out/'participant_entities.json',person_entities)
    oldprofiles={p['qid']:p for p in existing if p.get('qid')}
    if prev and (prev/'profiles.json').exists():oldprofiles.update({p['qid']:p for p in read(prev/'profiles.json') if p.get('qid')})
    people_rows=[];edges=[]
    for q in sorted(people):
        e=person_entities.get(q,{});p=oldprofiles.get(q,{})
        human='Q5' in wd_claim_targets(e,'P31')
        people_rows.append({'qid':q,'names':sorted(labels(e)),'humanVerified':human,'existingPersonId':p.get('id'),'hasPreviousBiography':bool(p.get('biography')),'birthDate':timevalues(vals(e,'P569')),'deathDate':timevalues(vals(e,'P570')),'birthPlaceQids':sorted(wd_claim_targets(e,'P19')),'photoReferences':vals(e,'P18'),'sourceUrl':'https://www.wikidata.org/wiki/'+q,'publicationAllowed':False})
    verified_people={p['qid'] for p in people_rows if p['humanVerified']}
    for r in wd:
        for q in r['participantQids']:
            edges.append({'evidenceId':r['evidenceId'],'peakQid':r['peakQid'],'participantQid':q,'participantHumanVerified':q in verified_people,'publicationAllowed':False})
    table(out,'participants',people_rows);table(out,'event_participant_edges',edges)
    # Specialist route sources: only openly licensed Camptocamp pilot, no
    # automated harvesting of restricted third-party archives.
    routes=[]
    try:
        for rid in (230686,):
            d=fetch('https://api.camptocamp.org/routes/'+str(rid),{})
            save(out/'camptocamp'/f'{rid}.json',d)
            for loc in d.get('locales',[]):
                hist=loc.get('route_history') or loc.get('history')
                if hist:routes.append({'sourceId':'c2c:'+str(rid),'sourceUrl':'https://www.camptocamp.org/routes/'+str(rid),'language':loc.get('lang'),'title':loc.get('title'),'historyText':hist,'licence':'verify CC licence and author/version before reuse','status':'route_history_candidate','publicationAllowed':False})
    except Exception as e:errors.append({'phase':'camptocamp_pilot','error':str(e)})
    table(out,'route_history_candidates',routes)
    table(out,'errors',errors+fetch.failures)
    # Evidence is deliberately separate from deduplicated historical events.
    tables=['wikipedia_first_ascent_evidence','wikidata_first_ascent_evidence','peak_crosswalk','participants','event_participant_edges','route_history_candidates','errors']
    con=sqlite3.connect(out/'historical_evidence.sqlite')
    for n in tables:
        data=read(out/(n+'.json'));keys=sorted({k for r in data for k in r}) or ['evidenceId']
        con.execute('DROP TABLE IF EXISTS '+n)
        con.execute('CREATE TABLE '+n+' ('+','.join('"'+k.replace('"','""')+'" TEXT' for k in keys)+')')
        con.executemany('INSERT INTO '+n+' VALUES ('+','.join('?' for _ in keys)+')',[[json.dumps(r.get(k),ensure_ascii=False) if isinstance(r.get(k),(dict,list)) else r.get(k) for k in keys] for r in data])
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok';con.commit();con.close()
    report={'generatedAt':datetime.now(timezone.utc).isoformat(),'catalogPeaks':len(geo),'previousArtifactRestored':bool(prev_report),'previousReport':prev_report,'wikipediaEvidenceRows':len(wp),'wikipediaTables':counts,'wikidataCountryDiscovery':country_counts,'wikidataEvidenceRows':len(wd),'wikidataPeaksWithEvidence':len(peak_links),'wikidataPeakCrosswalkStatuses':dict(Counter(p['catalogStatus'] for p in peak_links)),'wikipediaCrosswalkStatuses':dict(Counter(p['catalogStatus'] for p in wp)),'participantQids':len(people),'humanParticipants':len(verified_people),'newRelativeToPreviousProfiles':sum(p['humanVerified'] and not p['existingPersonId'] for p in people_rows),'participantEdges':len(edges),'routeHistoryPilotRows':len(routes),'errors':len(errors)+len(fetch.failures),'publicationAllowed':0,'status':'evidence_only_not_deduplicated'}
    save(out/'report.json',report);print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
    if not wp and not wd:raise SystemExit('No new historical evidence recovered')
if __name__=='__main__':main()
