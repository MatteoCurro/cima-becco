#!/usr/bin/env python3
"""Incremental archive enrichment; source evidence only, no site writes."""
import argparse, csv, hashlib, json, re, sqlite3, time, copy
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode, quote
from macro_import import Fetcher, details, load_catalog, norm, wd_claim_targets, vals, labels, coords, elevation, save, read, table
from enrich_municipality_people_v1 import enrich_profiles
from collect_first_ascents import hashid, crosswalk, timevalues
from collect_specialist_sources import REGIONS, ACT, C2C, bbox, selected_route, listdocs, point, namestr
ROOT=Path(__file__).resolve().parents[2]
# Add mainland southern Italy and islands; bbox membership is a candidate, not an administrative identity.
REGIONS=REGIONS+[('apennines_south',13.5,39.7,16.9,42.5),('sicily',12.3,36.5,15.7,38.5),('sardinia',8.0,38.8,9.9,41.4)]
METRES={'elevation_min','elevation_max','height_diff_up','height_diff_down','route_length','difficulties_height','height_diff_access','height_diff_difficulties'}
FIELDS=sorted(METRES|{'activities','route_types','orientations','durations','calculated_duration','glacier_gear','configuration','lift_access','global_rating','engagement_rating','risk_rating','equipment_rating','ice_rating','mixed_rating','exposition_rock_rating','rock_free_rating','rock_required_rating','aid_rating','rock_types','climbing_outdoor_type','public_transportation_rating'})
PEAK_FIELDS={'P2044':'elevation','P2660':'prominence','P2659':'isolation','P4552':'mountainRange','P3137':'parentPeak','P7479':'keyCol','P17':'country','P131':'administrativeArea','P625':'coordinates','P1566':'geoNamesId','P31':'type','P18':'imageReference','P361':'partOf'}
PERSON_FIELDS={'P569':'birthDate','P570':'deathDate','P19':'birthPlace','P20':'deathPlace','P27':'citizenship','P106':'occupation','P463':'memberOf','P166':'award','P18':'imageReference','P742':'pseudonym','P800':'notableWork'}
YEAR=re.compile(r'(?<!\d)(1[5-9]\d{2}|20[0-2]\d)(?!\d)')
QID=re.compile(r'^Q[1-9]\d*$')
# Specific event markers only; never classify generic route_history as opening.
PATTERNS=[
 ('first_winter',r'\b(?:prima\s+(?:ascensione\s+)?invernale|premi[eè]re\s+hivernale|first\s+winter\s+ascent|wintererstbegehung|erste\s+winterbegehung)\b'),
 ('first_free',r'\b(?:prima\s+(?:ascensione\s+)?in\s+libera|premi[eè]re\s+(?:ascension\s+)?en\s+libre|first\s+free\s+ascent|erste\s+freie\s+begehung)\b'),
 ('first_solo',r'\b(?:prima\s+(?:ascensione\s+)?solitaria|premi[eè]re\s+(?:ascension\s+)?en\s+solitaire|first\s+solo\s+ascent|erste\s+alleinbegehung)\b'),
 ('route_opening',r'\b(?:apertura|aperta?\s+da|ouverture|ouverte?\s+par|first\s+opened|opened\s+by|erstbegehung|erstbegeher)\b'),
 ('first_ascent_unspecified',r'\b(?:prima\s+ascensione|primi\s+salitori|premi[eè]re\s+ascension|premi[eè]re\s+par|first\s+ascent|erstbesteigung)\b')]
MARKERS=[(k,re.compile(p,re.I)) for k,p in PATTERNS]
class IncrementalFetcher(Fetcher):
    def __init__(self,out,previous):
        super().__init__(out);self.previous=previous;self.reused=0
    def __call__(self,url,params):
        query=url+('?' + urlencode(params) if params else '')
        name=hashlib.sha256(query.encode()).hexdigest()+'.json'
        for root in self.previous:
            p=root/'cache'/name
            if p.exists():self.reused+=1;return read(p)
        return super().__call__(url,params)
def load_if(p,default):
    return read(p) if p.exists() else default
def qvalues(e,p):
    return sorted(wd_claim_targets(e,p))
def facts(e,fields):
    result={}
    for prop,name in fields.items():
        rows=[]
        for s in e.get('claims',{}).get(prop,[]):
            if s.get('rank')=='deprecated':continue
            v=s.get('mainsnak',{}).get('datavalue',{}).get('value')
            if v is None:continue
            rows.append({'value':v,'statementId':s.get('id'),'rank':s.get('rank'),'qualifiers':s.get('qualifiers',{}),'references':s.get('references',[]),'sourceId':'wikidata:'+e['id']+':'+prop,'sourceUrl':'https://www.wikidata.org/wiki/'+e['id'],'licence':'CC0','method':'reported'})
        if rows:result[name]=rows
    return result
def get_details(fetch,ids,prior,errors):
    result={q:prior[q] for q in ids if q in prior and prior[q].get('claims')}
    missing=sorted(set(ids)-result.keys())
    for i in range(0,len(missing),35):
        batch=missing[i:i+35]
        try:result.update(details(fetch,batch))
        except Exception as e:errors.append({'stage':'wd_details','qids':batch,'error':str(e)})
    return result
def sqlite_tables(out):
    con=sqlite3.connect(out/'enriched_archive.sqlite')
    for f in sorted(out.glob('*.json')):
        data=read(f)
        if not isinstance(data,list) or not all(isinstance(r,dict) for r in data):continue
        keys=sorted({k for r in data for k in r}) or ['id'];n=f.stem
        con.execute('DROP TABLE IF EXISTS '+n)
        con.execute('CREATE TABLE '+n+' ('+','.join('"'+k.replace('"','""')+'" TEXT' for k in keys)+')')
        con.executemany('INSERT INTO '+n+' VALUES ('+','.join('?' for _ in keys)+')',[[json.dumps(r.get(k),ensure_ascii=False) if isinstance(r.get(k),(dict,list)) else r.get(k) for k in keys] for r in data])
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    con.commit();con.close()
def route_meta(d,inv):
    rid=d['document_id']
    fields={}
    for k in FIELDS:
        v=d.get(k)
        if v is None or v==[] or v=='':continue
        if k in METRES and (isinstance(v,bool) or not isinstance(v,(int,float)) or v<0):continue
        fields[k]={'value':v,'unit':'m' if k in METRES else None,'method':'reported','sourceField':k}
    locales=[]
    for l in d.get('locales',[]):
        locales.append({k:l[k] for k in ('lang','version','title','title_prefix','description','summary','remarks','gear','slope','external_resources','route_history') if l.get(k) is not None})
    # Associated waypoint types describe source relations only; not a verified
    # access, traversal, or summit reached. Geometry point role is not a GPS track.
    wp=[]
    for w in (d.get('associations') or {}).get('waypoints',[]):
        if not isinstance(w.get('document_id'),int):continue
        wp.append({'sourceWaypointId':w['document_id'],'waypointType':w.get('waypoint_type'),'titles':[{'lang':l.get('lang'),'title':l.get('title')} for l in w.get('locales',[]) if l.get('title')],'coordinates':point(w),'sourceRelation':'associated_waypoint','publicationAllowed':False})
    return {'routeId':rid,'sourceId':'c2c:route:'+str(rid),'sourceUrl':'https://www.camptocamp.org/routes/'+str(rid),'licence':'CC BY-SA 3.0 collaborative topoguide; verify version attribution before reuse','documentVersion':d.get('version'),'qualitySource':d.get('quality'),'coordinates':point(d) or inv.get('coordinates'),'coordinateRole':'source_route_reference_point_not_track','mainWaypointId':d.get('main_waypoint_id'),'fields':fields,'locales':locales,'associatedWaypoints':wp,'publicationAllowed':False}
def person_matcher(macro,wiki):
    names=defaultdict(set)
    for p in load_if(macro/'profiles.json',[])+load_if(wiki/'wikipedia_participant_candidates.json',[]):
        q=p.get('qid')
        if not q:continue
        for n in ([p['name']] if p.get('name') else [])+p.get('names',[]):
            if len(n.split())>=2 and len(n)>=7:names[n.casefold()].add(q)
    # Exact complete name mentions, not surname or fuzzy match.
    return [(re.compile(r'(?<!\w)'+re.escape(n)+r'(?!\w)',re.I),next(iter(qs))) for n,qs in names.items() if len(qs)==1]
def history_rows(r,matcher):
    result=[]
    for l in r['locales']:
        raw=l.get('route_history')
        if not isinstance(raw,str) or not raw.strip():continue
        ev='c2c:'+hashid(r['routeId'],l.get('lang'),l.get('version'),raw)
        # Split lines and explicit semicolon boundaries; keep the whole evidence.
        for ix,clause in enumerate(re.split(r'[\n;]+',raw)):
            clause=clause.strip()
            if not clause:continue
            matched=[k for k,p in MARKERS if p.search(clause)]
            if not matched:continue
            specialized=[k for k in matched if k not in ('first_ascent_unspecified','route_opening')]
            # Do not assign date/person to several events sharing one clause.
            if len(specialized)>1 or (specialized and 'route_opening' in matched):kind='multiple_event_types_review'
            elif specialized:kind=specialized[0]
            elif 'route_opening' in matched:kind='route_opening'
            else:kind='first_ascent_unspecified'
            years=sorted({int(x) for x in YEAR.findall(clause)})
            people=sorted({q for p,q in matcher if p.search(clause)})
            result.append({'id':'history:'+hashid(ev,ix),'evidenceId':ev,'routeId':r['routeId'],'language':l.get('lang'),'eventTypeCandidate':kind,'rawClause':clause,'yearCandidates':years,'personMentionQids':people,'datePrecision':'year_only_candidate' if len(years)==1 else 'ambiguous_or_missing','participantRoleVerified':False,'sourceUrl':r['sourceUrl'],'licence':r['licence'],'publicationAllowed':False})
    return result
def routes(args,fetch,out,errors):
    old=load_if(args.c2c/'c2c_route_inventory.json',[])
    inv={r['routeId']:r for r in old};coverage=[];by_region=defaultdict(list)
    # Reuse prior listing pages and detail cache, add up to 600 listing rows per region.
    for region in REGIONS:
        seen={};totals=[];complete=False
        for offset in range(0,600,50):
            try:
                d=fetch(C2C+'/routes',{'bbox':bbox(region),'act':','.join(sorted(ACT)),'limit':50,'offset':offset})
                docs,total=listdocs(d);totals.append(total)
                for item in docs:
                    rec=selected_route(item,region)
                    if rec:
                        rid=rec['routeId'];seen[rid]=rec;inv.setdefault(rid,rec)
                if len(docs)<50 or isinstance(total,int) and offset+len(docs)>=total:complete=True;break
            except Exception as e:errors.append({'stage':'listing','region':region[0],'error':str(e)});break
        by_region[region[0]]=list(seen)
        coverage.append({'region':region[0],'listingRowsObserved':totals,'uniqueEligible':len(seen),'completeWithinCap':complete})
        print('listing',region[0],len(seen),flush=True)
    table(out,'route_inventory',list(inv.values()));table(out,'route_coverage',coverage)
    prior_details={}
    # Determine actual cached detail IDs, including those without a historical field.
    for rid in inv:
        name=hashlib.sha256((C2C+'/routes/'+str(rid)).encode()).hexdigest()+'.json'
        p=args.c2c/'cache'/name
        if p.exists():
            d=read(p)
            if d.get('document_id')==rid:prior_details[rid]=d
    # Round-robin across strata; prior routes are never requested again.
    order=[];seen=set(prior_details)
    for i in range(max((len(v) for v in by_region.values()),default=0)):
        for ids in by_region.values():
            if i>=len(ids):continue
            rid=ids[i]
            if rid not in seen:seen.add(rid);order.append(rid)
    matcher=person_matcher(args.macro,args.wiki)
    metadata=[];historical=[];waypoints=[]
    for rid,d in prior_details.items():
        r=route_meta(d,inv[rid]);metadata.append(r);historical.extend(history_rows(r,matcher))
        waypoints.extend({'routeId':rid,**w} for w in r['associatedWaypoints'])
    new=0;consecutive=0
    for rid in order[:args.new_limit]:
        try:
            d=fetch(C2C+'/routes/'+str(rid),{})
            if d.get('document_id')!=rid:raise ValueError('route identity mismatch')
            r=route_meta(d,inv[rid]);metadata.append(r);historical.extend(history_rows(r,matcher))
            waypoints.extend({'routeId':rid,**w} for w in r['associatedWaypoints'])
            new+=1;consecutive=0;time.sleep(.65)
            if new%100==0:
                table(out,'route_metadata',metadata);table(out,'route_event_candidates',historical)
                print('new details',new,'total metadata',len(metadata),'event candidates',len(historical),flush=True)
        except Exception as e:
            consecutive+=1;errors.append({'stage':'route_detail','routeId':rid,'error':str(e)})
            if consecutive>=5:break
    table(out,'route_metadata',metadata);table(out,'route_event_candidates',historical);table(out,'route_waypoint_edges',waypoints)
    with_history=[r for r in metadata if any(l.get('route_history') for l in r['locales'])]
    return {'inventoryUniqueRoutes':len(inv),'previousDetailsReused':len(prior_details),'newDetailsRetrieved':new,'uniqueMetadataRoutes':len(metadata),'routesWithHistory':len(with_history),'historyEventCandidateRows':len(historical),'routesWithEventCandidates':len({r['routeId'] for r in historical}),'eventRowsWithSingleYear':sum(len(r['yearCandidates'])==1 for r in historical),'eventRowsWithKnownNameMention':sum(bool(r['personMentionQids']) for r in historical),'associatedWaypointEdges':len(waypoints),'uniqueAssociatedWaypoints':len({w['sourceWaypointId'] for w in waypoints}),'metadataFieldCoverage':dict(Counter(k for r in metadata for k in r['fields'])),'eventCandidateTypes':dict(Counter(r['eventTypeCandidate'] for r in historical)),'coverage':coverage,'newDetailCap':args.new_limit}
def atlas(args,fetch,out,errors):
    geo,existing,towns=load_catalog()
    macro_prior=load_if(args.macro/'wikidata_entities.json',{})
    hist_prior=load_if(args.first/'peak_entities.json',{})
    people_prior=load_if(args.first/'participant_entities.json',{})
    prior={**macro_prior,**hist_prior,**people_prior}
    title_map=load_if(args.wiki/'wikipedia_peak_title_qids.json',{})
    peak_ids={q for q in title_map.values() if QID.fullmatch(str(q))}|set(hist_prior)
    # Also preserve macro peak candidates that have a source QID.
    peak_ids|={r['qid'] for r in load_if(args.macro/'peak_crosswalk.json',[]) if QID.fullmatch(str(r.get('qid','')))}
    items=get_details(fetch,peak_ids,prior,errors)
    peaks=[];edges=[]
    for q,e in items.items():
        cs=coords(e)
        if not cs or 'Q5' in wd_claim_targets(e,'P31'):continue
        ns=sorted(labels(e));es=elevation(e);height=es[0] if len(set(es))==1 else None
        status,cands=crosswalk(geo,[[c['latitude'],c['longitude']] for c in cs],height,ns,[str(x) for x in vals(e,'P1566')])
        f=facts(e,PEAK_FIELDS)
        peaks.append({'qid':q,'names':ns,'facts':f,'catalogStatus':status,'catalogCandidates':cands,'sourceUrl':'https://www.wikidata.org/wiki/'+q,'publicationAllowed':False})
        for prop,kind in [('P4552','mountain_range'),('P3137','parent_peak'),('P7479','key_col'),('P361','part_of')]:
            for target in qvalues(e,prop):edges.append({'sourceQid':q,'targetQid':target,'type':kind,'sourceProperty':prop,'sourceUrl':'https://www.wikidata.org/wiki/'+q,'publicationAllowed':False})
    table(out,'peak_metadata',peaks);table(out,'peak_external_relations',edges)
    profiles={p['qid']:copy.deepcopy(p) for p in load_if(args.macro/'profiles.json',[]) if p.get('qid')}
    person_ids=set(profiles)|{p['qid'] for p in load_if(args.wiki/'wikipedia_participant_candidates.json',[]) if p.get('qid')}|set(people_prior)
    humans=get_details(fetch,person_ids,prior,errors)
    canonical={p['qid']:p for p in existing if p.get('qid')}
    for q,e in humans.items():
        if 'Q5' not in wd_claim_targets(e,'P31'):continue
        profiles.setdefault(q,copy.deepcopy(canonical.get(q,{'id':'person:'+q,'qid':q,'name':sorted(labels(e))[0] if labels(e) else q,'relations':[]})))
    # Enrich only new or incomplete records, using canonical importer.
    incomplete={q:p for q,p in profiles.items() if q in humans and (not p.get('biography') or not p.get('media'))}
    try:
        er=enrich_profiles(incomplete,humans,getter=fetch,checked_at=datetime.now(timezone.utc).isoformat())
        errors.extend({'stage':'profile_enrichment','error':x} for x in er.get('errors',[]))
    except Exception as e:errors.append({'stage':'profile_enrichment','error':str(e)})
    townmap=defaultdict(list)
    for t in towns:
        ids=t.get('sourceIds',{})
        if ids.get('wikidataVerifiedBy')=='P635' and ids.get('istat') and ids.get('wikidata'):townmap[ids['wikidata']].append(t)
    pp=[];birth=[];personedges=[]
    for q,p in profiles.items():
        e=humans.get(q,{})
        if 'Q5' not in wd_claim_targets(e,'P31'):continue
        p['archiveFacts']=facts(e,PERSON_FIELDS)
        p['publication_allowed']=False;p['quality']={'gate':'G1','seoIndexable':False}
        # P18 can show a monument, painting, or other nonportrait.
        for m in p.get('media',[]):m['portraitReviewRequired']=True
        pp.append(p)
        for t in qvalues(e,'P19'):
            match=townmap[t]
            birth.append({'personQid':q,'birthPlaceQid':t,'municipalityId':match[0]['id'] if len(match)==1 else None,'status':'exact_qid_P635_candidate' if len(match)==1 else 'place_review','publicationAllowed':False})
        for prop,typ in [('P463','member_of'),('P166','award_received'),('P106','occupation'),('P800','notable_work')]:
            for t in qvalues(e,prop):personedges.append({'personQid':q,'targetQid':t,'type':typ,'sourceProperty':prop,'sourceUrl':'https://www.wikidata.org/wiki/'+q,'publicationAllowed':False})
    table(out,'person_profiles',pp);table(out,'birthplace_crosswalk',birth);table(out,'person_external_relations',personedges)
    return {'peakQidsRequested':len(peak_ids),'peakMetadataRows':len(peaks),'peakFieldCoverage':dict(Counter(k for r in peaks for k in r['facts'])),'peakCrosswalkStatuses':dict(Counter(r['catalogStatus'] for r in peaks)),'peakExternalRelations':len(edges),'uniqueHumanProfiles':len(pp),'biographies':sum(bool(p.get('biography')) for p in pp),'profilesWithMediaReferences':sum(bool(p.get('media')) for p in pp),'birthplaceClaims':len(birth),'municipalityCandidates':sum(bool(b['municipalityId']) for b in birth),'personExternalRelations':len(personedges),'personQidsRequested':len(person_ids),'note':'Media references, no new binary photo download in this job; previous photo archive preserved.'}
def selftest():
    d={'document_id':7,'route_length':100,'height_diff_up':0,'rock_free_rating':'6a','locales':[{'lang':'it','route_history':'Apertura nel 1933 da Mario Rossi; Prima invernale 1960.'}],'associations':{'waypoints':[]}}
    r=route_meta(d,{});assert r['fields']['route_length']['unit']=='m' and r['fields']['height_diff_up']['value']==0
    rows=history_rows(r,[(re.compile('Mario Rossi',re.I),'Q1')])
    assert [x['eventTypeCandidate'] for x in rows]==['route_opening','first_winter'] and rows[0]['personMentionQids']==['Q1'] and not rows[0]['participantRoleVerified']
    assert history_rows(route_meta({'document_id':8,'locales':[{'route_history':'Visita nel 2001'}]},{}),[])==[]
    print('metadata and event-marker tests OK')
def main():
    a=argparse.ArgumentParser()
    for x in ('out','macro','first','wiki','c2c'):a.add_argument('--'+x,type=Path,required=True)
    a.add_argument('--source',choices=['routes','atlas'],required=True);a.add_argument('--new-limit',type=int,default=1200);a.add_argument('--self-test',action='store_true');args=a.parse_args()
    if args.self_test:selftest();return
    out=args.out;out.mkdir(parents=True,exist_ok=True)
    fetch=IncrementalFetcher(out,[args.c2c,args.macro,args.first,args.wiki]);errors=[]
    report={'source':args.source,'generatedAt':datetime.now(timezone.utc).isoformat(),'publicationAllowed':0}
    try:report.update(routes(args,fetch,out,errors) if args.source=='routes' else atlas(args,fetch,out,errors))
    except Exception as e:errors.append({'stage':'fatal','error':repr(e)});report['status']='partial'
    table(out,'errors',errors+fetch.failures);report['errors']=len(errors)+len(fetch.failures);report['cacheHitsFromPrevious']=fetch.reused
    sqlite_tables(out);save(out/'report.json',report);print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
    if 'uniqueMetadataRoutes' not in report and 'peakMetadataRows' not in report:raise SystemExit('No completed collection report')
if __name__=='__main__':main()
