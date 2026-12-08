#!/usr/bin/env python3
"""V2 historical person/event overlay; immutable V1, source-level provenance."""
import argparse, csv, hashlib, json, re, shutil, sqlite3, time, unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import macro_import as macro
from macro_import import UA, read, save, details, labels, vals, wd_claim_targets, wd_time, role_ok, desc, ROLE_RE, MOUNTAIN_ROLE_IDS
from enrich_municipality_people_v1 import enrich_profiles
ROOT=Path(__file__).resolve().parents[2]
QID=re.compile(r'^Q[1-9]\d*$')
YEAR=re.compile(r'(?<!\d)(1[5-9]\d{2}|20[0-2]\d)(?!\d)')
ACTOR=re.compile(r'\b(?:par|da|by|von|durch)\s+',re.I)
MARKER=re.compile(r'\b(?:apertura|apert[ao]|ouverture|ouvert[e]?|premi[eè]re(?:\s+ascension)?|first\s+(?:ascent|opened)|opened|prima\s+(?:ascensione|salita|invernale|in\s+libera|solitaria)|erstbegehung|erstbesteigung|wintererstbegehung)\b',re.I)
# The actor extraction intentionally rejects initials, role descriptions, and
# sentence fragments rather than inventing full names. Raw spans remain auditable.
STOP=re.compile(r'\b(?:le|en|nel|il|am|im|on|in|avec|with|con|mit|et\s+al|e\s+altri|puis|poi|then|nach|su|sur|via|during|dopo|après|avant|before|vers|circa)\b',re.I)
TOKEN=re.compile(r"^[^\W\d_][^\W\d_’'\-]*$",re.UNICODE)
PARTICLES={'de','del','della','di','da','du','des','van','von','der','den','la','le','d','al','el'}
def canon(s):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFKD',str(s).casefold()) if not unicodedata.combining(c)).replace('’',"'").split())
def jid(*args):return hashlib.sha256(json.dumps(args,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:24]
def js(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def qid(s):return isinstance(s,str) and bool(QID.fullmatch(s))
def year(s):
    if not s:return None
    m=re.match(r'^\+?(\d{4})(?:-|$)',str(s))
    return int(m[1]) if m else None
def human(e):return 'Q5' in wd_claim_targets(e,'P31')
def proper_name(n):
    n=n.strip(" \t.,:;()[]*")
    ts=n.split()
    if not 2<=len(ts)<=6 or len(n)>90:return None
    if sum(t.casefold() not in PARTICLES for t in ts)<2:return None
    for t in ts:
        if t.casefold() in PARTICLES:continue
        if not TOKEN.fullmatch(t) or not t[0].isupper() or len(t)<2:return None
    return n
def actors(text):
    if not MARKER.search(text):return []
    result=[]
    for m in ACTOR.finditer(text):
        # only an actor marker near an explicit historical event marker
        if not MARKER.search(text[max(0,m.start()-160):m.start()]):continue
        s=text[m.end():m.end()+200]
        s=re.split(r'[\n;.!?()\[\]0-9]',s,1)[0].strip()
        end=STOP.search(s)
        if end:s=s[:end.start()]
        for n in re.split(r'\s+(?:et|e|and|und)\s+|\s*[,&+]\s*',s):
            n=proper_name(n)
            if n:result.append(n)
    return list(dict.fromkeys(result))
def date_ok(item,years):
    b,d=year(wd_time(item,'P569')),year(wd_time(item,'P570'))
    if years and b is not None and b+10>min(years):return False
    if years and d is not None and d<max(years):return False
    return True
class Fetch:
    """Respect provider throttling: stop host for this run on explicit limit/lag."""
    def __init__(self,out,roots):
        self.out=out;self.roots=roots;self.failures=[];self.blocked={};self.calls=0;self.reused=0
    def __call__(self,url,params):
        query=url+('?' + urlencode(params) if params else '')
        name=hashlib.sha256(query.encode()).hexdigest()+'.json'
        for root in [self.out]+self.roots:
            p=root/'cache'/name
            if p.exists():self.reused+=1;return read(p)
        host=urlsplit(url).hostname
        if host in self.blocked:raise RuntimeError('provider stopped: '+host)
        if self.calls>=450:raise RuntimeError('request budget')
        self.calls+=1
        try:
            with urlopen(Request(query,headers={'User-Agent':UA,'Accept':'application/sparql-results+json' if 'query' in params else 'application/json'}),timeout=30) as f:d=json.load(f)
            if 'error' in d:
                if d['error'].get('code') in ('maxlag','ratelimited'):self.blocked[host]=d['error'].get('code')
                raise RuntimeError(str(d['error'])[:250])
            save(self.out/'cache'/name,d);time.sleep(.8);return d
        except Exception as e:
            if isinstance(e,HTTPError) and e.code in (403,429,503):self.blocked[host]={'status':e.code,'retryAfter':e.headers.get('Retry-After')}
            self.failures.append({'endpoint':url,'error':str(e)[:250]});raise
def opt(p,default):return read(p) if p.exists() else default
def wd_discover(fetch,names):
    hits=defaultdict(set)
    for i in range(0,len(names),20):
        batch=names[i:i+20]
        values=' '.join(json.dumps(n,ensure_ascii=False)+'@'+lang for n in batch for lang in ('it','fr','de','en'))
        query='PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> SELECT DISTINCT ?name ?human WHERE { VALUES ?name { '+values+' } { ?human rdfs:label ?name } UNION { ?human skos:altLabel ?name } ?human wdt:P31 wd:Q5. }'
        try:
            rows=fetch('https://query.wikidata.org/sparql',{'query':query,'format':'json'})['results']['bindings']
            for row in rows:
                q=row['human']['value'].rsplit('/',1)[-1]
                if qid(q):hits[canon(row['name']['value'])].add(q)
        except Exception as e:
            print('name discovery partial',str(e)[:160],flush=True)
            if fetch.blocked.get('query.wikidata.org'):break
    return hits
SCHEMA="""
CREATE TABLE person_identity_v2 (
 source_person_id TEXT PRIMARY KEY REFERENCES entities(id),
 proposed_person_id TEXT REFERENCES entities(id),
 status TEXT NOT NULL, reasons_json TEXT NOT NULL, candidates_json TEXT NOT NULL
);
CREATE TABLE person_profiles_v2 (
 person_id TEXT PRIMARY KEY REFERENCES entities(id), qid TEXT UNIQUE,
 status TEXT NOT NULL, source_profile_json TEXT NOT NULL,
 draft_text TEXT, quality_json TEXT NOT NULL, publication_allowed INTEGER NOT NULL CHECK(publication_allowed=0)
);
CREATE TABLE historical_mentions_v2 (
 id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), evidence_id TEXT NOT NULL REFERENCES evidence(id),
 person_id TEXT REFERENCES entities(id), original_text TEXT NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL,
 candidates_json TEXT NOT NULL
);
CREATE TABLE event_groups_v2 (
 id TEXT PRIMARY KEY, subject_key TEXT NOT NULL, event_family TEXT NOT NULL,
 year_candidate INTEGER, status TEXT NOT NULL, member_count INTEGER NOT NULL,
 types_json TEXT NOT NULL, dates_json TEXT NOT NULL, publication_allowed INTEGER NOT NULL CHECK(publication_allowed=0)
);
CREATE TABLE event_group_members_v2 (
 group_id TEXT NOT NULL REFERENCES event_groups_v2(id), event_id TEXT NOT NULL UNIQUE REFERENCES events(id), PRIMARY KEY(group_id,event_id)
);
CREATE TABLE person_event_links_v2 (
 person_id TEXT NOT NULL REFERENCES entities(id), event_id TEXT NOT NULL REFERENCES events(id),
 evidence_id TEXT NOT NULL REFERENCES evidence(id), original_person_id TEXT REFERENCES entities(id),
 role TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(person_id,event_id,evidence_id,role)
);
CREATE TABLE birthplace_links_v2 (
 person_id TEXT NOT NULL REFERENCES entities(id), place_qid TEXT NOT NULL,
 atlas_municipality_id TEXT, status TEXT NOT NULL, source_url TEXT NOT NULL, PRIMARY KEY(person_id,place_qid)
);
CREATE TABLE named_after_v2 (
 person_id TEXT NOT NULL REFERENCES entities(id), target_qid TEXT NOT NULL,
 source_url TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(person_id,target_qid)
);
CREATE INDEX p2_event_person ON person_event_links_v2(person_id,event_id);
CREATE INDEX p2_event_event ON person_event_links_v2(event_id,person_id);
CREATE INDEX p2_mentions_event ON historical_mentions_v2(event_id,status);
CREATE VIEW person_timeline_v2 AS
 SELECT DISTINCT l.person_id,e.id event_id,g.group_id,e.subject_id,s.name subject_name,s.kind subject_kind,e.event_type,e.date_start,e.date_precision,l.role,l.status
 FROM person_event_links_v2 l JOIN events e ON e.id=l.event_id JOIN entities s ON s.id=e.subject_id JOIN event_group_members_v2 g ON g.event_id=e.id;
CREATE VIEW co_participation_v2 AS
 SELECT a.person_id person_a_id,b.person_id person_b_id,count(DISTINCT a.event_id) same_event_candidates
 FROM person_event_links_v2 a JOIN person_event_links_v2 b ON a.event_id=b.event_id AND a.person_id<b.person_id
 JOIN events e ON e.id=a.event_id
 WHERE a.role='participant_candidate' AND b.role='participant_candidate' AND e.status!='blocked' AND a.status!='blocked' AND b.status!='blocked'
 GROUP BY a.person_id,b.person_id;
"""
def add_entity(con,q,name):
    existing=con.execute("SELECT entity_id FROM identifiers WHERE scheme='wikidata' AND value=?",(q,)).fetchone()
    if existing:
        if con.execute('SELECT kind FROM entities WHERE id=?',(existing[0],)).fetchone()[0]=='person':return existing[0]
        # Never change a conflicting typed identity silently.
        return None
    i='person:'+q
    if con.execute('SELECT 1 FROM entities WHERE id=?',(i,)).fetchone():return None
    con.execute("INSERT INTO entities(id,kind,name,source_ids_json,status,quality_gate) VALUES (?,?,?,?,?,?)",(i,'person',name,js({'wikidata':q}),'identity_source_candidate','G1'))
    con.execute('INSERT INTO identifiers VALUES (?,?,?)',('wikidata',q,i));return i
def family(t):
    # First recorded summit and absolute first summit remain distinct event
    # types, but may be grouped as a proposed review, not a merged fact.
    return {'first_route':'route_opening','route_opening':'route_opening','first_summit':'summit_first_review','first_recorded_summit_ascent_candidate':'summit_first_review'}.get(t,t)
def groups(con):
    buckets=defaultdict(list)
    for e in con.execute('SELECT id,subject_id,event_type,date_start,date_precision,status FROM events ORDER BY id'):
        y=year(e['date_start']);f=family(e['event_type'])
        # Unknown dates, blocked events, distinct subjects never join.
        k=(e['subject_id'],f,y) if y and e['status']!='blocked' else (e['subject_id'],f,y,e['id'])
        buckets[k].append(dict(e))
    for k,rows in buckets.items():
        i='group:'+jid(k)
        status='review_possible_duplicate' if len(rows)>1 else 'single_attestation_event'
        if len({r['date_start'] for r in rows if r['date_precision']=='day'})>1:status='review_conflicting_day'
        con.execute('INSERT INTO event_groups_v2 (id,subject_key,event_family,year_candidate,status,member_count,types_json,dates_json,publication_allowed) VALUES (?,?,?,?,?,?,?,?,0)',(i,k[0],k[1],k[2],status,len(rows),js(sorted({r['event_type'] for r in rows})),js(sorted({r['date_start'] for r in rows if r['date_start']}))))
        con.executemany('INSERT INTO event_group_members_v2 VALUES (?,?)',[(i,r['id']) for r in rows])
def datefacts(profile,item):
    # Only unique non-deprecated values, with original precision retained.
    out={}
    for prop in ('P569','P570'):
        vs=vals(item,prop)
        if len(vs)==1 and isinstance(vs[0],dict) and vs[0].get('precision',0)>=9:
            t=vs[0].get('time','');m=re.match(r'^\+(\d{4})-(\d{2})-(\d{2})T',t)
            if m:
                y,mo,day=m.groups();p=vs[0]['precision']
                out[prop]=y+('-'+mo if p>=10 and mo!='00' else '')+('-'+day if p>=11 and day!='00' and mo!='00' else '')
    return out
def draft(p,e):
    if not e or not human(e):return None
    d=datefacts(p,e);name=p.get('name')
    if not name or not d:return None
    # A factual biographic stub, not paraphrased Wikipedia or a claim of career scope.
    b,dth=d.get('P569'),d.get('P570')
    return name+(' nacque nel '+b[:4] if b else '')+(' e morì nel '+dth[:4] if b and dth else ' morì nel '+dth[:4] if dth else '')+'.'
def write_tables(con,out):
    d=out/'v2';d.mkdir(exist_ok=True)
    names=['person_identity_v2','person_profiles_v2','historical_mentions_v2','event_groups_v2','event_group_members_v2','person_event_links_v2','birthplace_links_v2','named_after_v2','person_timeline_v2','co_participation_v2']
    counts={}
    for name in names:
        cur=con.execute('SELECT * FROM '+name);cols=[x[0] for x in cur.description];n=0
        with (d/(name+'.jsonl')).open('w',encoding='utf-8') as j,(d/(name+'.csv')).open('w',newline='',encoding='utf-8') as c:
            w=csv.writer(c);w.writerow(cols)
            for row in cur:
                j.write(js(dict(row))+'\n');w.writerow([row[k] for k in cols]);n+=1
        counts[name]=n
    return counts
def selftest():
    assert actors('Ouverture en 1932 par Emilio Comici et Gino Soldà')==['Emilio Comici','Gino Soldà']
    assert actors('Prima ascensione da Mario Rossi nel 1900')==['Mario Rossi']
    assert actors('Route décrite par Mario Rossi')==[]
    assert actors('Ouverture par M. Rossi')==[]
    assert family('first_route')==family('route_opening')
    assert family('first_free')!=family('route_opening')
    assert canon('Gino Soldà')==canon('Gino Solda')
    # Exercise the actual schema, SQL inserts and event grouping, not only family().
    from consolidate_archive_v1 import SCHEMA as BASE_SCHEMA
    con=sqlite3.connect(':memory:');con.row_factory=sqlite3.Row
    con.executescript(BASE_SCHEMA);con.executescript(SCHEMA)
    con.execute("INSERT INTO entities(id,kind,name) VALUES ('route:test','route','Test route')")
    for i,typ,date,status in [('a','first_route','1933','candidate'),('b','route_opening','1933-08-01','candidate'),('c','first_free','1933','candidate'),('d','first_route','1933','blocked'),('e','first_route',None,'candidate')]:
        con.execute("INSERT INTO events(id,subject_id,event_type,date_start,date_precision,status) VALUES (?,?,?,?,?,?)",(i,'route:test',typ,date,'day' if date and len(date)==10 else 'year' if date else 'unknown',status))
    groups(con)
    assert con.execute('SELECT count(*) FROM event_groups_v2').fetchone()[0]==4
    assert con.execute('SELECT count(*) FROM event_group_members_v2').fetchone()[0]==5
    assert con.execute('SELECT count(*) FROM event_groups_v2 WHERE member_count=2').fetchone()[0]==1
    assert not con.execute('PRAGMA foreign_key_check').fetchall()
    con.close()
    print('historical parser, event-family and SQL grouping tests OK')
def main():
    a=argparse.ArgumentParser()
    for x in ('previous','macro','out'):a.add_argument('--'+x,type=Path,required=True)
    a.add_argument('--self-test',action='store_true');a.add_argument('--search-limit',type=int,default=200);args=a.parse_args()
    if args.self_test:selftest();return
    out=args.out;out.mkdir(parents=True,exist_ok=True)
    prev=args.previous;v1=prev/'alpinismo-v1.sqlite'
    if not v1.exists():raise FileNotFoundError(v1)
    shutil.copy2(v1,out/'alpinismo-v2.sqlite')
    if (prev/'media').exists():shutil.copytree(prev/'media',out/'media',dirs_exist_ok=True)
    shutil.copy2(prev/'manifest.json',out/'manifest-v1.json')
    con=sqlite3.connect(out/'alpinismo-v2.sqlite');con.row_factory=sqlite3.Row;con.execute('PRAGMA foreign_keys=ON')
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    assert con.execute('SELECT count(*) FROM events').fetchone()[0]==2853
    con.executescript(SCHEMA)
    p0=opt(prev/'source_snapshots'/'metadata-atlas'/'person_profiles.json',[])
    assert len(p0)==189,('profiles missing',len(p0))
    profiles={p['qid']:p for p in p0 if qid(p.get('qid'))}
    raw=opt(args.macro/'wikidata_entities.json',{});roles=opt(args.macro/'wikidata_roles_types.json',{})
    canonpeople=read(ROOT/'public/data/atlas/people-v1.json')['entities'];towns=read(ROOT/'public/data/atlas/municipalities-v1.json')['entities']
    atlas_people={p['qid']:p for p in canonpeople if qid(p.get('qid'))}
    fetch=Fetch(out,[args.macro])
    personrows=[dict(r) for r in con.execute("SELECT id,name,source_ids_json FROM entities WHERE kind='person'")]
    legacy=[r for r in personrows if r['id'].startswith('person_')]
    # Index known QIDs and exact aliases, but still verify human and chronology.
    nameidx=defaultdict(set)
    for q,p in {**atlas_people,**profiles}.items():
        for n in [p.get('name')]+list(p.get('pseudonyms') or []):
            if n:nameidx[canon(n)].add(q)
    for q,e in raw.items():
        if human(e):
            for n in labels(e):nameidx[canon(n)].add(q)
    years_by_person=defaultdict(set)
    for r in con.execute("SELECT p.person_id,e.date_start FROM participants p JOIN events e ON e.id=p.event_id WHERE e.status!='blocked'"):
        y=year(r['date_start'])
        if y:years_by_person[r['person_id']].add(y)
    mentions=[];mention_years=defaultdict(set);spell={}
    for r in con.execute("SELECT e.id event_id,e.date_start,e.status,ev.id evidence_id,ev.kind,ev.payload_json FROM events e JOIN event_evidence ee ON ee.event_id=e.id JOIN evidence ev ON ev.id=ee.evidence_id WHERE ev.kind='route_history_clause'"):
        if r['status']=='blocked':continue
        payload=json.loads(r['payload_json']);raw_clause=payload.get('rawClause','')
        for n in actors(raw_clause):
            k=canon(n);spell[k]=n
            if year(r['date_start']):mention_years[k].add(year(r['date_start']))
            mentions.append({'eventId':r['event_id'],'evidenceId':r['evidence_id'],'name':n,'key':k,'year':year(r['date_start'])})
    unresolved_names=Counter()
    for p in legacy:
        if proper_name(p['name']):
            k=canon(p['name']);spell[k]=p['name'];unresolved_names[k]+=3
    for m in mentions:unresolved_names[m['key']]+=1
    # Do not query already present unambiguous exact identity until checking facts.
    candidates={k:set(nameidx.get(k,set())) for k in unresolved_names}
    lookup=[spell[k] for k,_ in unresolved_names.most_common() if not candidates[k]][:args.search_limit]
    newhits=wd_discover(fetch,lookup)
    for k,qs in newhits.items():
        if k in candidates:candidates[k].update(qs)
    needed=set(profiles)
    for qs in candidates.values():
        if len(qs)<=6:needed.update(qs)
    missing=sorted(needed-raw.keys())
    if len(missing)>450:missing=missing[:450]
    raw.update(details(fetch,missing))
    role_ids={x for q in needed if q in raw for x in wd_claim_targets(raw[q],'P106')}
    roles.update(details(fetch,sorted(role_ids-roles.keys())[:180]))
    for q,e in raw.items():
        if q not in needed or not human(e):continue
        for n in labels(e):nameidx[canon(n)].add(q)
    save(out/'wikidata_person_claims_v2.json',{q:raw[q] for q in sorted(needed) if q in raw and human(raw[q])})
    def acceptable(k,ys):
        qs=candidates.get(k,set())|nameidx.get(k,set());good=[]
        for q in sorted(qs):
            e=raw.get(q,{})
            if not human(e) or k not in {canon(n) for n in labels(e)}:continue
            if not date_ok(e,ys):continue
            if not (role_ok(e,roles) or ROLE_RE.search(desc(e))):continue
            good.append(q)
        return sorted(qs),good
    qentities={}
    for p in personrows:
        ids=json.loads(p['source_ids_json'])
        q=ids.get('wikidata')
        if qid(q):qentities[q]=p['id']
    identity_proposals=0;blocked_identity=0
    # Legacy claims are never silently merged. A unique full-name/lifespan/
    # mountain-role candidate is a reviewable suggestion, not identity proof.
    for p in legacy:
        k=canon(p['name']);qs,good=acceptable(k,years_by_person[p['id']])
        target=None;status='unresolved';why={'exactName':True,'historicalYears':sorted(years_by_person[p['id']]),'requiresIndependentEvidence':True}
        if len(good)==1:
            q=good[0];target=add_entity(con,q,p['name'])
            if target:qentities[q]=target;status='compatible_identity_candidate';identity_proposals+=1
            else:status='identifier_conflict_review';blocked_identity+=1
        elif len(good)>1:status='ambiguous_identity'
        elif qs:status='no_compatible_human_role_and_time'
        con.execute('INSERT INTO person_identity_v2 VALUES (?,?,?,?,?)',(p['id'],target,status,js(why),js({'discoveredQids':qs,'compatibleQids':good})))
    mention_counts=Counter()
    for m in mentions:
        qs,good=acceptable(m['key'],{m['year']} if m['year'] else set())
        p=None;status='unresolved_explicit_actor_text'
        if len(good)==1:
            q=good[0];p=add_entity(con,q,m['name'])
            if p:qentities[q]=p;status='compatible_actor_candidate'
        elif len(good)>1:status='ambiguous_actor_candidate'
        con.execute('INSERT OR IGNORE INTO historical_mentions_v2 VALUES (?,?,?,?,?,?,?,?)',('mention:'+jid(m['eventId'],m['evidenceId'],m['key']),m['eventId'],m['evidenceId'],p,m['name'],'explicit_multilingual_actor_marker',status,js({'discoveredQids':qs,'compatibleQids':good})))
        mention_counts[status]+=1
    # Store base participations unchanged; actor candidates remain distinct.
    con.execute("INSERT OR IGNORE INTO person_event_links_v2 SELECT person_id,event_id,evidence_id,person_id,role,status FROM participants")
    con.execute("INSERT OR IGNORE INTO person_event_links_v2 SELECT person_id,event_id,evidence_id,NULL,'explicit_actor_candidate',status FROM historical_mentions_v2 WHERE person_id IS NOT NULL")
    # Identity projections deliberately remain tagged; never rewrite source attribution.
    con.execute("""INSERT OR IGNORE INTO person_event_links_v2
      SELECT m.proposed_person_id,p.event_id,p.evidence_id,p.person_id,'identity_projected_candidate','identity_requires_independent_review'
      FROM participants p JOIN person_identity_v2 m ON p.person_id=m.source_person_id
      JOIN events e ON e.id=p.event_id WHERE m.proposed_person_id IS NOT NULL AND p.status!='blocked' AND e.status!='blocked'""")
    # Restore existing profile plus incremental enrichment only for known human QIDs.
    for q,i in qentities.items():
        e=raw.get(q,{})
        if q not in profiles and human(e):
            name=(e.get('labels',{}).get('it') or e.get('labels',{}).get('en') or {}).get('value') or con.execute('SELECT name FROM entities WHERE id=?',(i,)).fetchone()[0]
            profiles[q]=dict(atlas_people.get(q,{'id':i,'qid':q,'name':name,'relations':[]}))
    pending={q:p for q,p in profiles.items() if human(raw.get(q,{})) and (not p.get('textSources') or not p.get('media') or q not in {x['qid'] for x in p0})}
    enrichment_errors=[]
    try:
        er=enrich_profiles(pending,raw,getter=fetch,checked_at=datetime.now(timezone.utc).isoformat())
        enrichment_errors.extend(er.get('errors',[]))
    except Exception as e:enrichment_errors.append(str(e))
    # Non-Italian source excerpts for a bounded set, only QID-verified.
    fallback=[(q,p) for q,p in pending.items() if not p.get('textSources') and raw.get(q,{}).get('sitelinks')]
    for q,p in fallback[:100]:
        try:macro.wiki_fallback(fetch,raw[q],p,datetime.now(timezone.utc).isoformat())
        except Exception as e:enrichment_errors.append(str(e)[:200])
    townmap=defaultdict(set)
    for t in towns:
        ids=t.get('sourceIds',{})
        if ids.get('wikidataVerifiedBy')=='P635' and ids.get('istat') and ids.get('wikidata'):townmap[ids['wikidata']].add(t['id'])
    # Build profiles with unambiguous original IDs and public biographic metadata.
    profile_rows=[];qualified=0
    for q,p in sorted(profiles.items()):
        i=qentities.get(q)
        if not i:continue
        e=raw.get(q,{})
        # Prior archive confirmed P31; if unavailable live, keep status prior, no new verification.
        verified=human(e)
        role=bool(verified and (role_ok(e,roles) or ROLE_RE.search(desc(e))))
        source_texts=[x for x in (p.get('textSources') or []) if x.get('sourceUrl') and x.get('licence') and x.get('text')]
        events=con.execute("SELECT count(DISTINCT event_id) FROM person_event_links_v2 WHERE person_id=? AND status!='blocked' AND role IN ('participant_candidate','identity_projected_candidate','explicit_actor_candidate')",(i,)).fetchone()[0]
        media=[{**m,'needsPortraitReview':True} for m in p.get('media',[]) if m.get('sourceUrl') and m.get('licence')]
        p['media']=media;p.pop('avatarMediaId',None);p['claim']={'status':'not_enabled','requiresVerification':True,'verifiedUserId':None};p['quality']={'gate':'G1','seoIndexable':False};p['publicationAllowed']=False
        p['id']=i;p['qid']=q
        p['archiveFacts']={prop:[{'value':s['mainsnak']['datavalue']['value'],'statementId':s.get('id'),'rank':s.get('rank'),'references':s.get('references',[]),'qualifiers':s.get('qualifiers',{}),'sourceUrl':'https://www.wikidata.org/wiki/'+q,'licence':'CC0'} for s in e.get('claims',{}).get(prop,[]) if s.get('rank')!='deprecated' and 'datavalue' in s.get('mainsnak',{})] for prop in ('P569','P570','P19','P20','P27','P106','P742','P18','P463','P166','P800','P793','P1344') } if verified else p.get('archiveFacts',{})
        quality={'humanClaimChecked':verified,'mountainRoleAttested':role,'sourceBiographyPresent':bool(source_texts),'candidateHistoricalEvents':events,'mediaReferences':len(media),'needsEditorialReview':True,'noPublication':True}
        status='editorial_review_priority' if role and source_texts and events else 'incomplete_or_context_review'
        if status=='editorial_review_priority':qualified+=1
        text=draft(p,e)
        con.execute('INSERT INTO person_profiles_v2 VALUES (?,?,?,?,?,?,0)',(i,q,status,js(p),text,js(quality)))
        profile_rows.append({'personId':i,'qid':q,'name':p.get('name'),'status':status,'quality':quality})
        birthplaces=wd_claim_targets(e,'P19') if verified else set(p.get('birthPlaceQids',[]))
        for t in sorted(birthplaces):
            ids=townmap[t];target=next(iter(ids)) if len(ids)==1 else None
            con.execute('INSERT OR IGNORE INTO birthplace_links_v2 VALUES (?,?,?,?,?)',(i,t,target,'exact_qid_P635_candidate' if target else 'place_identity_review','https://www.wikidata.org/wiki/'+q))
    # Historical guides with no QID remain usable as documented archive identities.
    for p in legacy:
        i=p['id']
        status=con.execute('SELECT status FROM person_identity_v2 WHERE source_person_id=?',(i,)).fetchone()[0]
        event_count=con.execute("SELECT count(DISTINCT event_id) FROM participants WHERE person_id=? AND status!='blocked'",(i,)).fetchone()[0]
        profile={'id':i,'name':p['name'],'sourceIds':json.loads(p['source_ids_json']),'claim':{'status':'not_enabled','verifiedUserId':None},'quality':{'gate':'G0','seoIndexable':False},'publicationAllowed':False}
        con.execute('INSERT OR IGNORE INTO person_profiles_v2 VALUES (?,?,?,?,?,?,0)',(i,None,'historical_identity_review',js(profile),None,js({'identityStatus':status,'candidateHistoricalEvents':event_count,'needsEditorialReview':True})))
    # Reverse P138 gives exact source statements, not assumed eponymy by name.
    # No automatic atlas matches: target QID and type require subsequent review.
    named_after=[]
    ids=sorted(q for q in profiles if qid(q))
    for i in range(0,len(ids),30):
        batch=ids[i:i+30]
        query='PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT DISTINCT ?target ?person WHERE { VALUES ?person { '+ ' '.join('wd:'+q for q in batch)+' } ?target wdt:P138 ?person. }'
        try:
            for r in fetch('https://query.wikidata.org/sparql',{'query':query,'format':'json'})['results']['bindings']:
                q=r['person']['value'].rsplit('/',1)[-1];t=r['target']['value'].rsplit('/',1)[-1]
                if q in qentities and qid(t):con.execute('INSERT OR IGNORE INTO named_after_v2 VALUES (?,?,?,?)',(qentities[q],t,'https://www.wikidata.org/wiki/'+t,'source_named_after_target_type_review'))
        except Exception as e:
            if fetch.blocked.get('query.wikidata.org'):break
    groups(con)
    con.commit()
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    assert not con.execute('PRAGMA foreign_key_check').fetchall()
    assert con.execute('SELECT count(*) FROM events').fetchone()[0]==2853
    assert con.execute('SELECT count(*) FROM participants').fetchone()[0]==1030
    assert con.execute('SELECT count(*) FROM event_group_members_v2').fetchone()[0]==2853
    assert con.execute('SELECT count(*) FROM entities WHERE publication_allowed<>0 OR seo_indexable<>0').fetchone()[0]==0
    counts=write_tables(con,out)
    report={'schemaVersion':'2.0.0','generatedAt':datetime.now(timezone.utc).isoformat(),'sourceArtifact':16168978334,'sourceEventsPreserved':2853,'sourceParticipationsPreserved':1030,'legacyIdentityRows':len(legacy),'compatibleIdentityCandidates':identity_proposals,'identityConflicts':blocked_identity,'explicitActorMentions':dict(mention_counts),'lookupNames':len(lookup),'humanClaimsAvailable':sum(human(raw.get(q,{})) for q in qentities),'qidProfiles':len(profile_rows),'profilesWithSourceBiography':sum(x['quality']['sourceBiographyPresent'] for x in profile_rows),'profilesWithMediaReferences':sum(x['quality']['mediaReferences']>0 for x in profile_rows),'priorityEditorialReviewProfiles':qualified,'birthplaceMunicipalityCandidates':con.execute('SELECT count(*) FROM birthplace_links_v2 WHERE atlas_municipality_id IS NOT NULL').fetchone()[0],'multiEvidenceCandidateGroups':con.execute('SELECT count(*) FROM event_groups_v2 WHERE member_count>1').fetchone()[0],'tables':counts,'preservedBinaryFiles':sum(x.is_file() for x in (out/'media').glob('*')),'fetchRequests':fetch.calls,'cacheHits':fetch.reused,'providerStops':fetch.blocked,'fetchErrors':fetch.failures,'enrichmentErrors':enrichment_errors,'quality':{'integrity':'ok','foreignKeys':'ok','publicationAllowed':0,'automaticSemanticMerge':False,'status':'editorial_candidate_archive'}}
    save(out/'report.json',report);save(out/'profile_index_v2.json',profile_rows)
    con.close();print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
