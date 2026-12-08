#!/usr/bin/env python3
"""Archive-only consolidation: lossless source evidence + typed relational graph.
No writes to public/data, no G2 promotion, no account linkage."""
import argparse, csv, gzip, hashlib, io, json, re, shutil, sqlite3, time, unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from macro_import import aid, norm, save, read, UA
from enrich_archive_metadata import IncrementalFetcher, route_meta, history_rows, person_matcher
from collect_specialist_sources import C2C
ROOT=Path(__file__).resolve().parents[2]
LEGACY_SHA='9dcd71f14cfbd19bb3caf61cc1db34a4bdbe4b697c652f78bbeabd1541143a88'
QID=re.compile(r'^Q[1-9]\d*$')
YEAR=re.compile(r'(?<!\d)(1[5-9]\d{2}|20[0-2]\d)(?!\d)')
def now():return datetime.now(timezone.utc).isoformat()
def js(x):return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def hid(*v):return hashlib.sha256(js(v).encode()).hexdigest()[:24]
def key(s):return unicodedata.normalize('NFKC',str(s)).casefold().strip()
def oldid(prefix,*v):return prefix+'_'+hashlib.sha256('|'.join(v).encode()).hexdigest()[:16]
def qid(q):return isinstance(q,str) and bool(QID.fullmatch(q))
def opt(root,name,default=None):
    f=root/name
    return read(f) if f.exists() else ([] if default is None else default)
def required(root,name):
    f=root/name
    if not f.exists():raise FileNotFoundError(f)
    return read(f)
def legacy_load():
    raw=gzip.decompress((Path(__file__).with_name('legacy-lot04.json.gz')).read_bytes())
    if hashlib.sha256(raw).hexdigest()!=LEGACY_SHA:raise ValueError('legacy payload hash mismatch')
    p=json.loads(raw)
    def t(n):return list(csv.DictReader(io.StringIO(p['raw/'+n+'.tsv']),delimiter='\t'))
    assert len(t('events_seed'))==250
    return p,t
SCHEMA="""
PRAGMA foreign_keys=ON;
CREATE TABLE entities (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
 source_ids_json TEXT NOT NULL DEFAULT '{}', atlas_id TEXT,
 status TEXT NOT NULL DEFAULT 'candidate', quality_gate TEXT NOT NULL DEFAULT 'G0',
 seo_indexable INTEGER NOT NULL DEFAULT 0 CHECK(seo_indexable=0),
 publication_allowed INTEGER NOT NULL DEFAULT 0 CHECK(publication_allowed=0)
);
CREATE TABLE sources (
 id TEXT PRIMARY KEY, provider TEXT NOT NULL, url TEXT, licence TEXT,
 author TEXT, retrieved_at TEXT, version TEXT, payload_json TEXT NOT NULL
);
CREATE TABLE identifiers (
 scheme TEXT NOT NULL, value TEXT NOT NULL, entity_id TEXT NOT NULL REFERENCES entities(id),
 PRIMARY KEY(scheme,value)
);
CREATE TABLE aliases (
 entity_id TEXT NOT NULL REFERENCES entities(id), name TEXT NOT NULL,
 source_id TEXT NOT NULL REFERENCES sources(id), language TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(entity_id,name,source_id,language)
);
CREATE TABLE evidence (
 id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES sources(id),
 native_id TEXT NOT NULL, subject_id TEXT REFERENCES entities(id),
 kind TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL,
 UNIQUE(source_id,native_id,kind)
);
CREATE TABLE facts (
 id TEXT PRIMARY KEY, entity_id TEXT NOT NULL REFERENCES entities(id),
 field TEXT NOT NULL, value_json TEXT NOT NULL, unit TEXT,
 source_id TEXT NOT NULL REFERENCES sources(id), evidence_id TEXT REFERENCES evidence(id),
 statement_id TEXT, method TEXT NOT NULL, confidence TEXT NOT NULL,
 retrieved_at TEXT, source_updated_at TEXT, valid_from TEXT, valid_until TEXT,
 raw_json TEXT NOT NULL
);
CREATE TABLE media (
 id TEXT PRIMARY KEY, entity_id TEXT NOT NULL REFERENCES entities(id),
 source_id TEXT NOT NULL REFERENCES sources(id), kind TEXT NOT NULL,
 url TEXT, archive_path TEXT, sha256 TEXT, licence TEXT, author TEXT,
 portrait_review_required INTEGER NOT NULL DEFAULT 1,
 status TEXT NOT NULL, payload_json TEXT NOT NULL
);
CREATE TABLE events (
 id TEXT PRIMARY KEY, subject_id TEXT NOT NULL REFERENCES entities(id),
 event_type TEXT NOT NULL, date_start TEXT, date_end TEXT,
 date_precision TEXT NOT NULL, status TEXT NOT NULL, candidate_cluster_key TEXT,
 publication_allowed INTEGER NOT NULL DEFAULT 0 CHECK(publication_allowed=0)
);
CREATE TABLE event_evidence (
 event_id TEXT NOT NULL REFERENCES events(id), evidence_id TEXT NOT NULL REFERENCES evidence(id),
 PRIMARY KEY(event_id,evidence_id)
);
CREATE TABLE participants (
 event_id TEXT NOT NULL REFERENCES events(id), person_id TEXT NOT NULL REFERENCES entities(id),
 evidence_id TEXT NOT NULL REFERENCES evidence(id), role TEXT NOT NULL, status TEXT NOT NULL,
 PRIMARY KEY(event_id,person_id,evidence_id,role)
);
CREATE TABLE relations (
 id TEXT PRIMARY KEY, from_id TEXT NOT NULL REFERENCES entities(id),
 to_id TEXT NOT NULL REFERENCES entities(id), type TEXT NOT NULL,
 source_id TEXT NOT NULL REFERENCES sources(id), evidence_id TEXT REFERENCES evidence(id),
 status TEXT NOT NULL, payload_json TEXT NOT NULL
);
CREATE TABLE crosswalk (
 id TEXT PRIMARY KEY, entity_id TEXT NOT NULL REFERENCES entities(id),
 target_scheme TEXT NOT NULL, target_id TEXT NOT NULL, status TEXT NOT NULL,
 source_id TEXT NOT NULL REFERENCES sources(id), payload_json TEXT NOT NULL
);
CREATE TABLE review_queue (
 id TEXT PRIMARY KEY, entity_id TEXT REFERENCES entities(id),
 event_id TEXT REFERENCES events(id), evidence_id TEXT REFERENCES evidence(id),
 reason TEXT NOT NULL, payload_json TEXT NOT NULL
);
CREATE TABLE inputs (
 name TEXT PRIMARY KEY, run_id TEXT, artifact_id TEXT, report_json TEXT NOT NULL
);
CREATE INDEX facts_entity_field ON facts(entity_id,field);
CREATE INDEX events_subject_date ON events(subject_id,date_start);
CREATE INDEX participants_person ON participants(person_id,event_id);
CREATE INDEX relations_from ON relations(from_id,type);
CREATE INDEX relations_to ON relations(to_id,type);
CREATE INDEX evidence_subject ON evidence(subject_id,kind);
CREATE INDEX crosswalk_entity ON crosswalk(entity_id,status);
CREATE INDEX crosswalk_target ON crosswalk(target_scheme,target_id);
CREATE INDEX events_cluster ON events(candidate_cluster_key);
CREATE INDEX media_entity ON media(entity_id);
CREATE VIEW person_timeline AS
 SELECT DISTINCT p.person_id,e.id event_id,e.subject_id,s.name subject_name,s.kind subject_kind,e.event_type,e.date_start,e.date_end,e.date_precision,e.status,p.role,p.status participation_status
 FROM participants p JOIN events e ON p.event_id=e.id JOIN entities s ON s.id=e.subject_id;
CREATE VIEW subject_timeline AS
 SELECT e.*,s.kind subject_kind,s.name subject_name,
 (SELECT count(*) FROM event_evidence ee WHERE ee.event_id=e.id) evidence_count,
 (SELECT count(DISTINCT p.person_id) FROM participants p WHERE p.event_id=e.id AND p.role!='name_mention_candidate') participant_candidate_count
 FROM events e JOIN entities s ON s.id=e.subject_id;
CREATE VIEW co_participation_candidates AS
 SELECT a.person_id person_a_id,b.person_id person_b_id,count(DISTINCT a.event_id) shared_candidate_events
 FROM participants a JOIN participants b ON a.event_id=b.event_id AND a.person_id<b.person_id
 JOIN events e ON e.id=a.event_id
 WHERE a.role='participant_candidate' AND b.role='participant_candidate' AND e.status!='blocked'
 GROUP BY a.person_id,b.person_id;
CREATE VIEW facts_alternatives AS
 SELECT entity_id,field,count(DISTINCT value_json) alternative_count FROM facts
 GROUP BY entity_id,field HAVING count(DISTINCT value_json)>1;
CREATE VIEW candidate_event_clusters AS
 SELECT candidate_cluster_key,subject_id,event_type,date_start,date_precision,count(*) evidence_events
 FROM events WHERE candidate_cluster_key IS NOT NULL GROUP BY candidate_cluster_key,subject_id,event_type,date_start,date_precision;
"""
class Graph:
    def __init__(self,out):
        self.out=out;out.mkdir(parents=True,exist_ok=True)
        self.db=sqlite3.connect(out/'alpinismo-v1.sqlite')
        self.db.execute('PRAGMA foreign_keys=ON');self.db.executescript(SCHEMA)
        self.names={};self.kinds={};self.evmap={};self.wp_aliases={}
    def add(self,table,cols,values):
        self.db.execute('INSERT OR IGNORE INTO '+table+' ('+','.join(cols)+') VALUES ('+','.join('?' for _ in cols)+')',values)
    def entity(self,i,kind,name=None,ids=None,atlas=None,status='candidate',gate='G0'):
        if not i:return None
        name=str(name or i)
        if i not in self.kinds:
            self.add('entities',('id','kind','name','source_ids_json','atlas_id','status','quality_gate'),(i,kind,name,js(ids or {}),atlas,status,gate))
            self.kinds[i]=kind;self.names[i]=name
        elif self.kinds[i]=='external' and kind!='external':
            self.db.execute('UPDATE entities SET kind=?,name=?,source_ids_json=?,atlas_id=?,status=?,quality_gate=? WHERE id=?',(kind,name,js(ids or {}),atlas,status,gate,i))
            self.kinds[i]=kind;self.names[i]=name
        elif self.names[i]==i and name!=i:
            self.db.execute('UPDATE entities SET name=? WHERE id=?',(name,i));self.names[i]=name
        for scheme,value in (ids or {}).items():
            if value is None:continue
            v=str(value);existing=self.db.execute('SELECT entity_id FROM identifiers WHERE scheme=? AND value=?',(scheme,v)).fetchone()
            if existing and existing[0]!=i:
                self.review('identifier_collision',i,payload={'scheme':scheme,'value':v,'other':existing[0]})
            else:self.add('identifiers',('scheme','value','entity_id'),(scheme,v,i))
        return i
    def source(self,provider,url=None,licence=None,author=None,retrieved=None,version=None,payload=None):
        i='source:'+hid(provider,url,licence,author,version)
        self.add('sources',('id','provider','url','licence','author','retrieved_at','version','payload_json'),(i,provider,url,licence,author,retrieved,str(version) if version is not None else None,js(payload or {})))
        return i
    def evidence(self,provider,row,subject=None,kind='source_record',native=None,status='candidate'):
        source=self.source(provider,row.get('sourceUrl') or row.get('source_url'),row.get('licence') or row.get('license_note'),row.get('author'),row.get('retrievedAt') or row.get('checkedAt'),row.get('documentVersion') or row.get('sourceUpdatedAt'),{'rightsReviewRequired':True})
        native=str(native or row.get('evidenceId') or row.get('id') or hid(row))
        i='evidence:'+hid(provider,source,native,kind)
        self.add('evidence',('id','source_id','native_id','subject_id','kind','payload_json','status'),(i,source,native,subject,kind,js(row),status))
        self.evmap[(provider,native)]=i
        return i,source
    def fact(self,e,field,v,s,ev=None,unit=None,statement=None,method='reported',confidence='candidate',raw=None):
        if v is None or v=='' or v==[]:return
        raw=raw or {};i='fact:'+hid(e,field,v,s,statement,ev)
        self.add('facts',('id','entity_id','field','value_json','unit','source_id','evidence_id','statement_id','method','confidence','retrieved_at','source_updated_at','valid_from','valid_until','raw_json'),(i,e,field,js(v),unit,s,ev,statement,method,confidence,raw.get('retrievedAt'),raw.get('sourceUpdatedAt'),raw.get('validFrom'),raw.get('validUntil'),js(raw)))
    def alias(self,e,n,s,lang=''):
        if n:self.add('aliases',('entity_id','name','source_id','language'),(e,str(n),s,lang or ''))
    def xwalk(self,e,scheme,target,status,s,row):
        if not target:return
        i='crosswalk:'+hid(e,scheme,target,status,s)
        self.add('crosswalk',('id','entity_id','target_scheme','target_id','status','source_id','payload_json'),(i,e,scheme,str(target),status,s,js(row)))
    def rel(self,a,b,typ,s,ev=None,status='candidate',payload=None):
        if not a or not b or a==b:return
        i='rel:'+hid(a,b,typ,s,ev,status)
        self.add('relations',('id','from_id','to_id','type','source_id','evidence_id','status','payload_json'),(i,a,b,typ,s,ev,status,js(payload or {})))
    def review(self,reason,entity=None,event=None,evidence=None,payload=None):
        i='review:'+hid(reason,entity,event,evidence,payload)
        self.add('review_queue',('id','entity_id','event_id','evidence_id','reason','payload_json'),(i,entity,event,evidence,reason,js(payload or {})))
    def event(self,subject,typ,ev,date=None,end=None,precision='unknown',status='candidate',legacy=None):
        # Source-specific event candidate IDs are never overwritten by another
        # source. The cluster key is only a suggested group, not a merged event.
        i=legacy or 'event:'+hid(subject,typ,ev,date,end,precision)
        cluster=hid(subject,typ,date,end,precision) if date and status!='blocked' else None
        self.add('events',('id','subject_id','event_type','date_start','date_end','date_precision','status','candidate_cluster_key'),(i,subject,typ,date,end,precision,status,cluster))
        self.add('event_evidence',('event_id','evidence_id'),(i,ev))
        return i
    def part(self,event,person,evidence,role='participant_candidate',status='requires_review'):
        self.add('participants',('event_id','person_id','evidence_id','role','status'),(event,person,evidence,role,status))
    def ext(self,q,kind='external',name=None):
        if not qid(q):return None
        # One Wikidata identifier belongs to one entity; later typed records
        # upgrade the placeholder without renaming its stable ID.
        x=self.db.execute("SELECT entity_id FROM identifiers WHERE scheme='wikidata' AND value=?",(q,)).fetchone()
        if x:return x[0]
        if kind=='person':i='person:'+q
        elif kind=='peak':i='peak:'+q
        else:i='wd:'+q
        return self.entity(i,kind,name,{'wikidata':q},gate='G1' if kind in ('person','peak') else 'G0')
    def route(self,rid,name=None):
        return self.entity('route:c2c:'+str(rid),'route',name,{'camptocamp_route':rid},gate='G1')
    def legacy_entity(self,kind,name):
        return self.entity(oldid(kind,key(name)),kind,name,{'legacy_'+kind:oldid(kind,key(name))})
    def photo(self,e,row,provider,previous=None):
        url=row.get('url') or row.get('file_locator') or row.get('sourceUrl') or row.get('source_url')
        s=self.source(provider,row.get('sourceUrl') or row.get('source_url') or url,row.get('licence'),row.get('author'),row.get('retrievedAt'),payload={'portraitReviewRequired':True})
        # Same exact source file on same entity is one media record. Prefer binary.
        i='media:'+hid(e,row.get('sourceUrl') or row.get('source_url') or url)
        path=None;sha=None
        if previous and row.get('archiveFile'):
            rel=Path(row['archiveFile'])
            if not rel.is_absolute() and '..' not in rel.parts and (previous/rel).is_file():
                blob=(previous/rel).read_bytes();h=hashlib.sha256(blob).hexdigest()
                if not row.get('sha256') or h==row.get('sha256'):
                    dest=self.out/'media'/(h+rel.suffix.lower());dest.parent.mkdir(exist_ok=True)
                    if not dest.exists():dest.write_bytes(blob)
                    path=str(dest.relative_to(self.out));sha=h
                else:self.review('media_hash_mismatch',e,payload={'source':url})
        status='binary_archived_review' if path else 'reference_only_review'
        self.add('media',('id','entity_id','source_id','kind','url','archive_path','sha256','licence','author','portrait_review_required','status','payload_json'),(i,e,s,row.get('kind') or 'image',url,path,sha,row.get('licence'),row.get('author'),1,status,js(row)))
        if path:self.db.execute('UPDATE media SET archive_path=?,sha256=?,status=? WHERE id=?',(path,sha,status,i))
        return i
def legacy_import(g):
    p,t=legacy_load()
    src={r['id']:r for r in t('sources')}
    srcid={k:g.source('legacy:'+r['publisher'],r['url'],r['license_note'],payload=r) for k,r in src.items()}
    events={};people={};peaks={};routes={}
    for r in t('events_seed'):
        pk=g.legacy_entity('peak',r['peak']);peaks[r['peak']]=pk;route=None
        if r['route']:
            route=oldid('route',pk,key(r['route']))
            g.entity(route,'route',r['route'],{'legacy_route':route})
            g.rel(route,pk,'associated_peak_candidate',srcid[r['source']],payload={'legacy_route':route})
            routes[(r['peak'],r['route'])]=route
        eid=oldid('event',pk,route or '',r['type'],r['start'])
        status='blocked' if r['peak']=='Cima Tre Scarperi' else 'needs_review' if r['note'] else 'candidate'
        record={**r,'sourceUrl':src[r['source']]['url'],'licence':src[r['source']]['license_note'],'legacyEventId':eid}
        ev,s=g.evidence('legacy:'+src[r['source']]['publisher'],record,route or pk,'legacy_event',eid,status)
        precision={4:'year',7:'month',10:'day'}.get(len(r['start']),'unknown')
        event=g.event(route or pk,r['type'],ev,r['start'],r['end'] or None,precision,status,eid)
        events[(r['peak'],r['route'],r['start'])]=event
        for n in r['participants'].split(';'):
            n=n.strip()
            if not n:continue
            person=g.legacy_entity('person',n);people[n]=person
            g.part(event,person,ev,status='blocked' if status=='blocked' else 'legacy_attribution_review')
        if r['note'] or status=='blocked':g.review('legacy_event_review',route or pk,event,ev,{'note':r['note'],'status':status})
    for r in t('event_evidence'):
        event=events.get((r['peak'],r['route'],r['event_date']))
        if not event:continue
        s=src.get(r['source_id'],{})
        ev,_=g.evidence('legacy:'+s.get('publisher','unknown'),{**r,'sourceUrl':s.get('url'),'licence':s.get('license_note')},routes.get((r['peak'],r['route'])) or peaks.get(r['peak']),'legacy_additional_evidence',hid(r))
        g.add('event_evidence',('event_id','evidence_id'),(event,ev))
    for r in t('person_facts'):
        e=g.legacy_entity('person',r['name']);s=srcid[r['source']]
        for field in ('birth_date','death_date','birth_place','country_current'):
            g.fact(e,field,r[field],s,confidence='legacy_candidate',raw=r)
        if qid(r['qid']):g.xwalk(e,'wikidata',r['qid'],'legacy_identity_candidate',s,r)
    for r in json.loads(p['normalized/person_profiles.json']):
        e=g.entity(r['person_id'],'person',r['name'],{'legacy_person':r['person_id']})
        s=g.source('legacy_profile',r.get('biography_source') or None,'source rights to review')
        ev,s=g.evidence('legacy_profile',{**r,'sourceUrl':r.get('biography_source')},e,'legacy_profile',r['person_id'])
        for field in ('birth_date','death_date','birth_place','country_current','biography'):
            g.fact(e,field,r.get(field),s,ev,confidence='legacy_candidate',raw={'biography_status':r.get('biography_status')})
    for r in json.loads(p['normalized/person_media.json']):
        e=g.entity(r['person_id'],'person',r.get('name'));g.photo(e,r,'legacy_media')
    for r in json.loads(p['normalized/person_catalog_crosswalk.json']):
        e=g.entity(r['person_id'],'person',r.get('name'));s=g.source('legacy_crosswalk',r.get('source_url'))
        g.xwalk(e,'atlas',r.get('cimabecco_person_id'),r.get('status','candidate'),s,r)
    for r in json.loads(p['normalized/catalog_crosswalk.json']):
        if r['archive_id'] not in g.kinds:continue
        s=g.source('legacy_crosswalk',None,payload={'evidence':r.get('evidence')})
        g.xwalk(r['archive_id'],'atlas',r.get('cimabecco_id'),r.get('status','candidate'),s,r)
    for r in json.loads(p['normalized/wikidata_facts.json']):
        e=r['archive_id']
        if e not in g.kinds:continue
        s=g.source('legacy_wikidata',r.get('source_url'),'CC0')
        g.fact(e,r['property'],r.get('value'),s,confidence='legacy_candidate',raw=r)
    for r in t('reconciliation_candidates'):
        e=oldid(r['entity_type'],key(r['name']))
        g.review('legacy_reconciliation_candidate',e if e in g.kinds else None,payload=r)
    for r in json.loads(p['normalized/person_fact_review.json']):
        g.review(r.get('status','legacy_fact_review'),r['person_id'] if r['person_id'] in g.kinds else None,payload=r)
    assert len(events)==250
    return len(events)
def route_acquisition(args):
    md=required(args.inputs/'metadata-routes','route_metadata.json')
    inv=required(args.inputs/'metadata-routes','route_inventory.json')
    assert len(md)==1800 and len(inv)>=3169
    metadata={r['routeId']:r for r in md};inventory={r['routeId']:r for r in inv}
    events=required(args.inputs/'metadata-routes','route_event_candidates.json')
    fetch=IncrementalFetcher(args.out/'incremental',[args.inputs/'metadata-routes',args.inputs/'c2c'])
    matcher=person_matcher(args.inputs/'macro',args.inputs/'wiki')
    errors=[];n=0;consecutive=0
    pending=[r for r in inv if r['routeId'] not in metadata]
    # All previously discovered but not fetched routes; bounded and no repeat.
    for r in pending:
        rid=r['routeId']
        try:
            d=fetch(C2C+'/routes/'+str(rid),{})
            if d.get('document_id')!=rid:raise ValueError('route identity mismatch')
            m=route_meta(d,r);metadata[rid]=m;events.extend(history_rows(m,matcher));n+=1;consecutive=0
            time.sleep(.65)
            if n%100==0:
                save(args.out/'incremental'/'route_metadata_delta.json',[x for k,x in metadata.items() if k not in {z['routeId'] for z in md}])
                print('new route details',n,'/',len(pending),flush=True)
        except Exception as e:
            consecutive+=1;errors.append({'routeId':rid,'error':str(e)})
            if consecutive>=5:break
    unique_events={r['id']:r for r in events}
    report={'inventory':len(inv),'previousRouteDetails':len(md),'newRouteDetails':n,'routeDetails':len(metadata),'pendingDetails':len(inv)-len(metadata),'routesWithHistory':sum(any(l.get('route_history') for l in r['locales']) for r in metadata.values()),'historyCandidates':len(unique_events),'errors':errors+fetch.failures,'cacheHits':fetch.reused}
    save(args.out/'incremental'/'route_metadata_delta.json',[r for r in metadata.values() if r['routeId'] not in {x['routeId'] for x in md}])
    return inventory,metadata,unique_events,report
def wikidata_profiles(g,args):
    # Register typed QIDs first, before creating external relation placeholders.
    profiles=required(args.inputs/'metadata-atlas','person_profiles.json')
    peaks=required(args.inputs/'metadata-atlas','peak_metadata.json')
    for p in profiles:
        if not qid(p.get('qid')):continue
        q=p['qid'];i='person:'+q
        g.entity(i,'person',p.get('name'),{'wikidata':q},p.get('id') if p.get('id')==i else None,'identity_source_candidate','G1')
    for p in peaks:
        if qid(p.get('qid')):
            g.entity('peak:'+p['qid'],'peak',(p.get('names') or [p['qid']])[0],{'wikidata':p['qid']},status='identity_source_candidate',gate='G1')
    for p in profiles:
        q=p.get('qid')
        if not qid(q):continue
        e='person:'+q;s=g.source('wikidata','https://www.wikidata.org/wiki/'+q,'CC0')
        ev,s=g.evidence('wikidata_profile',{**p,'sourceUrl':'https://www.wikidata.org/wiki/'+q,'licence':'CC0'},e,'person_profile',q)
        g.alias(e,p.get('name'),s)
        for k,claims in p.get('archiveFacts',{}).items():
            for c in claims:g.fact(e,k,c.get('value'),s,ev,statement=c.get('statementId'),raw=c)
        # Text is a separately licensed source; no conflation with Wikidata CC0.
        for t in p.get('textSources',[]):
            ts=g.source('wikipedia',t.get('sourceUrl'),t.get('licence'),t.get('author'),t.get('retrievedAt'))
            g.fact(e,'biography',t.get('text'),ts,confidence='source_excerpt_review',raw=t)
        if p.get('biography') and not p.get('textSources'):g.review('biography_source_missing',e)
        for m in p.get('media',[]):g.photo(e,m,'wikimedia')
        g.fact(e,'profileKind','biographical_person',s,ev,method='derived')
    for p in peaks:
        if not qid(p.get('qid')):continue
        e='peak:'+p['qid'];s=g.source('wikidata',p.get('sourceUrl'),'CC0')
        ev,_=g.evidence('wikidata_peak',{**p,'licence':'CC0'},e,'peak_metadata',p['qid'])
        for n in p.get('names',[]):g.alias(e,n,s)
        for k,claims in p.get('facts',{}).items():
            for c in claims:
                value=c.get('value');unit=value.get('unit') if isinstance(value,dict) else None
                g.fact(e,k,value,s,ev,unit,c.get('statementId'),raw=c)
        for c in p.get('catalogCandidates',[]):g.xwalk(e,'atlas',c.get('catalogId') or c.get('cimabeccoId'),p.get('catalogStatus','candidate'),s,c)
        if p.get('catalogStatus')!='id_coordinate_candidate':g.review('peak_identity_review',e,evidence=ev,payload={'status':p.get('catalogStatus')})
    for r in required(args.inputs/'metadata-atlas','peak_external_relations.json'):
        a=g.ext(r['sourceQid'],'peak');b=g.ext(r['targetQid'])
        s=g.source('wikidata',r.get('sourceUrl'),'CC0');g.rel(a,b,r['type'],s,status='external_qid_candidate',payload=r)
    for r in required(args.inputs/'metadata-atlas','person_external_relations.json'):
        a=g.ext(r['personQid'],'person');b=g.ext(r['targetQid'])
        s=g.source('wikidata',r.get('sourceUrl'),'CC0');g.rel(a,b,r['type'],s,status='external_qid_candidate',payload=r)
    for r in required(args.inputs/'metadata-atlas','birthplace_crosswalk.json'):
        a=g.ext(r['personQid'],'person');b=g.ext(r['birthPlaceQid'])
        s=g.source('wikidata','https://www.wikidata.org/wiki/'+r['personQid'],'CC0')
        g.rel(a,b,'born_in',s,status='source_place_candidate',payload=r)
        if r.get('municipalityId'):g.xwalk(b,'atlas',r['municipalityId'],r.get('status','candidate'),s,r)
    # Canonical existing identities are recognized by exact QID. Legacy name
    # identities remain separate until crosswalk adjudication.
    for r in required(args.inputs/'macro','person_crosswalk.json'):
        a=r.get('archive_id')
        if a not in g.kinds:g.entity(a,'person',r.get('name'),{'legacy_person':a})
        b=g.ext(r.get('qid'),'person')
        s=g.source('wikidata',r.get('sourceUrl'),'CC0')
        if b:g.rel(a,b,'identity_candidate',s,status=r.get('status','candidate'),payload=r)
    for r in required(args.inputs/'macro','peak_crosswalk.json'):
        a=r.get('archive_id')
        if a not in g.kinds:g.entity(a,'peak',r.get('name'),{'legacy_peak':a})
        b=g.ext(r.get('qid'),'peak')
        s=g.source('wikidata',r.get('sourceUrl'),'CC0')
        if b:g.rel(a,b,'identity_candidate',s,status=r.get('status','candidate'),payload=r)
    for r in required(args.inputs/'macro','media_manifest.json'):
        e=g.ext(r.get('personQid'),'person')
        if e:g.photo(e,r,'wikimedia',args.inputs/'macro')
def date_raw(value):
    years=sorted(set(YEAR.findall(str(value or ''))))
    return (years[0],'year_candidate') if len(years)==1 else (None,'unknown_or_multiple')
def date_wd(dates):
    if len(dates)!=1:return None,'unknown_or_multiple'
    d=dates[0];t=d.get('time','');m=re.match(r'^\+(\d{4})-(\d{2})-(\d{2})T',t)
    if not m:return None,'unknown'
    p=d.get('precision')
    if p==9:return m[1],'year'
    if p==10 and m[2]!='00':return m[1]+'-'+m[2],'month'
    if p==11 and m[2]!='00' and m[3]!='00':return '-'.join(m.groups()),'day'
    return None,'other_precision'
def wiki_import(g,args):
    first=args.inputs/'first';wiki=args.inputs/'wiki'
    title_map=required(wiki,'wikipedia_peak_title_qids.json')
    from collect_specialist_sources import wiki_title
    evidence_events=defaultdict(list)
    for r in required(first,'wikipedia_first_ascent_evidence.json'):
        title=next((x for l in r.get('peakLinks',[]) if (x:=wiki_title(l))),None)
        q=title_map.get(title)
        e=g.ext(q,'peak',r.get('peakName')) if qid(q) else g.entity('peak:wp:'+hid(r.get('peakName'),r.get('coordinates'),r.get('countryText')),'peak',r.get('peakName'))
        ev,s=g.evidence('wikipedia',r,e,'summit_table')
        years=r.get('yearCandidates') or []
        date,precision=(str(years[0]),'year_candidate') if len(set(years))==1 else (None,'unknown_or_multiple')
        typ='first_recorded_summit_ascent_candidate' if not r.get('earlierAscentIndicated') else 'recorded_ascent_earlier_possible'
        event=g.event(e,typ,ev,date,precision=precision)
        evidence_events[r['evidenceId']].append((event,ev))
        for c in r.get('catalogCandidates',[]):g.xwalk(e,'atlas',c.get('catalogId'),r.get('catalogStatus','candidate'),s,c)
    for r in required(first,'wikidata_first_ascent_evidence.json'):
        e=g.ext(r.get('peakQid'),'peak',r.get('peakName'))
        if not e:continue
        ev,s=g.evidence('wikidata',r,e,'summit_statement')
        date,precision=date_wd(r.get('dates') or [])
        event=g.event(e,'first_ascent_unspecified',ev,date,precision=precision)
        for q in r.get('participantQids',[]):
            person=g.ext(q,'person')
            if person:g.part(event,person,ev,status='wikidata_participant_candidate')
    for r in required(wiki,'wikipedia_infobox_ascent_evidence.json'):
        e=g.ext(r.get('peakQid'),'peak',r.get('title'))
        if not e:continue
        ev,_=g.evidence('wikipedia',r,e,'summit_infobox')
        raw=' '.join(x.get('raw','') for x in r.get('firstAscentFields',[]))
        date,precision=date_raw(raw)
        event=g.event(e,'first_ascent_unspecified',ev,date,precision=precision)
        evidence_events[r['evidenceId']].append((event,ev))
    for r in required(wiki,'wikipedia_participant_edges.json'):
        person=g.ext(r.get('participantQid'),'person')
        if not person:continue
        for event,ev in evidence_events.get(r.get('evidenceId'),[]):
            # Linked human may be mentioned rather than actual first climber.
            g.part(event,person,ev,'name_mention_candidate',r.get('status','review'))
def routes_import(g,args,inventory,metadata,history):
    for rid,r in inventory.items():
        name=next((l.get('title') for l in r.get('titleCandidates',[]) if l.get('title')),None)
        e=g.route(rid,name);ev,s=g.evidence('camptocamp',{**r,'licence':'CC BY-SA 3.0 source terms to verify'},e,'route_inventory',rid)
        g.fact(e,'coordinates',r.get('coordinates'),s,ev,raw={'coordinateRole':'source_reference_point'})
    for rid,r in metadata.items():
        e=g.route(rid)
        ev,s=g.evidence('camptocamp',r,e,'route_metadata',rid)
        for k,x in r.get('fields',{}).items():g.fact(e,k,x.get('value'),s,ev,x.get('unit'),raw=x)
        for l in r.get('locales',[]):
            g.alias(e,l.get('title'),s,l.get('lang') or '')
            for k in ('title','title_prefix','description','summary','remarks','gear','slope','external_resources','route_history'):
                g.fact(e,k+':'+(l.get('lang') or 'und'),l.get(k),s,ev,raw={'localeVersion':l.get('version'),'sourceLicence':r.get('licence')})
        for w in r.get('associatedWaypoints',[]):
            wid=w.get('sourceWaypointId')
            if not wid:continue
            name=next((x.get('title') for x in w.get('titles',[]) if x.get('title')),None)
            target=g.entity('waypoint:c2c:'+str(wid),'waypoint',name,{'camptocamp_waypoint':wid})
            g.rel(e,target,'associated_waypoint',s,ev,'source_association_not_access',w)
            g.fact(target,'waypointType',w.get('waypointType'),s,ev)
            g.fact(target,'coordinates',w.get('coordinates'),s,ev)
        if r.get('mainWaypointId'):
            wid=r['mainWaypointId'];target=g.entity('waypoint:c2c:'+str(wid),'waypoint',ids={'camptocamp_waypoint':wid})
            g.rel(e,target,'main_waypoint_source_candidate',s,ev)
    for r in history.values():
        e=g.route(r['routeId']);ev,s=g.evidence('camptocamp',r,e,'route_history_clause',r['id'])
        years=r.get('yearCandidates') or []
        date,precision=(str(years[0]),'year_candidate') if len(years)==1 else (None,'unknown_or_multiple')
        event=g.event(e,r['eventTypeCandidate'],ev,date,precision=precision)
        for q in r.get('personMentionQids',[]):
            person=g.ext(q,'person')
            if person:g.part(event,person,ev,'name_mention_candidate')
        if not r.get('personMentionQids'):g.review('unresolved_history_participants',e,event,ev,{'rawClause':r.get('rawClause'),'language':r.get('language')})
    for r in required(args.inputs/'github','github_climbing_history_candidates.json'):
        e=g.entity('route:climbing-history:'+str(r['evidenceId']).split(':')[-1],'route',r.get('routeName'),{'climbing_history':str(r['evidenceId']).split(':')[-1]})
        ev,s=g.evidence('climbing-history',r,e,'climbing_export')
        date,precision=date_raw(r.get('originalDateText'))
        event=g.event(e,'first_recorded_climb_style_review',ev,date,precision=precision)
        for target in r.get('routeCandidates',[]):g.xwalk(e,'atlas',target,'route_parent_name_candidate',s,r)
        g.review('climbing_style_and_first_climber_review',e,event,ev,{'firstClimberText':r.get('firstClimberText'),'firstStyle':r.get('firstStyle')})
def copy_photos(g,args,limit=60):
    # Preserve previous 56 binaries; add eligible referenced media only.
    errors=[];new=0
    rows=g.db.execute("SELECT id,entity_id,url,payload_json FROM media WHERE archive_path IS NULL AND kind IN ('photo','image')").fetchall()
    for mid,e,url,payload in rows:
        if new>=limit:break
        row=json.loads(payload)
        if not url or urlsplit(url).hostname not in ('upload.wikimedia.org','thumb.wikimedia.org') or not url.startswith('https://'):continue
        if not (row.get('subjectVerified') and row.get('reuseAllowed') and row.get('portraitCandidate') and row.get('author') and row.get('licence')):continue
        if 'Angelo_Dibona.jpg' in url or 'Angelo_Dibona.jpg' in str(row.get('sourceUrl','')):continue
        try:
            with urlopen(Request(url,headers={'User-Agent':UA}),timeout=30) as f:
                typ=f.headers.get_content_type();blob=f.read(8_000_001)
            ext={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}.get(typ)
            if not ext or len(blob)>8_000_000:raise ValueError('unsupported image or size')
            sha=hashlib.sha256(blob).hexdigest();dest=g.out/'media'/(sha+ext);dest.parent.mkdir(exist_ok=True)
            if not dest.exists():dest.write_bytes(blob)
            g.db.execute('UPDATE media SET archive_path=?,sha256=?,status=? WHERE id=?',(str(dest.relative_to(g.out)),sha,'binary_archived_review',mid))
            new+=1;time.sleep(.65)
        except Exception as exc:errors.append({'mediaId':mid,'error':str(exc)})
    return {'newMediaBinaries':new,'mediaErrors':errors}
def export(g):
    # Stable, normalized tables, plus compact entity index for eventual adapters.
    names=['entities','sources','identifiers','aliases','evidence','facts','media','events','event_evidence','participants','relations','crosswalk','review_queue','inputs']
    views=['person_timeline','subject_timeline','co_participation_candidates','facts_alternatives','candidate_event_clusters']
    out=g.out/'tables';out.mkdir(exist_ok=True);summary={}
    g.db.row_factory=sqlite3.Row
    for name in names+views:
        cursor=g.db.execute('SELECT * FROM '+name);cols=[x[0] for x in cursor.description];n=0
        with (out/(name+'.jsonl')).open('w',encoding='utf-8') as j,(out/(name+'.csv')).open('w',encoding='utf-8',newline='') as c:
            w=csv.writer(c);w.writerow(cols)
            for row in cursor:
                d=dict(row);j.write(js(d)+'\n');w.writerow([d[x] for x in cols]);n+=1
        summary[name]=n
    summary['entityKinds']=dict(g.db.execute('SELECT kind,count(*) FROM entities GROUP BY kind'))
    summary['eventTypes']=dict(g.db.execute('SELECT event_type,count(*) FROM events GROUP BY event_type'))
    summary['eventStatuses']=dict(g.db.execute('SELECT status,count(*) FROM events GROUP BY status'))
    summary['mediaWithBinary']=g.db.execute('SELECT count(*) FROM media WHERE archive_path IS NOT NULL').fetchone()[0]
    summary['distinctMediaFiles']=g.db.execute('SELECT count(DISTINCT sha256) FROM media WHERE sha256 IS NOT NULL').fetchone()[0]
    summary['atlasCandidates']=dict(g.db.execute("SELECT status,count(*) FROM crosswalk WHERE target_scheme='atlas' GROUP BY status"))
    assert g.db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    assert not g.db.execute('PRAGMA foreign_key_check').fetchall()
    assert g.db.execute('SELECT count(*) FROM entities WHERE publication_allowed!=0 OR seo_indexable!=0').fetchone()[0]==0
    assert g.db.execute('SELECT count(*) FROM events WHERE publication_allowed!=0').fetchone()[0]==0
    assert g.db.execute('SELECT count(*) FROM events WHERE id LIKE "event_%"').fetchone()[0]>=250
    # All prior source artifacts remain immutable and are enumerated in inputs.
    g.db.commit()
    return summary
def selftest():
    import tempfile
    p,t=legacy_load();assert len(t('events_seed'))==250
    with tempfile.TemporaryDirectory() as tmp:
        g=Graph(Path(tmp));assert legacy_import(g)==250
        assert g.db.execute('SELECT count(*) FROM events').fetchone()[0]==250
        assert g.db.execute('SELECT count(*) FROM participants').fetchone()[0]==609
        assert not g.db.execute('PRAGMA foreign_key_check').fetchall()
        assert g.db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
        g.db.close()
    print('legacy checksum + 250 events + 609 participations + FK test OK')
def main():
    a=argparse.ArgumentParser();a.add_argument('--inputs',type=Path,required=True);a.add_argument('--out',type=Path,required=True);a.add_argument('--self-test',action='store_true');a.add_argument('--skip-network',action='store_true');args=a.parse_args()
    if args.self_test:selftest();return
    args.out.mkdir(parents=True,exist_ok=True)
    # Do not silently drop prior inputs or publish incomplete graph.
    inputs={'macro':(47987872576,16137015145),'first':(47999433972,16140357318),'wiki':(48001405485,16140899851),'c2c':(48001405485,16140749505),'github':(48001405485,16141421296),'metadata-routes':(48041309430,16160542565),'metadata-atlas':(48041309430,16158739589)}
    reports={n:required(args.inputs/n,'report.json') for n in inputs}
    if args.skip_network:
        inv={r['routeId']:r for r in required(args.inputs/'metadata-routes','route_inventory.json')}
        md={r['routeId']:r for r in required(args.inputs/'metadata-routes','route_metadata.json')}
        hs={r['id']:r for r in required(args.inputs/'metadata-routes','route_event_candidates.json')}
        acquisition={'inventory':len(inv),'routeDetails':len(md),'newRouteDetails':0,'pendingDetails':len(inv)-len(md),'networkSkipped':True}
    else:inv,md,hs,acquisition=route_acquisition(args)
    g=Graph(args.out)
    legacy_count=legacy_import(g)
    g.add('inputs',('name','run_id','artifact_id','report_json'),('legacy_lot04',None,None,js({'sha256':LEGACY_SHA,'events':legacy_count,'archiveOriginalRetained':True})))
    for n,(run,art) in inputs.items():g.add('inputs',('name','run_id','artifact_id','report_json'),(n,str(run),str(art),js(reports[n])))
    wikidata_profiles(g,args);wiki_import(g,args);routes_import(g,args,inv,md,hs)
    photos={'newMediaBinaries':0} if args.skip_network else copy_photos(g,args)
    # Preserve all original input JSON tables, not raw network caches/user outings.
    snapshots=args.out/'source_snapshots';snapshots.mkdir(exist_ok=True)
    for n in inputs:
        target=snapshots/n;target.mkdir(exist_ok=True)
        for f in (args.inputs/n).glob('*.json'):
            if f.name in ('wikidata_entities.json','wikidata_roles_types.json','peak_entities.json','participant_entities.json','event_entities.json','birthplace_entities.json'):continue
            shutil.copy2(f,target/f.name)
    shutil.copy2(Path(__file__).with_name('legacy-lot04.json.gz'),snapshots/'legacy-lot04.json.gz')
    shutil.copy2(Path(__file__).with_name('SOURCE_REGISTRY.json'),snapshots/'source_registry.json')
    summary=export(g);g.db.close()
    report={'schemaVersion':'1.0.0','dataset':'Cima Becco historical alpinism staging','generatedAt':now(),'sourceArtifactCount':len(inputs),'legacyEventsPreserved':legacy_count,'acquisition':acquisition,'photos':photos,'graph':summary,'quality':{'foreignKeys':'ok','integrity':'ok','publicationAllowed':0,'status':'candidate_archive_only','automaticMergeAllowed':False}}
    save(args.out/'manifest.json',report)
    print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
