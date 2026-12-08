#!/usr/bin/env python3
"""Build a read-only staged browser adapter. No source mutation, no publishing."""
import argparse, csv, hashlib, json, sqlite3, shutil, re
from collections import defaultdict, Counter
from pathlib import Path
from urllib.parse import urlparse
def load(p):return json.loads(p.read_text(encoding='utf-8'))
def save(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
def js(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def slug(i):return re.sub(r'[^A-Za-z0-9_-]','_',i)+'-'+hashlib.sha256(i.encode()).hexdigest()[:10]+'.json'
def rows(c,q,args=()):return [dict(r) for r in c.execute(q,args)]
def url(s):
    return s if isinstance(s,str) and urlparse(s).scheme=='https' and urlparse(s).netloc else None
def point(p):
    if not isinstance(p,dict):return None
    lat=p.get('lat',p.get('latitude'));lon=p.get('lon',p.get('lng',p.get('longitude')))
    if isinstance(lat,(int,float)) and isinstance(lon,(int,float)) and -90<=lat<=90 and -180<=lon<=180:return {'lat':lat,'lng':lon}
    return None
def target_point(link):
    t=link.get('target')
    if not isinstance(t,dict):return None
    # Verified existing geographic points only, not inferred personal locations.
    p=point(t.get('point'))
    if p and (t.get('qualityGate')=='G2' or link.get('status')=='exact_qid_P635_candidate'):
        return {**p,'name':t.get('name') or t.get('id'),'id':t['id'],'kind':t.get('kind') or 'place'}
    return None
def main():
    a=argparse.ArgumentParser()
    for x in ('archive','out','registry'):a.add_argument('--'+x,type=Path,required=True)
    x=a.parse_args();src=x.archive;out=x.out;reg=x.registry
    report=load(src/'report.json')
    assert report['quality']['integrity']=='ok' and report['quality']['publicationAllowed']==0
    c=sqlite3.connect('file:'+str((src/'alpinismo-reconciled.sqlite').resolve())+'?mode=ro',uri=True);c.row_factory=sqlite3.Row
    entity={r['id']:r for r in rows(c,'SELECT * FROM entities')}
    identifiers=defaultdict(list);aliases=defaultdict(set)
    for r in rows(c,'SELECT * FROM identifiers'):identifiers[r['entity_id']].append({'scheme':r['scheme'],'value':r['value']})
    for r in rows(c,'SELECT entity_id,name FROM aliases'):aliases[r['entity_id']].add(r['name'])
    source={r['id']:r for r in rows(c,'SELECT id,provider,url,licence,author,version FROM sources')}
    evidence={r['id']:r for r in rows(c,'SELECT id,source_id,native_id,kind,status FROM evidence')}
    def evsource(eid):
        e=evidence.get(eid,{})
        s=source.get(e.get('source_id'),{})
        return {'evidenceId':eid,'sourceId':e.get('source_id'),'nativeId':e.get('native_id'),'provider':s.get('provider'),'url':url(s.get('url')),'licence':s.get('licence'),'author':s.get('author'),'status':e.get('status')}
    # Exact source and prior proposal links remain separate; no rewrites.
    registry_people=[{'id':i,'name':e['name'],'identifiers':identifiers[i],'aliases':sorted(aliases[i]),'status':e['status']} for i,e in entity.items() if e['kind']=='person']
    all_events=rows(c,'SELECT * FROM events')
    registry={'schemaVersion':'1','sourceArtifact':16172844902,'publicationAllowed':False,'people':registry_people,'identities':rows(c,'SELECT * FROM reconciliation_all'),'mentions':rows(c,'SELECT * FROM historical_mentions_v2'),'participants':rows(c,'SELECT * FROM participants'),'linksV3':rows(c,'SELECT * FROM person_event_links_v3'),'snapshotLinks':rows(c,'SELECT * FROM snapshot_event_links'),'events':all_events,'eventEvidence':rows(c,'SELECT * FROM event_evidence'),'evidenceReferences':[evsource(i) for i in evidence]}
    save(reg/'person-reference-registry.json',registry)
    # No raw excerpts/portrait images in the built preview until rights and
    # portrait verification; source links and original names are retained.
    pindex=load(src/'preview/people-index.json')['records'];people={r['id']:r for r in pindex}
    pfiles={r['id']:load(src/'preview'/r['file']) for r in pindex}
    # Include any remaining person entity as a stable archive stub.
    for p in registry_people:
        if p['id'] not in people:
            people[p['id']]={'id':p['id'],'name':p['name'],'status':'historical_identity_review','eventCount':0,'hasBiography':False}
            pfiles[p['id']]={'id':p['id'],'name':p['name'],'quality':{'gate':'G0'},'relations':[],'timeline':[],'textSources':[]}
    events={r['id']:r for r in all_events if r['status']!='blocked'}
    groups={r['event_id']:r['group_id'] for r in rows(c,'SELECT * FROM event_group_members_v2')}
    evrefs=defaultdict(list)
    for r in rows(c,'SELECT * FROM event_evidence'):
        evrefs[r['event_id']].append(evsource(r['evidence_id']))
    byevent=defaultdict(dict);byhuman=defaultdict(set);mentions=defaultdict(list);resolved=defaultdict(list)
    for r in rows(c,'SELECT * FROM reconciliation_all'):
        if r['source_kind']=='legacy':resolved[r['source_id']].append({'personId':r['target_person_id'],'status':r['status']})
    for q in ['SELECT person_id,event_id,evidence_id,role,status FROM person_event_links_v3','SELECT person_id,event_id,evidence_id,role,status FROM snapshot_event_links']:
        for r in rows(c,q):
            if r['event_id'] not in events or r['status']=='blocked' or r['person_id'] not in people:continue
            k=(r['person_id'],r['role'],r['evidence_id']);p=r['person_id']
            byevent[r['event_id']][k]={'personId':p,'name':people[p]['name'],'role':r['role'],'status':r['status'],'evidence':evsource(r['evidence_id'])}
            byhuman[p].add(r['event_id'])
    for r in rows(c,'SELECT * FROM historical_mentions_v2'):
        if r['event_id'] not in events:continue
        mentions[r['event_id']].append({'id':r['id'],'name':r['original_text'],'personId':r['person_id'] if r['person_id'] in people else None,'status':r['status'],'evidence':evsource(r['evidence_id'])})
    # Atlas candidates are not public verified relations.
    atlas=defaultdict(list)
    for table in ('atlas_links_v3','snapshot_atlas_links'):
        for r in rows(c,'SELECT * FROM '+table):
            p=json.loads(r['payload_json']);t=p.get('target') if isinstance(p.get('target'),dict) else p
            if not isinstance(t,dict):t={}
            rec={'atlasId':r['atlas_id'],'type':r['relation_type'],'status':r['status'],'sourceUrl':url(r['source_url']),'target':{k:t.get(k) for k in ('id','name','kind','slug','qualityGate','point')}}
            atlas[r['entity_id']].append(rec)
    def links(i):return list({js(r):r for r in atlas[i]}.values())
    def points(i):return list({p['id']:p for l in links(i) if (p:=target_point(l))}.values())
    def evcompact(e):
        sub=entity[e['subject_id']]
        person_refs=list({(r['personId'],r['role']):{'personId':r['personId'],'name':r['name'],'role':r['role']} for r in byevent[e['id']].values()}.values())
        unresolved_refs=[{'name':r['name'],'mentionId':r['id'],'personId':None,'role':'unresolved_mention'} for r in mentions[e['id']] if not r['personId']]
        return {'id':e['id'],'groupId':groups.get(e['id']),'subjectId':sub['id'],'name':sub['name'],'subjectKind':sub['kind'],'type':e['event_type'],'date':e['date_start'],'dateEnd':e['date_end'],'precision':e['date_precision'],'status':e['status'],'personCount':len({r['personId'] for r in byevent[e['id']].values()}),'personReferences':person_refs+unresolved_refs,'points':points(sub['id'])}
    compact={i:evcompact(e) for i,e in events.items()}
    for i,e in compact.items():
        save(out/'events'/slug(i),{**e,'participants':list(byevent[i].values()),'mentions':mentions[i],'sources':evrefs[i],'atlasRelations':links(e['subjectId'])})
    routeevents=defaultdict(list)
    for i,e in compact.items():
        if e['subjectKind']=='route':routeevents[e['subjectId']].append(e)
    # Route technical facts are declared source data; never infer anchors/access.
    fields={'activities','global_rating','rock_free_rating','rock_required_rating','aid_rating','ice_rating','mixed_rating','engagement_rating','equipment_rating','elevation_min','elevation_max','height_diff_up','height_diff_down','height_diff_difficulties','difficulties_height','route_length','orientations','rock_types','durations','configuration','route_types','coordinates'}
    rf=defaultdict(lambda:defaultdict(list))
    for r in rows(c,"SELECT f.entity_id,f.field,f.value_json,f.unit,f.source_id,f.evidence_id FROM facts f JOIN entities e ON e.id=f.entity_id WHERE e.kind='route'"):
        if r['field'] not in fields:continue
        s=source.get(r['source_id'],{})
        v=json.loads(r['value_json']);rf[r['entity_id']][r['field']].append({'value':v,'unit':r['unit'],'sourceId':r['source_id'],'sourceUrl':url(s.get('url')),'licence':s.get('licence'),'evidenceId':r['evidence_id']})
    related=defaultdict(list)
    for r in rows(c,"SELECT r.from_id,r.to_id,r.type,r.status,r.source_id FROM relations r JOIN entities e ON e.id=r.from_id WHERE e.kind='route'"):
        t=entity[r['to_id']];related[r['from_id']].append({'id':t['id'],'name':t['name'],'kind':t['kind'],'type':r['type'],'status':r['status'],'sourceUrl':url(source.get(r['source_id'],{}).get('url'))})
    route_index=[]
    for i,e in entity.items():
        if e['kind']!='route':continue
        meta={k:v for k,v in rf[i].items() if k!='coordinates'}
        pp=points(i)
        # C2C coordinate field is a reference point, never a track or start.
        for r in rf[i].get('coordinates',[]):
            p=point(r['value'])
            if p:pp.append({**p,'id':i,'name':e['name'],'kind':'route_reference'})
        pp=list({p['id']:p for p in pp}.values())
        hist=sorted(routeevents[i],key=lambda r:(r['date'] or '9999',r['id']))
        index={'id':i,'name':e['name'],'file':'routes/'+slug(i),'eventCount':len(hist),'points':pp,'aliases':sorted(aliases[i])[:20],'sourceIds':identifiers[i]}
        route_index.append(index)
        save(out/index['file'],{**index,'events':hist,'facts':meta,'atlasRelations':links(i),'related':related[i]})
    person_index=[]
    for i,r in people.items():
        p=pfiles[i];hist=sorted([compact[e] for e in byhuman[i]],key=lambda e:(e['date'] or '9999',e['id']))
        pp=points(i)
        for e in hist:pp.extend(e['points'])
        pp=list({p['id']:p for p in pp}.values())
        # All original name/ID references are searchable, even if a candidate
        # identity has been proposed; no public avatar before portrait review.
        names=sorted(aliases[i]|set(p.get('pseudonyms') or []))
        refs=[{'sourceUrl':url(s.get('sourceUrl')),'licence':s.get('licence'),'author':s.get('author'),'language':s.get('originalLanguage')} for s in p.get('textSources',[]) if url(s.get('sourceUrl')) and s.get('licence')]
        bio=p.get('biography') if refs else None
        # Source excerpt only in local staged preview, explicit credit beside it.
        q=p.get('qid') or r.get('qid')
        ix={'id':i,'name':r['name'],'qid':q,'file':'people/'+slug(i),'status':r['status'],'eventCount':len(hist),'hasBiography':bool(refs),'aliases':names,'points':pp,'birthDate':p.get('birthDate'),'deathDate':p.get('deathDate')}
        person_index.append(ix)
        save(out/ix['file'],{**ix,'description':p.get('description') if p.get('descriptionSourceUrl') else None,'descriptionSourceUrl':url(p.get('descriptionSourceUrl')),'biography':bio,'biographySources':refs,'events':hist,'atlasRelations':links(i),'identityCandidates':resolved[i],'sourceIds':identifiers[i],'photoReferenceCount':len(p.get('archivedPhotos',[]))})
    event_index=[{**e,'file':'events/'+slug(e['id'])} for e in compact.values()]
    save(out/'index.json',{'schemaVersion':'4-preview','publicationAllowed':False,'people':sorted(person_index,key=lambda x:x['name'].casefold()),'events':event_index,'routes':sorted(route_index,key=lambda x:x['name'].casefold())})
    # Complete registry is outside the browser payload and bundled with backup.
    assert len(registry_people)==len(people)
    assert len(all_events)==2853
    assert all(r['personId'] in people for ee in byevent.values() for r in ee.values())
    assert all(r['personId'] is None or r['personId'] in people for e in compact.values() for r in e['personReferences'])
    assert all((out/r['file']).exists() for r in person_index+event_index+route_index)
    result={'people':len(person_index),'priority':sum(r['status']=='priority_editorial_preview' for r in person_index),'events':len(event_index),'routes':len(route_index),'registryPeople':len(registry_people),'registryEvents':len(all_events),'registryMentions':len(registry['mentions']),'registryOriginalParticipants':len(registry['participants']),'registrySourceLinks':len(registry['linksV3'])+len(registry['snapshotLinks']),'registryEvidence':len(registry['evidenceReferences']),'publicationAllowed':0}
    save(reg/'report.json',result);print(json.dumps(result,indent=2),flush=True)
if __name__=='__main__':main()
