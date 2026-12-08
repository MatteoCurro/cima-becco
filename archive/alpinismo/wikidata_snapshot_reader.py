#!/usr/bin/env python3
"""Reusable, bounded read-only Wikidata SPARQL snapshot reader.
Stores actual result bindings, endpoint, retrieval date; never synthesizes raw Wikibase statements."""
import json, hashlib, re, time
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError
ENDPOINTS=('https://query-next.wikidata.org/sparql','https://qlever.dev/api/wikidata')
PREFIX="""PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX p: <http://www.wikidata.org/prop/>
PREFIX psv: <http://www.wikidata.org/prop/statement/value/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX schema: <http://schema.org/>
"""
QID=re.compile(r'^Q[1-9]\d*$')
def qid(s):return isinstance(s,str) and bool(QID.fullmatch(s))
def entity(uri):
    s=str(uri or '').rsplit('/',1)[-1]
    return s if qid(s) else None
def chunks(xs,n):
    xs=list(xs)
    for i in range(0,len(xs),n):yield xs[i:i+n]
def now():return datetime.now(timezone.utc).isoformat()
def qvalues(ids):return ' '.join('wd:'+x for x in ids if qid(x))
class SnapshotReader:
    def __init__(self,out,ua,budget=120):
        self.out=Path(out);self.out.mkdir(parents=True,exist_ok=True)
        self.ua=ua;self.budget=budget;self.requests=0;self.cache_hits=0;self.errors=[];self.stopped={};self.selected=None;self.sources={}
    def request(self,endpoint,query):
        key=hashlib.sha256((endpoint+'\n'+query).encode()).hexdigest()
        file=self.out/(key+'.json')
        if file.exists():
            self.cache_hits+=1;return json.loads(file.read_text())
        if endpoint in self.stopped:raise RuntimeError('endpoint unavailable this run')
        if self.requests>=self.budget:raise RuntimeError('request budget reached')
        self.requests+=1
        url=endpoint+'?'+urlencode({'query':query,'format':'json'})
        try:
            with urlopen(Request(url,headers={'User-Agent':self.ua,'Accept':'application/sparql-results+json'}),timeout=45) as f:
                data=json.load(f)
            if 'results' not in data:raise ValueError('not SPARQL SELECT JSON')
            record={'endpoint':endpoint,'retrievedAt':now(),'queryHash':key,'query':query,'bindings':data['results']['bindings']}
            file.write_text(json.dumps(record,ensure_ascii=False),encoding='utf-8')
            time.sleep(.8);return record
        except Exception as e:
            error={'endpoint':endpoint,'queryHash':key,'error':str(e)[:250]}
            if isinstance(e,HTTPError):
                error['httpStatus']=e.code;error['retryAfter']=e.headers.get('Retry-After')
                if e.code in (403,429,503):
                    self.stopped[endpoint]=error
            self.errors.append(error);raise
    def select(self,body):
        # One primary per run; independent snapshot fallback only when primary
        # is unavailable, not a way to increase its quotas. Explicit throttle
        # terminates this run's network queries rather than switching on 429.
        query=PREFIX+body
        endpoints=[self.selected] if self.selected else list(ENDPOINTS)
        for endpoint in endpoints:
            if not endpoint:continue
            try:
                r=self.request(endpoint,query);self.selected=endpoint
                self.sources[r['queryHash']]={'endpoint':r['endpoint'],'retrievedAt':r['retrievedAt']}
                return r
            except Exception:
                if endpoint in self.stopped:return None
                if self.selected: return None
        return None
    def probe(self):
        r=self.select('SELECT ?item WHERE { VALUES ?item { wd:Q5 } ?item rdfs:label "human"@en. } LIMIT 1')
        return bool(r and r['bindings'])
def val(row,k):return row.get(k,{}).get('value')
def discover(reader,names,unprocessed):
    result=[]
    # 20 names * 4 language tags; one indexed lookup per group.
    for batch in chunks(sorted(set(names)),20):
        values=' '.join(json.dumps(n,ensure_ascii=False)+'@'+lang for n in batch for lang in ('it','en','fr','de'))
        query='SELECT DISTINCT ?name ?item WHERE { VALUES ?name { '+values+' } { ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name } ?item wdt:P31 wd:Q5. }'
        r=reader.select(query)
        if r is None:unprocessed.extend(batch);continue
        for b in r['bindings']:
            q=entity(val(b,'item'));n=val(b,'name')
            if q and n:result.append({'name':n,'qid':q,'sourceUrl':'https://www.wikidata.org/wiki/'+q,'queryHash':r['queryHash'],'endpoint':r['endpoint'],'retrievedAt':r['retrievedAt'],'licence':'CC0'})
    return result
# Direct claims are best-rank projections; not full Wikibase JSON. Dates use
# statement time precision and do not manufacture 1 January.
PROPS=['P31','P106','P19','P20','P27','P463','P166','P800','P742','P18','P1566','P625','P2044','P2660','P2659','P4552','P3137','P138','P361','P17']
def collect(reader,ids,unprocessed):
    result=[]
    for batch in chunks(sorted(set(ids)),55):
        props=' '.join('wdt:'+p for p in PROPS)
        query='SELECT DISTINCT ?item ?prop ?value WHERE { VALUES ?item { '+qvalues(batch)+' } VALUES ?prop { '+props+' } ?item ?prop ?value. }'
        r=reader.select(query)
        if r is None:unprocessed.extend({'qid':q,'section':'direct_claims'} for q in batch);continue
        result.extend({'qid':entity(val(b,'item')),'property':str(val(b,'prop')).rsplit('/',1)[-1],'value':b['value'],'queryHash':r['queryHash'],'endpoint':r['endpoint'],'retrievedAt':r['retrievedAt'],'licence':'CC0'} for b in r['bindings'] if entity(val(b,'item')) and 'value' in b)
    return result
def text_data(reader,ids,unprocessed):
    result=[]
    for batch in chunks(sorted(set(ids)),55):
        query='SELECT DISTINCT ?item ?prop ?value WHERE { VALUES ?item { '+qvalues(batch)+' } VALUES ?prop { rdfs:label skos:altLabel schema:description } ?item ?prop ?value. FILTER(LANG(?value) IN ("it","en","fr","de")) }'
        r=reader.select(query)
        if r is None:unprocessed.extend({'qid':q,'section':'labels_aliases_descriptions'} for q in batch);continue
        result.extend({'qid':entity(val(b,'item')),'property':val(b,'prop'),'value':b['value'],'queryHash':r['queryHash'],'endpoint':r['endpoint'],'retrievedAt':r['retrievedAt'],'licence':'CC0'} for b in r['bindings'] if entity(val(b,'item')) and 'value' in b)
    return result
def dates(reader,ids,unprocessed):
    result=[]
    for batch in chunks(sorted(set(ids)),70):
        query='SELECT DISTINCT ?item ?prop ?time ?precision ?calendar WHERE { VALUES ?item { '+qvalues(batch)+' } VALUES (?prop ?node ?vp) { (wd:P569 p:P569 psv:P569) (wd:P570 p:P570 psv:P570) } ?item ?node ?statement. ?statement a wikibase:BestRank; ?vp ?v. ?v wikibase:timeValue ?time; wikibase:timePrecision ?precision; wikibase:timeCalendarModel ?calendar. }'
        r=reader.select(query)
        if r is None:unprocessed.extend({'qid':q,'section':'precise_dates'} for q in batch);continue
        for b in r['bindings']:
            if entity(val(b,'item')):
                result.append({'qid':entity(val(b,'item')),'property':str(val(b,'prop')).rsplit('/',1)[-1],'value':b['time'],'precision':val(b,'precision'),'calendar':val(b,'calendar'),'queryHash':r['queryHash'],'endpoint':r['endpoint'],'retrievedAt':r['retrievedAt'],'licence':'CC0'})
    return result
