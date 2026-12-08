#!/usr/bin/env python3
"""One-shot completion across historical alpinism V3; no production writes."""
import argparse, csv, json, sqlite3, shutil, re, hashlib, unicodedata
from pathlib import Path
from collections import Counter, defaultdict
from datetime import datetime, timezone
from macro_import import UA, read, save, labels, wd_claim_targets, MOUNTAIN_ROLE_IDS
from consolidate_people_events_v2 import canon, qid, human, proper_name, jid, js, add_entity
from prepare_people_preview_v3 import atlas_index, stable_filename, ROLE, wikipedia_names
from wikidata_snapshot_reader import SnapshotReader, discover, collect, text_data, dates, entity, now, chunks
from consolidate_people_events_v2 import Fetch
def getyear(v):
    m=re.match(r'^\+?(\d{4})(?:-|$)',str(v or ''))
    return int(m[1]) if m else None
def datedisplay(r):
    if not str(r.get('calendar','')).endswith('/Q1985727'):return None
    m=re.match(r'^\+?(\d{4})-(\d{2})-(\d{2})T',r['value'].get('value',''))
    if not m:return None
    p=int(r.get('precision') or 0);y,mo,d=m.groups()
    if p==9:return y
    if p==10 and mo!='00':return y+'-'+mo
    if p==11 and mo!='00' and d!='00':return '-'.join(m.groups())
    return None
def export_table(c,n,o):
    cur=c.execute('SELECT * FROM '+n);keys=[x[0] for x in cur.description];count=0
    with (o/(n+'.jsonl')).open('w',encoding='utf8') as j,(o/(n+'.csv')).open('w',encoding='utf8',newline='') as f:
        w=csv.writer(f);w.writerow(keys)
        for r in cur:j.write(js(dict(r))+'\n');w.writerow([r[k] for k in keys]);count+=1
    return count
def main():
    a=argparse.ArgumentParser()
    for x in ('previous','atlas','out'):a.add_argument('--'+x,type=Path,required=True)
    args=a.parse_args();prev=args.previous;out=args.out;out.mkdir(parents=True,exist_ok=True)
    old=read(prev/'report.json');assert old['quality']['integrity']=='ok'
    shutil.copy2(prev/'alpinismo-v3.sqlite',out/'alpinismo-reconciled.sqlite')
    for folder in ('preview','media'):
        if (prev/folder).exists():shutil.copytree(prev/folder,out/folder,dirs_exist_ok=True)
    shutil.copy2(prev/'report.json',out/'manifest-v3.json')
    c=sqlite3.connect(out/'alpinismo-reconciled.sqlite');c.row_factory=sqlite3.Row;c.execute('PRAGMA foreign_keys=ON')
    c.executescript("""
    CREATE TABLE snapshot_claims (id TEXT PRIMARY KEY,qid TEXT NOT NULL,property TEXT NOT NULL,value_json TEXT NOT NULL,query_hash TEXT NOT NULL,endpoint TEXT NOT NULL,retrieved_at TEXT NOT NULL,payload_json TEXT NOT NULL);
    CREATE INDEX snapshot_qid ON snapshot_claims(qid,property);
    CREATE TABLE reconciliation_all (id TEXT PRIMARY KEY, source_kind TEXT NOT NULL,source_id TEXT NOT NULL,original_name TEXT,target_person_id TEXT REFERENCES entities(id),status TEXT NOT NULL,evidence_json TEXT NOT NULL);
    CREATE TABLE snapshot_atlas_links (id TEXT PRIMARY KEY, entity_id TEXT NOT NULL REFERENCES entities(id),atlas_id TEXT NOT NULL,relation_type TEXT NOT NULL,status TEXT NOT NULL,source_url TEXT,payload_json TEXT NOT NULL);
    CREATE TABLE snapshot_event_links (person_id TEXT NOT NULL REFERENCES entities(id),event_id TEXT NOT NULL REFERENCES events(id),evidence_id TEXT NOT NULL REFERENCES evidence(id),role TEXT NOT NULL,status TEXT NOT NULL,PRIMARY KEY(person_id,event_id,evidence_id,role));
    CREATE TABLE snapshot_profile_index (person_id TEXT PRIMARY KEY REFERENCES entities(id),qid TEXT,filename TEXT NOT NULL,status TEXT NOT NULL,payload_json TEXT NOT NULL);
    """)
    people={r['id']:dict(r) for r in c.execute("SELECT id,name,source_ids_json FROM entities WHERE kind='person'")}
    ids={r['value']:r['entity_id'] for r in c.execute("SELECT i.value,i.entity_id FROM identifiers i JOIN entities e ON i.entity_id=e.id WHERE i.scheme='wikidata' AND e.kind='person'")}
    all_qids={r[0] for r in c.execute("SELECT value FROM identifiers WHERE scheme='wikidata'") if qid(r[0])}
    raw=read(prev/'wikidata_person_claims_v3.json')
    old_profiles={r['qid']:json.loads(r['profile_json']) for r in c.execute('SELECT * FROM profile_overlay_v3') if qid(r['qid'])}
    index=read(prev/'preview/people-index.json')['records'];by_person={r['id']:r for r in index}
    oldres={r['source_person_id']:dict(r) for r in c.execute('SELECT * FROM person_resolution_v3 WHERE source_person_id IS NOT NULL')}
    oldmentions={r['mention_id']:dict(r) for r in c.execute('SELECT * FROM person_resolution_v3 WHERE mention_id IS NOT NULL')}
    jobs=[];names={};candidates=defaultdict(set)
    for r in c.execute("SELECT i.*,e.name FROM person_identity_v2 i JOIN entities e ON i.source_person_id=e.id"):
        v=dict(r);o=oldres.get(v['source_person_id'],{})
        years=json.loads(v['reasons_json']).get('historicalYears',[])
        e=json.loads(v['candidates_json']);extra=json.loads(o.get('evidence_json','{}'))
        qset=set(e.get('discoveredQids',[])+extra.get('candidateQids',[]))
        target=o.get('target_person_id') or v['proposed_person_id']
        n=v['name'];k=canon(n);names[k]=n;candidates[k].update(q for q in qset if qid(q))
        jobs.append({'kind':'legacy','sourceId':v['source_person_id'],'name':n,'key':k,'years':years,'priorTarget':target,'priorStatus':o.get('status') if o.get('target_person_id') else v['status']})
    for r in c.execute("SELECT m.*,e.date_start,e.status event_status FROM historical_mentions_v2 m JOIN events e ON e.id=m.event_id"):
        v=dict(r);o=oldmentions.get(v['id'],{});e=json.loads(v['candidates_json']);extra=json.loads(o.get('evidence_json','{}'))
        n=v['original_text'];k=canon(n);names[k]=n;candidates[k].update(q for q in e.get('discoveredQids',[])+extra.get('candidateQids',[]) if qid(q))
        jobs.append({'kind':'mention','sourceId':v['id'],'name':n,'key':k,'years':[y] if (y:=getyear(v['date_start'])) else [],'priorTarget':o.get('target_person_id') or v['person_id'],'priorStatus':o.get('status') if o.get('target_person_id') else v['status'],'event':v['event_id'],'evidence':v['evidence_id'],'blocked':v['event_status']=='blocked'})
    # All named candidates (not first 200), excluding no-name fragments only.
    lookup={j['key']:j['name'] for j in jobs if not j['priorTarget'] and proper_name(j['name'])}
    reader=SnapshotReader(out/'snapshot-cache',UA,budget=160)
    unprocessed_names=[];unprocessed=[]
    ok=reader.probe();print('SPARQL primary',reader.selected,'probe',ok,'names',len(lookup),'known QIDs',len(all_qids),flush=True)
    hits=discover(reader,lookup.values(),unprocessed_names) if ok else []
    if not ok:unprocessed_names=list(lookup.values())
    for r in hits:candidates[canon(r['name'])].add(r['qid'])
    save(out/'name_discovery.json',hits)
    # Full known QID inventory, plus every candidate from earlier passes and
    # discovery. Preserve a list of unprocessed IDs, even on provider failure.
    target_ids=all_qids|{q for rr in candidates.values() for q in rr}|{r[0] for r in c.execute('SELECT target_qid FROM named_after_v2') if qid(r[0])}
    people_qids=set(ids)|{q for rr in candidates.values() for q in rr}
    # Prioritize candidate identities and actual people; all other QIDs follow.
    direct=collect(reader,people_qids,unprocessed) if ok else []
    if ok:direct+=collect(reader,target_ids-people_qids,unprocessed)
    else:unprocessed.extend({'qid':q,'section':'direct_claims'} for q in sorted(target_ids))
    byprop=defaultdict(lambda:defaultdict(list))
    for r in direct:byprop[r['qid']][r['property']].append(r)
    human_qids={q for q in people_qids if any(entity(r['value']['value'])=='Q5' for r in byprop[q]['P31']) or human(raw.get(q,{}))}
    occupations={entity(r['value']['value']) for q in human_qids for r in byprop[q]['P106']};occupations.discard(None)
    trows=text_data(reader,human_qids|occupations,unprocessed) if ok else []
    drows=dates(reader,human_qids,unprocessed) if ok else []
    if not ok:unprocessed.extend({'qid':q,'section':'human_metadata'} for q in sorted(people_qids))
    txt=defaultdict(list);dt=defaultdict(lambda:defaultdict(list))
    for r in trows:txt[r['qid']].append(r)
    for r in drows:dt[r['qid']][r['property']].append(r)
    for r in direct+trows+drows:
        c.execute('INSERT OR IGNORE INTO snapshot_claims VALUES (?,?,?,?,?,?,?,?)',('claim:'+jid(r),r['qid'],r['property'],js(r['value']),r['queryHash'],r['endpoint'],r['retrievedAt'],js(r)))
    def directids(q,p):return {x for r in byprop[q][p] if (x:=entity(r['value']['value']))}
    def texts(q,prop):return {r['value']['value'] for r in txt[q] if r['property'].endswith(prop)}
    def knownnames(q):
        return {canon(n) for n in texts(q,'label')|texts(q,'altLabel')|labels(raw.get(q,{}))}
    def mountain(q):
        occ=directids(q,'P106')|wd_claim_targets(raw.get(q,{}),'P106')
        return bool(occ&set(MOUNTAIN_ROLE_IDS)) or bool(ROLE.search(' '.join(texts(q,'description')|{n for o in occ for n in texts(o,'label')}|{x.get('value','') for x in raw.get(q,{}).get('descriptions',{}).values()})))
    def lifespan(q,years):
        # Reject conflicts, preserve uncertain date precision.
        birth={getyear(r['value']['value']) for r in dt[q]['P569']};death={getyear(r['value']['value']) for r in dt[q]['P570']}
        birth.discard(None);death.discard(None)
        if len(birth)>1 or len(death)>1:return False
        if not years:return True
        b=next(iter(birth),None);d=next(iter(death),None)
        if b is None and d is None:
            p=old_profiles.get(q,{})
            b=getyear(p.get('birthDate'));d=getyear(p.get('deathDate'))
        return not ((b is not None and b+10>min(years)) or (d is not None and d<max(years)))
    # Exact name, human P31, mountain-role and chronology. Never merge IDs.
    nameidx=defaultdict(set)
    for q in human_qids:
        for n in knownnames(q):nameidx[n].add(q)
    resolved=Counter();new_qids=set();new_links=0
    for j in jobs:
        good=sorted(q for q in candidates[j['key']]|nameidx[j['key']] if q in human_qids and j['key'] in knownnames(q) and mountain(q) and lifespan(q,j['years']))
        target=j['priorTarget'];status='previous_candidate_preserved' if target else 'unresolved'
        if j.get('blocked'):target=None;status='blocked'
        elif target:
            # Preserve but flag a new conflict, never silently change target.
            tq=next((q for q,i in ids.items() if i==target),None)
            if tq and (not lifespan(tq,j['years']) or len(good)>1 or good and tq not in good):status='previous_candidate_conflict_review'
        elif len(good)==1:
            q=good[0];target=add_entity(c,q,j['name'])
            if target:
                if q not in ids:new_qids.add(q)
                ids[q]=target;status='compatible_identity_candidate'
            else:status='identifier_conflict'
        elif len(good)>1:status='ambiguous'
        elif not proper_name(j['name']):status='incomplete_name_review'
        elif j['name'] in unprocessed_names:status='source_unavailable_review'
        data={**j,'candidateQids':sorted(candidates[j['key']]|nameidx[j['key']]),'compatibleQids':good,'automaticMerge':False,'sourceQueries':sorted({r['queryHash'] for q in good for r in byprop[q]['P31']+byprop[q]['P106']+dt[q]['P569']+dt[q]['P570']})}
        c.execute('INSERT INTO reconciliation_all VALUES (?,?,?,?,?,?,?)',('resolution:'+jid(j['kind'],j['sourceId']),j['kind'],j['sourceId'],j['name'],target,status,js(data)))
        resolved[status]+=1
        if target and status=='compatible_identity_candidate':
            if j['kind']=='mention':
                c.execute('INSERT OR IGNORE INTO snapshot_event_links VALUES (?,?,?,?,?)',(target,j['event'],j['evidence'],'explicit_actor_candidate','snapshot_identity_review'))
            else:
                c.execute("""INSERT OR IGNORE INTO snapshot_event_links SELECT ?,p.event_id,p.evidence_id,'identity_projected_candidate','snapshot_identity_review' FROM participants p JOIN events e ON p.event_id=e.id WHERE p.person_id=? AND p.status!='blocked' AND e.status!='blocked'""",(target,j['sourceId']))
    # Independent Wikipedia biography retrieval only for newly identified or
    # missing biographies, batched; QID must agree, no individual scraping.
    missing_bios={q:next(iter(sorted(texts(q,'label'))),None) or old_profiles.get(q,{}).get('name') or people.get(ids[q],{}).get('name') for q in ids if q in human_qids and mountain(q) and not old_profiles.get(q,{}).get('textSources')}
    missing_bios={q:n for q,n in missing_bios.items() if n and proper_name(n)}
    wiki_errors=[];wiki_fetch=Fetch(out,[prev]);wiki=wikipedia_names(wiki_fetch,list(dict.fromkeys(missing_bios.values())),wiki_errors) if missing_bios else {}
    new_bios={}
    for q,n in missing_bios.items():
        matches=[r for r in wiki.get(canon(n),[]) if r['qid']==q]
        if matches:new_bios[q]=matches[0]
    byq,byid,gn,towns=atlas_index(args.atlas)
    def link(e,a,typ,status,source,payload):
        c.execute('INSERT OR IGNORE INTO snapshot_atlas_links VALUES (?,?,?,?,?,?,?)',('link:'+jid(e,a,typ,status),e,a,typ,status,source,js(payload)))
    for q,i in ids.items():
        for place in directids(q,'P19'):
            if len(towns[place])==1:
                a=next(iter(towns[place]));link(i,a,'born_in','exact_qid_P635_candidate','https://www.wikidata.org/wiki/'+q,{'birthPlaceQid':place,'target':byid[a]})
    # Explicit eponym P138 from known target QIDs; do not infer from names.
    for q in target_ids:
        targets=byq.get(q,{})
        if len(targets)!=1:continue
        a=next(iter(targets))
        for p in directids(q,'P138'):
            if p in ids:link(ids[p],a,'namesake_of','explicit_P138_exact_target_qid_candidate','https://www.wikidata.org/wiki/'+q,{'targetQid':q,'target':byid[a]})
    # Exact catalog IDs, never name-only or proximity alone.
    for q,eid in [(r[0],r[1]) for r in c.execute("SELECT value,entity_id FROM identifiers WHERE scheme='wikidata'")]:
        if q in byq and len(byq[q])==1:
            a=next(iter(byq[q]));link(eid,a,'same_identity','exact_atlas_qid_candidate','https://www.wikidata.org/wiki/'+q,byid[a])
    # Preserve all previous profile JSONs, enrich them and create new files.
    preview=out/'preview';eventindex={r['id']:r for r in read(preview/'event-index.json')['records']}
    rev=read(preview/'atlas-reverse-index.json');reverse=defaultdict(list,rev)
    source_links=defaultdict(list)
    for r in c.execute('SELECT * FROM snapshot_atlas_links'):
        source_links[r['entity_id']].append({'atlasId':r['atlas_id'],'type':r['relation_type'],'status':r['status'],'sourceUrl':r['source_url'],'target':byid.get(r['atlas_id'])})
    existing_events=defaultdict(list)
    for r in c.execute('SELECT l.*,s.url,s.licence,s.provider,e.kind FROM snapshot_event_links l JOIN evidence e ON e.id=l.evidence_id JOIN sources s ON s.id=e.source_id'):
        e=eventindex.get(r['event_id'])
        if e:existing_events[r['person_id']].append({'eventId':e['id'],'groupId':e['groupId'],'subjectId':e['subjectId'],'subjectName':e['subjectName'],'type':e['type'],'date':e['date'],'datePrecision':e['datePrecision'],'role':r['role'],'status':r['status'],'evidence':{'id':r['evidence_id'],'kind':r['kind'],'url':r['url'],'licence':r['licence'],'provider':r['provider']},'subjectAtlasCandidates':source_links[e['subjectId']]})
    outidx=[];prio=[];updated=0
    idq={i:q for q,i in ids.items()}
    for i in sorted(set(by_person)|set(ids.values())):
        oldrow=by_person.get(i);q=idq.get(i) or (oldrow or {}).get('qid')
        if oldrow:p=read(preview/oldrow['file']);fn=oldrow['file']
        else:
            name=next(iter(sorted(texts(q,'label'))),None) or c.execute('SELECT name FROM entities WHERE id=?',(i,)).fetchone()[0]
            p={'id':i,'qid':q,'name':name,'quality':{'gate':'G1','seoIndexable':False},'status':'candidate_incomplete','timeline':[],'relations':[],'textSources':[],'mediaReferences':[],'archivedPhotos':[],'publicationAllowed':False}
            fn='people/'+stable_filename(i)
        if q:
            if q in new_bios and not p.get('textSources'):
                p['textSources']=[new_bios[q]];p['biography']=new_bios[q]['text']
            facts={}
            for prop in ('P569','P570'):
                rr=dt[q][prop];vs={datedisplay(r) for r in rr};vs.discard(None)
                if len(vs)==1:
                    v=next(iter(vs));field='birthDate' if prop=='P569' else 'deathDate'
                    # Existing source value is not silently overridden.
                    if not p.get(field):p[field]=v
                    facts[field]=rr
            if facts:p['snapshotDateFacts']=facts
            p['snapshotSourceClaims']=[r for prop in ('P19','P20','P27','P106','P463','P166','P800','P742','P18') for r in byprop[q][prop]]
            if q in human_qids:p['quality']['humanClaimChecked']=True
            if mountain(q):p['quality']['mountainRoleAttested']=True
        p['timeline']=list({js(x):x for x in p.get('timeline',[])+existing_events[i]}.values())
        p['timeline'].sort(key=lambda x:(x.get('date') or '9999',x.get('eventId') or ''))
        p['relations']=list({js(x):x for x in p.get('relations',[])+source_links[i]}.values())
        eligible=bool(q and p['quality'].get('humanClaimChecked') and p['quality'].get('mountainRoleAttested') and p.get('textSources') and any(x['role'] in ('participant_candidate','identity_projected_candidate','explicit_actor_candidate') for x in p['timeline']))
        p['quality'].update({'previewEligible':eligible,'seoIndexable':False,'publicationAllowed':False,'candidateEventCount':len({x['eventId'] for x in p['timeline']}),'sourceBiographyPresent':bool(p.get('textSources'))})
        p['status']='priority_editorial_preview' if eligible else ('candidate_incomplete' if q else 'historical_identity_review')
        p['publicationAllowed']=False
        save(preview/fn,p)
        row={'id':i,'qid':q,'name':p['name'],'file':fn,'status':p['status'],'eventCount':p['quality']['candidateEventCount'],'hasBiography':bool(p.get('textSources')),'mediaCount':len(p.get('archivedPhotos',[])),'publicationAllowed':False}
        outidx.append(row)
        if eligible:prio.append(row)
        c.execute('INSERT INTO snapshot_profile_index VALUES (?,?,?,?,?)',(i,q,fn,p['status'],js(row)))
        for r in source_links[i]:reverse[r['atlasId']].append({'personId':i,'type':r['type'],'status':r['status']})
        for ev in p['timeline']:
            for r in source_links[ev['subjectId']]:reverse[r['atlasId']].append({'personId':i,'eventId':ev['eventId'],'type':'historical_participation_candidate','status':ev['status']})
    save(preview/'people-index.json',{'schemaVersion':'3.1.0','publicationAllowed':False,'records':outidx})
    save(preview/'editorial-preview-index.json',{'schemaVersion':'3.1.0','publicationAllowed':False,'records':prio})
    save(preview/'atlas-reverse-index.json',{k:list({js(x):x for x in v}.values()) for k,v in reverse.items()})
    save(out/'unprocessed.json',{'names':unprocessed_names,'qidSections':unprocessed,'unresolvedRows':sum(v for k,v in resolved.items() if k not in ('previous_candidate_preserved','compatible_identity_candidate'))})
    c.commit();assert c.execute('PRAGMA integrity_check').fetchone()[0]=='ok';assert not c.execute('PRAGMA foreign_key_check').fetchall()
    assert c.execute('SELECT count(*) FROM events').fetchone()[0]==old['sourceEventsPreserved']
    assert c.execute('SELECT count(*) FROM participants').fetchone()[0]==old['sourceParticipationsPreserved']
    assert c.execute('SELECT count(*) FROM entities WHERE publication_allowed<>0 OR seo_indexable<>0').fetchone()[0]==0
    counts={n:export_table(c,n,out) for n in ('snapshot_claims','reconciliation_all','snapshot_atlas_links','snapshot_event_links','snapshot_profile_index')}
    report={'schemaVersion':'3.1.0','sourceArtifact':16174690495,'generatedAt':now(),'selectedEndpoint':reader.selected,'endpointProbeSucceeded':ok,'allIdentityAndMentionRows':len(jobs),'distinctUnresolvedNamesSelected':len(lookup),'namesNotQueriedSuccessfully':len(unprocessed_names),'qidsTargeted':len(target_ids),'qidsWithDirectFacts':len({r['qid'] for r in direct}),'qidSectionsUnprocessed':len(unprocessed),'newQids':len(new_qids),'resolutionStatuses':dict(resolved),'newBiographies':len(new_bios),'profiles':len(outidx),'priorityPreviewProfiles':len(prio),'profilesWithBiography':sum(r['hasBiography'] for r in outidx),'atlasLinksByType':dict(c.execute('SELECT relation_type,count(*) FROM snapshot_atlas_links GROUP BY relation_type')),'counts':counts,'snapshotRequests':reader.requests,'snapshotCacheHits':reader.cache_hits,'snapshotErrors':reader.errors,'providerStops':reader.stopped,'wikiErrors':wiki_errors+wiki_fetch.failures,'quality':{'integrity':'ok','foreignKeys':'ok','publicationAllowed':0,'automaticSemanticMerge':False,'status':'partial_source_recovery' if unprocessed or unprocessed_names else 'recovery_pass_complete_candidates_only'}}
    save(out/'report.json',report);c.close();print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
