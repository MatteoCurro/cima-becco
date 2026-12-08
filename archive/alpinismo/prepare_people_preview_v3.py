#!/usr/bin/env python3
"""Fast incremental V3: preserve V2, exact-source crosswalk and offline preview adapter."""
import argparse, csv, hashlib, json, re, shutil, sqlite3, time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote
from macro_import import read, save, labels, vals, wd_claim_targets, desc, MOUNTAIN_ROLE_IDS
from consolidate_people_events_v2 import Fetch, canon, qid, human, year, date_ok, add_entity, proper_name, jid, js
from enrich_municipality_people_v1 import enrich_profiles
ROLE=re.compile(r"\b(?:alpinist[ae]?|alpiniste|mountaineer|mountain climber|mountain guide|guida alpina|guide de haute montagne|rock climber|climber|arrampicator[ei]|arrampicatrice|bergsteiger(?:in)?|bergführer(?:in)?|escalador(?:a)?|escalade|kletterer(?:in)?|sci[ -]?alpinist[ae]|ski mountaineer)\b",re.I)
WD='https://www.wikidata.org/w/api.php'
def now():return datetime.now(timezone.utc).isoformat()
def opt(p,default):return read(p) if p.exists() else default
def batched(xs,size):
    for i in range(0,len(xs),size):yield xs[i:i+size]
def stable_filename(i):return re.sub(r'[^A-Za-z0-9_-]','_',i)+'-'+jid(i)[:8]+'.json'
def name_matches(n,other):return canon(n)==canon(other)
def role(e,role_cache):
    if not human(e):return False
    ids=wd_claim_targets(e,'P106')
    return bool(ids & set(MOUNTAIN_ROLE_IDS)) or bool(ROLE.search(desc(e))) or any(ROLE.search(' '.join(labels(role_cache.get(q,{})))) for q in ids)
def wd_batches(fetch,ids,errors):
    result={}
    for b in batched(sorted(set(ids)),40):
        if fetch.blocked.get('www.wikidata.org'):break
        try:
            d=fetch(WD,{'action':'wbgetentities','ids':'|'.join(b),'props':'claims|labels|descriptions|aliases|sitelinks','languages':'it|en|de|fr','sitefilter':'itwiki|enwiki|dewiki|frwiki','format':'json','maxlag':5})
            result.update({q:e for q,e in d.get('entities',{}).items() if qid(q) and not e.get('missing')})
        except Exception as e:
            errors.append({'stage':'wikidata_batch','count':len(b),'error':str(e)[:250]})
            if fetch.blocked.get('www.wikidata.org'):break
    return result
def wikipedia_names(fetch,names,errors):
    # Independent encyclopedic source, not a bypass of a Wikidata rate limit.
    # Exact title/redirect from a public article, with QID and mountaineering
    # context; result remains an identity candidate if P31/lifespan unavailable.
    found=defaultdict(list);pending={canon(n):n for n in names}
    for lang in ('it','fr','en','de'):
        host=lang+'.wikipedia.org'
        for b in batched(list(pending.values()),20):
            if host in fetch.blocked:break
            try:
                d=fetch('https://'+host+'/w/api.php',{'action':'query','format':'json','formatversion':'2','prop':'pageprops|extracts','ppprop':'wikibase_item|disambiguation','exintro':'1','explaintext':'1','exchars':'1300','redirects':'1','titles':'|'.join(b)})['query']
                redirects={x['from']:x['to'] for x in d.get('normalized',[])+d.get('redirects',[])}
                pages={x['title']:x for x in d.get('pages',[]) if not x.get('missing')}
                for n in b:
                    t=n
                    for _ in range(5):
                        if t not in redirects:break
                        t=redirects[t]
                    p=pages.get(t,{})
                    props=p.get('pageprops',{});q=props.get('wikibase_item');excerpt=p.get('extract','').strip()
                    if not qid(q) or 'disambiguation' in props or not excerpt or not ROLE.search(excerpt[:450]):continue
                    # A redirect may be a different person; require exact title
                    # (disambiguator removed) or the full original name in lead.
                    base=re.sub(r'\s*\([^)]*\)\s*$','',t)
                    if not name_matches(n,base) and canon(n) not in canon(excerpt[:180]):continue
                    row={'qid':q,'name':n,'title':t,'sourceUrl':'https://'+host+'/wiki/'+quote(t.replace(' ','_'),safe=''),'sourceId':'wikipedia:'+lang+':'+str(p['pageid']),'licence':'CC BY-SA 4.0','author':'Contributori di Wikipedia','originalLanguage':lang,'text':excerpt,'retrievedAt':now(),'kind':'source_excerpt_not_original_editorial','status':'exact_article_title_mountain_context_candidate'}
                    found[canon(n)].append(row)
            except Exception as e:errors.append({'stage':'wikipedia_batch','language':lang,'count':len(b),'error':str(e)[:250]})
        # Keep alternatives within queried language; only names without a
        # plausible source need another language.
        pending={k:n for k,n in pending.items() if not found[k]}
        if not pending:break
    return found
def iter_catalog(atlas):
    for filename in ('people-v1.json','summits-v1.json','municipalities-v1.json','refuges-v1.json','shelters-v1.json','cai-organizations-v1.json','natural-features-v1.json','natural-lakes-v1.json','settlements-v1.json','climbing-curated-public-v1.json'):
        d=opt(atlas/filename,{})
        for row in d.get('entities',d.get('records',[])):
            if not isinstance(row,dict) or not row.get('id'):continue
            yield filename,row
def atlas_index(atlas):
    byq=defaultdict(dict);byid={};gn=defaultdict(dict);towns=defaultdict(dict)
    for filename,r in iter_catalog(atlas):
        i=r['id'];ids=r.get('sourceIds') or {};q=ids.get('wikidata') or r.get('qid')
        quality=r.get('quality') or {};geo=r.get('geo') or {}
        p=geo.get('point') or r.get('point') or {}
        rec={'id':i,'kind':r.get('kind'),'name':r.get('displayName') or r.get('name'),'slug':r.get('slug'),'catalog':filename,'qualityGate':quality.get('gate'),'point':{'lat':p.get('lat'),'lon':p.get('lon',p.get('lng'))} if isinstance(p,dict) and p.get('lat') is not None else None,'qid':q if qid(q) else None}
        byid[i]=rec
        if qid(q):byq[q][i]=rec
        if filename=='municipalities-v1.json' and qid(q) and ids.get('wikidataVerifiedBy')=='P635' and ids.get('istat'):towns[q][i]=rec
        if filename=='summits-v1.json':
            g=ids.get('geonames')
            if isinstance(g,(str,int)):gn[str(g)][i]=rec
    return byq,byid,gn,towns
SCHEMA="""
CREATE TABLE person_resolution_v3 (
 id TEXT PRIMARY KEY, source_person_id TEXT REFERENCES entities(id),
 mention_id TEXT REFERENCES historical_mentions_v2(id), target_person_id TEXT REFERENCES entities(id),
 status TEXT NOT NULL, evidence_json TEXT NOT NULL
);
CREATE TABLE profile_overlay_v3 (
 person_id TEXT PRIMARY KEY REFERENCES entities(id), qid TEXT UNIQUE, profile_json TEXT NOT NULL,
 editorial_status TEXT NOT NULL, preview_eligible INTEGER NOT NULL,
 publication_allowed INTEGER NOT NULL CHECK(publication_allowed=0)
);
CREATE TABLE person_event_links_v3 (
 person_id TEXT NOT NULL REFERENCES entities(id),event_id TEXT NOT NULL REFERENCES events(id),
 evidence_id TEXT NOT NULL REFERENCES evidence(id),role TEXT NOT NULL,status TEXT NOT NULL,
 PRIMARY KEY(person_id,event_id,evidence_id,role)
);
CREATE TABLE atlas_links_v3 (
 id TEXT PRIMARY KEY, entity_id TEXT NOT NULL REFERENCES entities(id), atlas_id TEXT NOT NULL,
 relation_type TEXT NOT NULL,status TEXT NOT NULL,source_url TEXT,payload_json TEXT NOT NULL
);
CREATE INDEX p3_atlas_reverse ON atlas_links_v3(atlas_id,relation_type);
CREATE INDEX p3_person_event ON person_event_links_v3(person_id,event_id);
"""
def link(con,e,atlas,typ,status,source,payload):
    if not e or not atlas:return
    i='atlaslink:'+jid(e,atlas,typ,status,source)
    con.execute('INSERT OR IGNORE INTO atlas_links_v3 VALUES (?,?,?,?,?,?,?)',(i,e,atlas,typ,status,source,js(payload)))
def main():
    a=argparse.ArgumentParser()
    for x in ('previous','atlas','out'):a.add_argument('--'+x,type=Path,required=True)
    a.add_argument('--lookup-limit',type=int,default=200);args=a.parse_args()
    out=args.out;out.mkdir(parents=True,exist_ok=True);prev=args.previous
    report0=read(prev/'report.json')
    assert report0['quality']['integrity']=='ok' and report0['quality']['foreignKeys']=='ok'
    shutil.copy2(prev/'alpinismo-v2.sqlite',out/'alpinismo-v3.sqlite')
    if (prev/'media').exists():shutil.copytree(prev/'media',out/'media',dirs_exist_ok=True)
    shutil.copy2(prev/'report.json',out/'manifest-v2.json')
    con=sqlite3.connect(out/'alpinismo-v3.sqlite');con.row_factory=sqlite3.Row;con.execute('PRAGMA foreign_keys=ON');con.executescript(SCHEMA)
    raw=opt(prev/'wikidata_person_claims_v2.json',{})
    rows=[dict(r) for r in con.execute('SELECT * FROM person_profiles_v2')]
    profiles={r['qid']:json.loads(r['source_profile_json']) for r in rows if qid(r['qid'])}
    oldquality={r['qid']:json.loads(r['quality_json']) for r in rows if qid(r['qid'])}
    byq,byid,gn,towns=atlas_index(args.atlas)
    assert byid and towns,'Atlas input unavailable'
    print('loaded source profiles',len(rows),'atlas entities',len(byid),flush=True)
    errors=[];fetch=Fetch(out,[prev]);requests_limit=80
    # Existing discovery results and full names in V2 are reused, no new
    # full-table SPARQL search and no C2C calls.
    legacy=[dict(r) for r in con.execute("SELECT i.*,e.name FROM person_identity_v2 i JOIN entities e ON i.source_person_id=e.id")]
    mentions=[dict(r) for r in con.execute('SELECT m.*,e.date_start,e.status event_status FROM historical_mentions_v2 m JOIN events e ON e.id=m.event_id')]
    jobs=[];names={};freq=Counter();candidate_qids=defaultdict(set)
    for r in legacy:
        if r['proposed_person_id']:continue
        n=r['name'];k=canon(n)
        if not proper_name(n):continue
        names[k]=n;freq[k]+=3
        candidate_qids[k].update(json.loads(r['candidates_json']).get('discoveredQids',[]))
        jobs.append({'key':k,'source':r['source_person_id'],'mention':None,'name':n,'years':set(json.loads(r['reasons_json']).get('historicalYears',[]))})
    for r in mentions:
        if r['person_id'] or r['event_status']=='blocked':continue
        n=r['original_text'];k=canon(n)
        if not proper_name(n):continue
        names[k]=n;freq[k]+=1
        candidate_qids[k].update(json.loads(r['candidates_json']).get('discoveredQids',[]))
        jobs.append({'key':k,'source':None,'mention':r['id'],'event':r['event_id'],'evidence':r['evidence_id'],'name':n,'years':{year(r['date_start'])} if year(r['date_start']) else set()})
    selected=[k for k,_ in freq.most_common(args.lookup_limit)]
    idx=defaultdict(set)
    for q,p in profiles.items():
        for n in [p.get('name')]+list(p.get('pseudonyms') or []):
            if n:idx[canon(n)].add(q)
    for q,e in raw.items():
        if human(e):
            for n in labels(e):idx[canon(n)].add(q)
    for k in selected:candidate_qids[k].update(idx[k])
    missing=set(profiles)-raw.keys()
    for k in selected:
        qs=candidate_qids[k]
        if len(qs)<=5:missing.update(q for q in qs if qid(q) and q not in raw)
    raw.update(wd_batches(fetch,sorted(missing)[:300],errors))
    # Missing profession labels only for actual candidate occupation claims.
    rids={q for e in raw.values() if human(e) for q in wd_claim_targets(e,'P106')}
    roles=wd_batches(fetch,sorted(rids-set(MOUNTAIN_ROLE_IDS))[:100],errors)
    def compatible(k,ys):
        return [q for q in sorted(candidate_qids[k]|idx[k]) if qid(q) and human(raw.get(q,{})) and k in {canon(n) for n in labels(raw[q])} and role(raw[q],roles) and date_ok(raw[q],ys)]
    # Only unresolved names; source independently from article leads.
    wiki_names=[names[k] for k in selected if not compatible(k,set())]
    wiki=wikipedia_names(fetch,wiki_names,errors)
    for k,rr in wiki.items():
        for r in rr:candidate_qids[k].add(r['qid'])
    missing_new={r['qid'] for rr in wiki.values() for r in rr if r['qid'] not in raw}
    raw.update(wd_batches(fetch,sorted(missing_new)[:160],errors))
    for q,e in raw.items():
        if human(e):
            for n in labels(e):idx[canon(n)].add(q)
    # No destructive merge. Existing V2 candidates kept, and new compatible
    # claims are separate reviewable edges with original source/event IDs.
    new_targets={};resolution_counts=Counter()
    con.execute('INSERT INTO person_event_links_v3 SELECT person_id,event_id,evidence_id,role,status FROM person_event_links_v2')
    for j in jobs:
        k=j['key'];good=compatible(k,j['years']);target=None
        articles=wiki.get(k,[]);article_ids={r['qid'] for r in articles}
        status='unresolved'
        if len(good)==1:
            q=good[0];target=add_entity(con,q,j['name'])
            status='compatible_identity_candidate' if target else 'identifier_conflict'
            if target:new_targets[q]=target
        elif len(good)>1:status='ambiguous'
        elif len(article_ids)==1:status='article_identity_candidate_needs_human_lifespan_check'
        elif len(article_ids)>1:status='ambiguous_article_identity'
        ev={'name':j['name'],'years':sorted(j['years']),'candidateQids':sorted(candidate_qids[k]|idx[k]),'compatibleQids':good,'articleSources':articles,'automaticMerge':False}
        con.execute('INSERT INTO person_resolution_v3 VALUES (?,?,?,?,?,?)',('resolution:'+jid(j['source'],j['mention']),j['source'],j['mention'],target,status,js(ev)))
        resolution_counts[status]+=1
        if target and j['mention']:
            con.execute('INSERT OR IGNORE INTO person_event_links_v3 VALUES (?,?,?,?,?)',(target,j['event'],j['evidence'],'explicit_actor_candidate','identity_review_required'))
        if target and j['source']:
            con.execute("""INSERT OR IGNORE INTO person_event_links_v3
                SELECT ?,p.event_id,p.evidence_id,'identity_projected_candidate','identity_requires_independent_review'
                FROM participants p JOIN events e ON e.id=p.event_id WHERE p.person_id=? AND p.status!='blocked' AND e.status!='blocked'""",(target,j['source']))
    # Prior profile records preserved. Enrich only newly identified people or
    # missing fields where checked human claims exist; never re-download photos.
    person_ids={r['value']:r['entity_id'] for r in con.execute("SELECT i.value,i.entity_id FROM identifiers i JOIN entities e ON e.id=i.entity_id WHERE i.scheme='wikidata' AND e.kind='person'")}
    for q,i in new_targets.items():
        profiles.setdefault(q,{'id':i,'qid':q,'name':(raw[q].get('labels',{}).get('it') or raw[q].get('labels',{}).get('en') or {}).get('value') or i,'relations':[]})
    for q,p in profiles.items():
        if not p.get('textSources'):
            ws=[r for rr in wiki.values() for r in rr if r['qid']==q]
            if ws and human(raw.get(q,{})):
                p['textSources']=[ws[0]];p['biography']=ws[0]['text']
    pending={q:p for q,p in profiles.items() if human(raw.get(q,{})) and (not p.get('textSources') or not p.get('media') or q in new_targets)}
    try:
        er=enrich_profiles(dict(list(pending.items())[:120]),raw,getter=fetch,checked_at=now())
        errors.extend({'stage':'enrichment','error':x} for x in er.get('errors',[]))
    except Exception as e:errors.append({'stage':'enrichment','error':str(e)[:250]})
    # Atlas links: exact QID, existing municipal P635, explicit P138.
    # Do not infer eponymy from an identical name or proximity.
    for q,p in profiles.items():
        i=person_ids.get(q)
        if not i:continue
        if i in byid and byid[i].get('qid')==q:
            link(con,i,i,'same_identity','exact_canonical_person_qid','https://www.wikidata.org/wiki/'+q,byid[i])
        birth=wd_claim_targets(raw[q],'P19') if human(raw.get(q,{})) else set(p.get('birthPlaceQids',[]))
        for t in birth:
            if len(towns[t])==1:
                target=next(iter(towns[t].values()));link(con,i,target['id'],'born_in','exact_qid_P635_candidate','https://www.wikidata.org/wiki/'+q,{'birthPlaceQid':t,'target':target})
    for r in con.execute('SELECT * FROM named_after_v2'):
        q=r['target_qid'];targets=byq.get(q,{})
        if len(targets)==1:
            target=next(iter(targets.values()));link(con,r['person_id'],target['id'],'namesake_of','explicit_P138_exact_target_qid_candidate',r['source_url'],{'targetQid':q,'target':target})
    for r in con.execute("SELECT i.value qid,i.entity_id FROM identifiers i JOIN entities e ON e.id=i.entity_id WHERE i.scheme='wikidata' AND e.kind='peak'"):
        targets={i:t for i,t in byq.get(r['qid'],{}).items() if t['catalog']=='summits-v1.json'}
        if len(targets)==1:
            target=next(iter(targets.values()));link(con,r['entity_id'],target['id'],'same_identity','exact_atlas_summit_qid_candidate','https://www.wikidata.org/wiki/'+r['qid'],target)
    for r in con.execute("SELECT * FROM crosswalk WHERE target_scheme='atlas' AND status IN ('id_coordinate_candidate','identity_verified')"):
        target=byid.get(r['target_id'])
        if target is None and r['target_id'].startswith('gn'):
            matches=gn.get(r['target_id'][2:],{})
            if len(matches)==1:target=next(iter(matches.values()))
        if target and target['catalog']=='summits-v1.json':
            source=con.execute('SELECT url FROM sources WHERE id=?',(r['source_id'],)).fetchone()
            link(con,r['entity_id'],target['id'],'same_identity','prior_identifier_coordinate_candidate',source[0] if source else None,{'target':target,'crosswalkId':r['id'],'priorStatus':r['status']})
    # Preview is not public or G2. Use actual source texts and full provenance,
    # do not invent biographies or publish unresolved attribution.
    preview=out/'preview';(preview/'people').mkdir(parents=True,exist_ok=True)
    media_by=defaultdict(list)
    for r in con.execute('SELECT * FROM media WHERE archive_path IS NOT NULL'):
        m=dict(r)
        if (out/m['archive_path']).is_file():media_by[m['entity_id']].append({'id':m['id'],'archivePath':m['archive_path'],'sha256':m['sha256'],'licence':m['licence'],'author':m['author'],'url':m['url'],'portraitReviewRequired':True})
    base_people={r['person_id']:r for r in rows}
    entity_names={r['id']:r['name'] for r in con.execute('SELECT id,name FROM entities')}
    evidence_cache={}
    def evidence(eid):
        if eid not in evidence_cache:
            r=con.execute('SELECT e.id,e.kind,s.url,s.licence,s.provider FROM evidence e JOIN sources s ON s.id=e.source_id WHERE e.id=?',(eid,)).fetchone()
            evidence_cache[eid]=dict(r) if r else None
        return evidence_cache[eid]
    event_cache={}
    for r in con.execute('SELECT e.*,g.group_id FROM events e JOIN event_group_members_v2 g ON g.event_id=e.id'):
        event_cache[r['id']]=dict(r)
    atlas_links=defaultdict(list)
    for r in con.execute('SELECT * FROM atlas_links_v3 ORDER BY entity_id,atlas_id'):
        atlas_links[r['entity_id']].append({'atlasId':r['atlas_id'],'type':r['relation_type'],'status':r['status'],'sourceUrl':r['source_url'],'target':byid.get(r['atlas_id'])})
    preview_rows=[];profile_counts=Counter();front_index=[];reverse=defaultdict(list)
    for i in sorted(set(base_people)|set(person_ids.values())):
        old=base_people.get(i);q=old['qid'] if old else next((q for q,pid in person_ids.items() if pid==i),None)
        p=profiles.get(q) if q else (json.loads(old['source_profile_json']) if old else None)
        if not p:continue
        p=dict(p);p['id']=i;p['publicationAllowed']=False;p['quality']={'gate':'G1' if q else 'G0','seoIndexable':False};p['claim']={'status':'not_enabled','verifiedUserId':None};p.pop('avatarMediaId',None)
        texts=[t for t in p.get('textSources',[]) if t.get('sourceUrl') and t.get('licence') and t.get('text')]
        p['textSources']=texts
        # keep only sourced extracts in preview, not unattributed biography.
        p['biography']=texts[0]['text'] if texts else None
        # Archive original data retains everything; profile preview excludes
        # current private locations/contact fields and unlicensed avatar use.
        p['media']=[{**m,'needsPortraitReview':True} for m in p.get('media',[]) if m.get('licence') and m.get('sourceUrl')]
        links=[]
        for r in con.execute("SELECT * FROM person_event_links_v3 WHERE person_id=? AND status!='blocked' ORDER BY event_id",(i,)):
            e=event_cache[r['event_id']]
            if e['status']=='blocked':continue
            links.append({'eventId':e['id'],'groupId':e['group_id'],'subjectId':e['subject_id'],'subjectName':entity_names.get(e['subject_id']),'type':e['event_type'],'date':e['date_start'],'datePrecision':e['date_precision'],'role':r['role'],'status':r['status'],'evidence':evidence(r['evidence_id']),'subjectAtlasCandidates':atlas_links[e['subject_id']]})
        links.sort(key=lambda x:(x['date'] or '9999',x['eventId']))
        prior=oldquality.get(q,{})
        checked=human(raw.get(q,{})) or prior.get('humanClaimChecked',False)
        mountain=role(raw.get(q,{}),roles) or prior.get('mountainRoleAttested',False)
        attribution=any(x['role'] in ('participant_candidate','identity_projected_candidate','explicit_actor_candidate') for x in links)
        eligible=bool(q and checked and mountain and texts and attribution)
        status='priority_editorial_preview' if eligible else 'candidate_incomplete'
        if not q:status='historical_identity_review'
        # Source profile still carries archival original fields; compact
        # preview JSON uses explicit whitelist and no private account links.
        quality={'humanClaimChecked':bool(checked),'mountainRoleAttested':bool(mountain),'sourceBiographyPresent':bool(texts),'candidateEventCount':len({x['eventId'] for x in links}),'previewEligible':eligible,'gate':p['quality']['gate'],'seoIndexable':False,'publicationAllowed':False}
        con.execute('INSERT INTO profile_overlay_v3 VALUES (?,?,?,?,?,0)',(i,q,js(p),status,int(eligible)))
        profile_counts[status]+=1
        rec={'id':i,'qid':q,'name':p.get('name') or entity_names[i],'status':status,'quality':quality,'birthDate':p.get('birthDate'),'deathDate':p.get('deathDate'),'description':p.get('description') if p.get('descriptionSourceUrl') else None,'descriptionSourceUrl':p.get('descriptionSourceUrl'),'pseudonyms':p.get('pseudonyms',[]),'biography':p['biography'],'textSources':texts,'mediaReferences':p['media'],'archivedPhotos':media_by[i],'relations':atlas_links[i],'timeline':links,'publicationAllowed':False}
        fn=stable_filename(i)
        save(preview/'people'/fn,rec)
        front_index.append({'id':i,'name':rec['name'],'qid':q,'file':'people/'+fn,'status':status,'eventCount':quality['candidateEventCount'],'hasBiography':bool(texts),'mediaCount':len(media_by[i]),'publicationAllowed':False})
        if eligible:preview_rows.append(front_index[-1])
        for r in atlas_links[i]:reverse[r['atlasId']].append({'personId':i,'type':r['type'],'status':r['status']})
        for ev in links:
            for r in ev['subjectAtlasCandidates']:
                reverse[r['atlasId']].append({'personId':i,'eventId':ev['eventId'],'type':'historical_participation_candidate','status':ev['status']})
    save(preview/'people-index.json',{'schemaVersion':'3.0.0','publicationAllowed':False,'records':front_index})
    save(preview/'editorial-preview-index.json',{'schemaVersion':'3.0.0','publicationAllowed':False,'records':preview_rows})
    save(preview/'atlas-reverse-index.json',{k:list({js(x):x for x in v}.values()) for k,v in reverse.items()})
    # Compact historical chronology with group membership, raw event types,
    # and precision; no inferred exact dates or merged events.
    save(preview/'event-index.json',{'publicationAllowed':False,'records':[{'id':e['id'],'groupId':e['group_id'],'subjectId':e['subject_id'],'subjectName':entity_names.get(e['subject_id']),'type':e['event_type'],'date':e['date_start'],'datePrecision':e['date_precision'],'status':e['status']} for e in event_cache.values() if e['status']!='blocked']})
    # One final invariant check, not repeated validation of unchanged sources.
    con.commit()
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    assert not con.execute('PRAGMA foreign_key_check').fetchall()
    assert con.execute('SELECT count(*) FROM events').fetchone()[0]==report0['sourceEventsPreserved']
    assert con.execute('SELECT count(*) FROM participants').fetchone()[0]==report0['sourceParticipationsPreserved']
    assert con.execute('SELECT count(*) FROM entities WHERE publication_allowed<>0 OR seo_indexable<>0').fetchone()[0]==0
    assert con.execute('SELECT count(*) FROM profile_overlay_v3 WHERE publication_allowed<>0').fetchone()[0]==0
    counts={}
    for table in ('person_resolution_v3','profile_overlay_v3','person_event_links_v3','atlas_links_v3'):
        cur=con.execute('SELECT * FROM '+table);cols=[x[0] for x in cur.description];n=0
        with (out/(table+'.jsonl')).open('w',encoding='utf-8') as j,(out/(table+'.csv')).open('w',encoding='utf-8',newline='') as c:
            w=csv.writer(c);w.writerow(cols)
            for r in cur:j.write(js(dict(r))+'\n');w.writerow([r[k] for k in cols]);n+=1
        counts[table]=n
    save(out/'wikidata_person_claims_v3.json',{q:e for q,e in raw.items() if human(e)})
    report={'schemaVersion':'3.0.0','generatedAt':now(),'sourceArtifact':16172227743,'atlasCommit':'150de5c7efefb8f9857e9569051146b913119c92','sourceEventsPreserved':report0['sourceEventsPreserved'],'sourceParticipationsPreserved':report0['sourceParticipationsPreserved'],'namesSelectedForLookup':len(selected),'namesWithAlternativeArticleCandidates':sum(bool(v) for v in wiki.values()),'newTargetQids':len(new_targets),'resolutionStatuses':dict(resolution_counts),'profileStatuses':dict(profile_counts),'previewProfiles':len(preview_rows),'allProfileFiles':len(front_index),'profilesWithBiography':sum(r['hasBiography'] for r in front_index),'distinctArchivedPhotos':sum(p.is_file() for p in (out/'media').glob('*')),'atlasLinksByType':dict(con.execute('SELECT relation_type,count(*) FROM atlas_links_v3 GROUP BY relation_type')),'atlasReverseTargets':len(reverse),'counts':counts,'networkRequests':fetch.calls,'cacheHits':fetch.reused,'providerStops':fetch.blocked,'errors':errors+fetch.failures,'quality':{'integrity':'ok','foreignKeys':'ok','publicationAllowed':0,'automaticSemanticMerge':False,'status':'preview_ready_for_editorial_review'}}
    save(out/'report.json',report);con.close();print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
