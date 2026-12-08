#!/usr/bin/env python3
"""Read-only historical-alpinism enrichment. Output is staging, never public/data."""
import argparse, csv, hashlib, json, math, re, sqlite3, time, unicodedata, copy
from collections import defaultdict, Counter
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlencode, urlsplit, quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import sys
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from enrich_municipality_people_v1 import enrich_profiles, wd_claim_targets, wd_time, ROLE_RE, MOUNTAIN_ROLE_IDS
WD='https://www.wikidata.org/w/api.php'
from enrich_municipalities_v1 import UA
SPARQL_ENDPOINTS=('https://qlever.dev/api/wikidata','https://query.wikidata.org/sparql')
LANGS='it|en|de|fr'
QID=re.compile(r'^Q[1-9][0-9]*$')
COUNTRIES={'IT','FR','AT','CH','SI'}
PEAK_TYPE=re.compile(r'\b(mountain|peak|summit|mountain range|mountain massif|rock formation|ridge|berg|gipfel|montagne|sommet|aiguille|cima|vetta|montagna|massiccio|gruppo montuoso|torrione|parete|spitze|fels)\b',re.I)
def read(p): return json.loads(p.read_text(encoding='utf-8'))
def save(p,obj):
    p.parent.mkdir(parents=True,exist_ok=True)
    t=p.with_suffix(p.suffix+'.tmp')
    t.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8');t.replace(p)
def key(s):return unicodedata.normalize('NFKC',s).casefold().strip()
def aid(kind,name):return kind+'_'+hashlib.sha256(key(name).encode()).hexdigest()[:16]
def norm(s):return ''.join(c for c in unicodedata.normalize('NFKD',s.casefold()) if c.isalnum())
def vals(item,prop):
    return [s['mainsnak']['datavalue']['value'] for s in item.get('claims',{}).get(prop,[]) if s.get('rank')!='deprecated' and 'datavalue' in s.get('mainsnak',{})]
def labels(item):
    return {x['value'] for x in item.get('labels',{}).values() if x.get('value')} | {x['value'] for ll in item.get('aliases',{}).values() for x in ll if x.get('value')}
def desc(item):return ' '.join(x['value'] for x in item.get('descriptions',{}).values() if x.get('value'))
def compatible(item,seed):
    b,d=wd_time(item,'P569'),wd_time(item,'P570')
    y=lambda x:int(x[:4]) if x and x[:4].isdigit() else None
    birth,death=y(b),y(d)
    if seed.get('first') and birth is not None and birth+10>seed['first']:return False
    if seed.get('last') and death is not None and death<seed['last']:return False
    return True
def distance(a,b,c,d):
    f=math.pi/180
    x=math.sin((c-a)*f/2)**2+math.cos(a*f)*math.cos(c*f)*math.sin((d-b)*f/2)**2
    return 12742000*math.asin(min(1,math.sqrt(x)))
def coords(item):
    return [v for v in vals(item,'P625') if isinstance(v,dict) and isinstance(v.get('latitude'),(int,float)) and isinstance(v.get('longitude'),(int,float)) and str(v.get('globe','')).endswith('/Q2')]
def elevation(item):
    return [float(v['amount']) for v in vals(item,'P2044') if isinstance(v,dict) and str(v.get('unit','')).endswith('/Q11573') and v.get('amount') is not None]
def mount_name(n):
    return bool(PEAK_TYPE.search(n))
class Fetcher:
    def __init__(self,out):
        self.out=out;self.failures=[];self.consecutive=defaultdict(int)
    def __call__(self,url,params):
        query=url+('?' + urlencode(params) if params else '')
        p=self.out/'cache'/ (hashlib.sha256(query.encode()).hexdigest()+'.json')
        if p.exists():return read(p)
        key=urlsplit(url).netloc+'|'+('entitydata' if 'Special:EntityData/' in url else params.get('action','sparql'))
        if self.consecutive[key]>=3:raise RuntimeError('endpoint circuit open: '+key)
        last=''
        for i in range(3):
            try:
                accept='application/sparql-results+json' if 'query' in params else 'application/json'
                with urlopen(Request(query,headers={'User-Agent':UA,'Accept':accept}),timeout=35) as f:
                    d=json.load(f)
                if 'error' in d:raise RuntimeError(str(d['error'])[:500])
                save(p,d);self.consecutive[key]=0;time.sleep(.25);return d
            except (OSError,ValueError,RuntimeError) as e:
                last=type(e).__name__+': '+str(e)[:350]
                if isinstance(e,HTTPError):
                    try:last+=' '+e.read(500).decode('utf-8','replace')[:350]
                    except Exception:pass
                if isinstance(e,HTTPError) and e.code not in (429,500,502,503,504):break
                if i<2:time.sleep(min(20,2**(i+1)))
        self.consecutive[key]+=1
        self.failures.append({'endpoint':url,'action':params.get('action'),'error':last})
        print('FETCH FAIL',key,last,flush=True)
        raise RuntimeError(key+' '+last)
def sparql(fetch,query):
    last=None
    for endpoint in SPARQL_ENDPOINTS:
        try:return fetch(endpoint,{'query':query,'format':'json'})['results']['bindings']
        except Exception as e:last=e
    raise RuntimeError('SPARQL alternatives failed: '+str(last))
def literal(s):return json.dumps(s,ensure_ascii=False)
def search(fetch,name):
    hits={}
    for lang in ('it','en','de','fr'):
        try:
            d=fetch(WD,{'action':'wbsearchentities','search':name,'language':lang,'uselang':lang,'type':'item','limit':8,'format':'json','maxlag':5})
            for row in d.get('search',[]):
                if QID.fullmatch(row.get('id','')):hits[row['id']]=row
        except Exception:break
        if any(norm(row.get('label',''))==norm(name) for row in hits.values()) and lang=='en':break
    if hits:return list(hits.values())
    # Wikipedia exact title is a useful independent discovery route. Never
    # accepts a person or peak without the subsequent Wikidata validation.
    for lang in ('it','en','de','fr'):
        try:
            d=fetch('https://'+lang+'.wikipedia.org/w/api.php',{'action':'query','format':'json','prop':'pageprops','ppprop':'wikibase_item','redirects':'1','titles':name})
            for p in d.get('query',{}).get('pages',{}).values():
                q=p.get('pageprops',{}).get('wikibase_item','')
                if QID.fullmatch(q):hits[q]={'id':q,'label':p.get('title',name)}
        except Exception:continue
    return list(hits.values())
def batch_search(fetch,seeds):
    # Independent SPARQL exact label/alias resolution in batches, not hundreds
    # of identical API calls. Results are candidates only.
    out=defaultdict(set)
    for i in range(0,len(seeds),24):
        group=seeds[i:i+24]
        values=' '.join(literal(s['name'])+'@'+lang for s in group for lang in ('it','en','de','fr'))
        query='PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> SELECT DISTINCT ?name ?item WHERE { VALUES ?name { '+values+' } { ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name } }'
        try:
            for r in sparql(fetch,query):
                q=r['item']['value'].rsplit('/',1)[-1]
                if QID.fullmatch(q):out[r['name']['value']].add(q)
        except Exception as e:
            print('SPARQL discovery batch failed',str(e)[:250],flush=True)
    return out
def details(fetch,ids):
    result={};ids=sorted(set(ids))
    for i in range(0,len(ids),35):
        batch=ids[i:i+35]
        try:
            d=fetch(WD,{'action':'wbgetentities','ids':'|'.join(batch),'props':'claims|labels|descriptions|aliases|sitelinks','languages':LANGS,'sitefilter':'itwiki|enwiki|dewiki|frwiki','format':'json','maxlag':5})
            result.update(d.get('entities',{}))
        except Exception:
            # Standard Wikibase JSON, same claims and precision as Action API.
            for q in batch:
                try:
                    d=fetch('https://www.wikidata.org/wiki/Special:EntityData/'+q+'.json',{})
                    result.update(d.get('entities',{}))
                except Exception:continue
    return result
def role_ok(item,roles):
    rs=wd_claim_targets(item,'P106')
    return bool(rs & set(MOUNTAIN_ROLE_IDS)) or any(ROLE_RE.search(desc(roles.get(q,{}))+' '+' '.join(labels(roles.get(q,{})))) for q in rs)
def wiki_fallback(fetch,item,profile,now):
    if profile.get('biography'):return
    for lang in ('it','en','de','fr'):
        title=item.get('sitelinks',{}).get(lang+'wiki',{}).get('title')
        if not title:continue
        d=fetch('https://'+lang+'.wikipedia.org/w/api.php',{'action':'query','format':'json','prop':'pageprops|extracts','ppprop':'wikibase_item','exintro':'1','explaintext':'1','exchars':'1600','redirects':'1','titles':title})
        for p in d.get('query',{}).get('pages',{}).values():
            text=re.sub(r'\s+',' ',p.get('extract','')).strip()
            if p.get('pageprops',{}).get('wikibase_item')==item.get('id') and len(text)>=110 and len(text.split())>=18:
                from urllib.parse import quote
                profile['biography']=text
                profile['textSources']=[{'text':text,'sourceId':f"wikipedia:{lang}:{p['pageid']}",'sourceUrl':'https://'+lang+'.wikipedia.org/wiki/'+quote(p['title'].replace(' ','_'),safe=''),'licence':'CC BY-SA 4.0','author':'Contributori di Wikipedia','originalLanguage':lang,'kind':'source_excerpt_not_original_editorial','retrievedAt':now}]
                return
def load_catalog():
    d=ROOT/'public/data';ix=read(d/'peaks/index.json');rows={}
    for tile,n in ix['cells'].items():
        if not n:continue
        chunk=read(d/'peaks'/f'{tile}.json')
        assert len(chunk)==n,(tile,len(chunk),n)
        for r in chunk:rows[str(r[0])]=r
    assert len(rows)==ix['total'],(len(rows),ix['total'])
    people=read(d/'atlas/people-v1.json')['entities'];towns=read(d/'atlas/municipalities-v1.json')['entities']
    return rows,people,towns
def peak_result(item,seed,geo):
    cs=coords(item);es=elevation(item)
    gns={str(x) for x in vals(item,'P1566')}
    gn_hits=sorted(gns & geo.keys())
    checks=[]
    for gn in gn_hits:
        row=geo[gn]
        ds=[distance(c['latitude'],c['longitude'],row[2],row[3]) for c in cs]
        checks.append({'geonamesId':gn,'cimabeccoId':'gn'+gn,'distanceM':round(min(ds),1) if ds else None,'catalogName':row[1],'catalogElevationM':row[4]})
    status='unresolved'
    if len(gns)==1 and len(checks)==1 and checks[0]['distanceM'] is not None and checks[0]['distanceM']<=500:status='identifier_coordinate_candidate'
    elif gn_hits:status='identifier_conflict_or_distance_review'
    elif cs and es and any(43<=c['latitude']<=48.5 and 4<=c['longitude']<=17.5 or 35<=c['latitude']<=47.2 and 6.5<=c['longitude']<=19 for c in cs):
        c=cs[0]
        nearby=sorted((distance(c['latitude'],c['longitude'],r[2],r[3]),r) for r in geo.values() if abs(c['latitude']-r[2])<.02 and abs(c['longitude']-r[3])<.03)
        checks.extend({'geonamesId':str(r[0]),'cimabeccoId':'gn'+str(r[0]),'distanceM':round(dist,1),'catalogName':r[1],'catalogElevationM':r[4]} for dist,r in nearby[:8] if dist<=1500)
        status='nearby_identity_review' if checks else 'new_peak_candidate_review'
    return {'archive_id':aid('peak',seed['name']),'name':seed['name'],'qid':item['id'],'status':status,'sourceUrl':'https://www.wikidata.org/wiki/'+item['id'],'geonamesIds':sorted(gns),'coordinates':cs,'elevationM':es,'catalogCandidates':checks,'typeQids':sorted(wd_claim_targets(item,'P31')),'imageReferences':vals(item,'P18'),'publication_allowed':False}
def table(out,name,rows):
    save(out/(name+'.json'),rows)
    keys=sorted({k for r in rows for k in r}) or ['archive_id']
    flatten=lambda v:json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v
    with (out/(name+'.csv')).open('w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=keys);w.writeheader()
        w.writerows({k:flatten(v) for k,v in r.items()} for r in rows)
    return keys
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--self-test',action='store_true')
    a=parser.parse_args();out=a.out
    if a.self_test:
        assert aid('person','Jacques Balmat')=='person_4feb984708f2ea88'
        assert aid('peak','Monte Bianco')=='peak_cd65c2bf95c8b074'
        assert norm('Gino Soldà')==norm('Gino Solda')
        assert distance(45,10,45,10)==0
        assert compatible({}, {'first':1933,'last':1933})
        print('offline checks OK');return
    now=datetime.now(timezone.utc).isoformat();out.mkdir(parents=True,exist_ok=True)
    seed=read(Path(__file__).with_name('seed-v4.json'));assert len(seed['people'])==272 and len(seed['peaks'])==199
    for kind,ss in [('person',seed['people']),('peak',seed['peaks'])]:assert len({aid(kind,s['name']) for s in ss})==len(ss)
    geo,existing,towns=load_catalog();fetch=Fetcher(out)
    by_qid={p.get('qid'):p for p in existing if p.get('qid')}
    town_index=defaultdict(list)
    for t in towns:
        ids=t.get('sourceIds',{})
        if ids.get('wikidata') and ids.get('wikidataVerifiedBy')=='P635' and ids.get('istat'):town_index[ids['wikidata']].append(t)
    existing_name=defaultdict(set)
    for q,p in by_qid.items():
        existing_name[norm(p['name'])].add(q)
    search_rows=[];errors=[];all_ids=set();candidates={};entity_map={}
    for kind,ss in [('person',seed['people']),('peak',seed['peaks'])]:
        discovery=batch_search(fetch,ss)
        for s in ss:
            ident=aid(kind,s['name']);ids=set(discovery.get(s['name'],[]))
            if s.get('qid'):ids.add(s['qid'])
            if kind=='person':ids.update(existing_name[norm(s['name'])])
            try:
                if not ids:ids.update(r['id'] for r in search(fetch,s['name']))
            except Exception as e:errors.append({'archive_id':ident,'phase':'search','error':str(e)})
            all_ids.update(ids);candidates[ident]=ids
            search_rows.append({'archive_id':ident,'kind':kind,'name':s['name'],'candidateQids':sorted(ids)})
        print(kind,'search attempts',len(ss),flush=True)
    table(out,'search_candidates',search_rows)
    for i in range(0,len(all_ids),35):
        batch=sorted(all_ids)[i:i+35]
        try:entity_map.update(details(fetch,batch))
        except Exception as e:errors.append({'phase':'entity_batch','qids':batch,'error':str(e)})
    save(out/'wikidata_entities.json',entity_map)
    role_ids={q for e in entity_map.values() for q in wd_claim_targets(e,'P106') | wd_claim_targets(e,'P31')}
    roles={}
    for i in range(0,len(role_ids),35):
        batch=sorted(role_ids)[i:i+35]
        try:roles.update(details(fetch,batch))
        except Exception as e:errors.append({'phase':'type_batch','qids':batch,'error':str(e)})
    save(out/'wikidata_roles_types.json',roles)
    profiles={};person_links=[];peak_links=[];reviews=[]
    for s in seed['people']:
        ident=aid('person',s['name']);possible=[]
        for q in sorted(candidates[ident]):
            e=entity_map.get(q,{})
            if 'Q5' not in wd_claim_targets(e,'P31'):continue
            exact=norm(s['name']) in {norm(n) for n in labels(e)}
            compatible_time=compatible(e,s)
            mountain=role_ok(e,roles) or ROLE_RE.search(desc(e))
            if exact and not compatible_time:reviews.append({'archive_id':ident,'qid':q,'reason':'event_date_outside_lifespan'})
            if (exact or q==s.get('qid')) and compatible_time and mountain:possible.append(q)
        if len(possible)!=1:
            reviews.append({'archive_id':ident,'name':s['name'],'reason':'ambiguous_or_no_compatible_person','qids':possible});continue
        q=possible[0];e=entity_map[q]
        p=copy.deepcopy(by_qid.get(q,{'id':'person:'+q,'qid':q,'name':s['name'],'relations':[]}))
        p['quality']={'gate':'G1','seoIndexable':False}
        profiles[q]=p
        person_links.append({'archive_id':ident,'name':s['name'],'qid':q,'cimabeccoId':p['id'],'status':'compatible_identity_candidate','existing_catalog':q in by_qid,'sourceUrl':'https://www.wikidata.org/wiki/'+q,'publication_allowed':False})
    table(out,'person_crosswalk',person_links)
    for s in seed['peaks']:
        ident=aid('peak',s['name']);possible=[]
        for q in sorted(candidates[ident]):
            e=entity_map.get(q,{})
            if not e.get('id') or not coords(e) or 'Q5' in wd_claim_targets(e,'P31'):continue
            typ=desc(e)+' '+' '.join(' '.join(labels(roles.get(t,{}))) for t in wd_claim_targets(e,'P31'))
            if not mount_name(typ):continue
            exact=norm(s['name']) in {norm(n) for n in labels(e)}
            if exact or q==s.get('qid'):possible.append(peak_result(e,s,geo))
        if len(possible)!=1:reviews.append({'archive_id':ident,'name':s['name'],'reason':'ambiguous_or_no_compatible_peak','qids':[p['qid'] for p in possible]})
        for p in possible:
            if len(possible)>1:p['status']='ambiguous_peak_review'
            peak_links.append(p)
    table(out,'peak_crosswalk',peak_links)
    try:
        er=enrich_profiles(profiles,entity_map,getter=fetch,checked_at=now)
        errors.extend({'phase':'canonical_enrichment','error':str(x)} for x in er.get('errors',[]))
    except Exception as e:errors.append({'phase':'canonical_enrichment','error':str(e)})
    place_ids={q for p in profiles.values() for q in p.get('birthPlaceQids',[])}
    places={}
    for i in range(0,len(place_ids),35):
        batch=sorted(place_ids)[i:i+35]
        try:places.update(details(fetch,batch))
        except Exception as e:errors.append({'phase':'birthplace_batch','qids':batch,'error':str(e)})
    save(out/'birthplace_entities.json',places)
    births=[];media=[];download_count=0;binary_bytes=0
    for q,p in profiles.items():
        p['publication_allowed']=False
        p['editorialStatus']='archive_candidate'
        try:wiki_fallback(fetch,entity_map[q],p,now)
        except Exception as e:errors.append({'qid':q,'phase':'wiki_fallback','error':str(e)})
        for place in sorted(wd_claim_targets(entity_map[q],'P19')):
            t=town_index.get(place,[])
            births.append({'personQid':q,'birthPlaceQid':place,'birthPlaceNames':sorted(labels(places.get(place,{}))),'municipalityId':t[0]['id'] if len(t)==1 else None,'status':'exact_qid_P635_candidate' if len(t)==1 else 'needs_place_reconciliation','sourceUrl':'https://www.wikidata.org/wiki/'+q,'publication_allowed':False})
        for m in p.get('media',[]):
            rec={'personQid':q,**m,'publication_allowed':False,'portraitReviewRequired':True}
            if 'Angelo_Dibona.jpg' in str(m.get('sourceUrl','')):rec['portraitCandidate']=False;rec['reason']='monument_not_portrait'
            url=m.get('url','')
            host=urlsplit(url).hostname
            if rec.get('portraitCandidate') and rec.get('subjectVerified') and rec.get('reuseAllowed') and rec.get('author') and rec.get('licence') and host in ('upload.wikimedia.org','thumb.wikimedia.org') and url.startswith('https://') and binary_bytes<250_000_000:
                try:
                    with urlopen(Request(url,headers={'User-Agent':UA}),timeout=30) as f:
                        typ=f.headers.get_content_type()
                        if typ not in ('image/jpeg','image/png','image/webp'):raise ValueError('unsupported image '+typ)
                        blob=f.read(8_000_001)
                    if len(blob)>8_000_000:raise ValueError('image exceeds 8 MB')
                    ext={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}[typ];sha=hashlib.sha256(blob).hexdigest()
                    dest=out/'media'/f'{q}-{sha[:16]}{ext}';dest.parent.mkdir(exist_ok=True);dest.write_bytes(blob)
                    rec['archiveFile']=str(dest.relative_to(out));rec['sha256']=sha;rec['bytes']=len(blob);download_count+=1;binary_bytes+=len(blob);time.sleep(.18)
                except Exception as e:errors.append({'qid':q,'phase':'media_download','error':str(e)})
            media.append(rec)
        save(out/'profiles'/f'{q}.json',p)
    rows=list(profiles.values())
    tables={'profiles':rows,'person_crosswalk':person_links,'peak_crosswalk':peak_links,'birthplace_crosswalk':births,'media_manifest':media,'review_queue':reviews,'errors':errors+fetch.failures,'search_candidates':search_rows}
    con=sqlite3.connect(out/'enrichment.sqlite')
    for name,data in tables.items():
        keys=table(out,name,data)
        con.execute(f'DROP TABLE IF EXISTS {name}')
        con.execute(f'CREATE TABLE {name} ('+','.join('"'+k.replace('"','""')+'" TEXT' for k in keys)+')')
        con.executemany(f'INSERT INTO {name} VALUES ('+','.join('?' for _ in keys)+')',[[json.dumps(r.get(k),ensure_ascii=False) if isinstance(r.get(k),(list,dict)) else r.get(k) for k in keys] for r in data])
    assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok';con.commit();con.close()
    report={'generatedAt':now,'peopleRequested':len(seed['people']),'peaksRequested':len(seed['peaks']),'catalogPeaks':len(geo),'catalogPeople':len(existing),'personIdentityCandidates':len(person_links),'uniqueProfiles':len(rows),'biographies':sum(bool(p.get('biography')) for p in rows),'birthDates':sum(bool(p.get('birthDate')) for p in rows),'deathDates':sum(bool(p.get('deathDate')) for p in rows),'birthplaces':len(births),'municipalityCandidates':sum(bool(b['municipalityId']) for b in births),'mediaReferences':len(media),'downloadedImages':download_count,'imageBytes':binary_bytes,'peakStatuses':dict(Counter(p['status'] for p in peak_links)),'reviewRows':len(reviews),'errors':len(errors)+len(fetch.failures),'publicationAllowed':0,'status':'partial' if errors or fetch.failures or reviews else 'complete_candidates_only'}
    save(out/'report.json',report);print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
    if not entity_map:raise SystemExit('No live Wikidata entities retrieved; archive is incomplete. See FETCH FAIL messages and errors.json.')
if __name__=='__main__':main()
