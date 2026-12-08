#!/usr/bin/env python3
"""Targeted summit/biographical enrichment for the private editorial preview.
No source archive mutation, no arbitrary image search, no proximity-only identity.
All network requests are bounded and respect endpoint rate limits.
"""
import json, hashlib, re, time, html, math
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlencode, urlsplit, quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError

UA='CimaBeccoEditorialPreview/0.8 (https://www.cimabecco.it/; historical mountaineering catalogue)'
WD='https://www.wikidata.org/w/api.php'
COMMONS='https://commons.wikimedia.org/w/api.php'
def chunks(seq,n):
    seq=list(seq)
    for i in range(0,len(seq),n):yield seq[i:i+n]
def qid(s):return isinstance(s,str) and bool(re.fullmatch(r'Q[1-9]\d*',s))
def plain(s):return html.unescape(re.sub(r'<[^>]+>',' ',str(s or ''))).strip()
def claims(entity,prop):
    return [s.get('mainsnak',{}).get('datavalue',{}).get('value') for s in entity.get('claims',{}).get(prop,[]) if s.get('rank')!='deprecated' and s.get('mainsnak',{}).get('snaktype')=='value']
def namekeys(entity,norm):
    return {norm(x.get('value')) for x in entity.get('labels',{}).values()}|{norm(x.get('value')) for xs in entity.get('aliases',{}).values() for x in xs}
def filekey(s):return plain(s).removeprefix('File:').replace('_',' ').strip().casefold()
def trusted_binary(u):
    p=urlsplit(u or '')
    return p.scheme=='https' and p.hostname=='upload.wikimedia.org'
def licence_ok(s):
    return bool(re.fullmatch(r'(?:CC BY(?:-SA)? [1-4]\.0(?: [A-Z]{2})?|CC0(?: 1\.0)?|Public domain|PDM(?: 1\.0)?)',s,re.I))
def file_title(v):
    if not isinstance(v,str) or not v.strip() or '|' in v:return None
    return 'File:'+v.removeprefix('File:').replace('_',' ')
class Fetch:
    def __init__(self,root):
        self.root=root;self.root.mkdir(parents=True,exist_ok=True)
        self.count=Counter();self.errors=[];self.stopped=set()
    def get(self,endpoint,params):
        key=hashlib.sha256((endpoint+'?'+urlencode(params)).encode()).hexdigest()
        f=self.root/(key+'.json');host=urlsplit(endpoint).hostname
        if f.exists():
            self.count['cache_hit']+=1;return json.loads(f.read_text())
        if host in self.stopped or self.count['api_requests']>=65:return {}
        self.count['api_requests']+=1
        try:
            with urlopen(Request(endpoint+'?'+urlencode(params),headers={'User-Agent':UA,'Accept':'application/json'}),timeout=15) as response:
                data=json.load(response)
            if 'error' in data:
                if data['error'].get('code') in ('maxlag','ratelimited','readonly'):self.stopped.add(host)
                raise ValueError(str(data['error'])[:200])
            f.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
            time.sleep(.45)
            return data
        except Exception as e:
            if isinstance(e,HTTPError) and e.code in (403,429,503):self.stopped.add(host)
            self.errors.append({'host':host,'error':str(e)[:200]})
            return {}
    def download(self,u,out):
        if not trusted_binary(u) or self.count['download_requests']>=100 or 'upload.wikimedia.org' in self.stopped:return None
        self.count['download_requests']+=1
        try:
            with urlopen(Request(u,headers={'User-Agent':UA}),timeout=12) as response:
                if not trusted_binary(response.geturl()):return None
                typ=response.headers.get_content_type()
                ext={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}.get(typ)
                data=response.read(2500001)
            if not ext or not 1000<len(data)<=2500000:return None
            if (ext=='.jpg' and not data.startswith(b'\xff\xd8')) or (ext=='.png' and not data.startswith(b'\x89PNG')) or (ext=='.webp' and not (data.startswith(b'RIFF') and data[8:12]==b'WEBP')):return None
            name=hashlib.sha256(data).hexdigest()+ext
            dest=out/'media'/name;dest.parent.mkdir(exist_ok=True)
            if not dest.exists():dest.write_bytes(data)
            self.count['downloaded']+=1
            return 'media/'+name
        except Exception as e:
            if isinstance(e,HTTPError) and e.code in (403,429,503):self.stopped.add('upload.wikimedia.org')
            self.errors.append({'host':'upload.wikimedia.org','error':str(e)[:200]})
            return None

def enrich(cat, matches, ids, entities, idx, out, registry, route_assoc, norm, point, distance, load, save):
    f=Fetch(registry/'media-source-cache-v8')
    targets=Counter();qid_candidates=defaultdict(set)
    for eid,rels in matches.items():
        for r in rels:
            a=cat.get(r['atlasId'],{})
            q=ids[eid].get('wikidata')
            if a.get('kind')=='summit' and r.get('status')!='name_only_review' and qid(q):
                qid_candidates[a['id']].add(q)
    # First enrich the specific mountains appearing in biographically useful dossiers.
    for p in idx['people']:
        if p['status']!='priority_editorial_preview':continue
        d=load(out/p['file'])
        for event in d.get('events',[]):
            subjects=[event['subjectId']]+[r['to_id'] for r in route_assoc[event['subjectId']]]
            for eid in subjects:
                for r in matches.get(eid,[]):
                    if r.get('status')!='name_only_review' and cat.get(r['atlasId'],{}).get('kind')=='summit':
                        targets[r['atlasId']]+=1
    order=[i for i,n in targets.most_common(160)]
    counts=Counter({'target_summits':len(order),'existing_photos':sum(bool(cat[i].get('photo')) for i in order)})
    # Existing verified QIDs take precedence. For inventory peaks only accept
    # archived QID candidates if a fresh source agrees by identifier or name+coordinate.
    pending=[i for i in order if not cat[i].get('photo')]
    allq=set()
    for i in pending:
        q=cat[i]['sourceIds'].get('wikidata')
        if qid(q):qid_candidates[i].add(q)
        allq.update(qid_candidates[i])
    wd={}
    for b in chunks(sorted(allq),35):
        d=f.get(WD,{'action':'wbgetentities','ids':'|'.join(b),'props':'claims|labels|aliases','languages':'it|en|de|fr','format':'json','maxlag':5})
        wd.update(d.get('entities',{}))
    candidates={}
    for i in pending:
        a=cat[i];good=[]
        for q in sorted(qid_candidates[i]):
            e=wd.get(q,{})
            positions=[point(v) for v in claims(e,'P625') if isinstance(v,dict) and str(v.get('globe','')).endswith('/Q2')]
            if not any(p and distance(p,a['point'])<=.8 for p in positions):continue
            gn=str(a['sourceIds'].get('geonames',''))
            ident=gn and gn in {str(x) for x in claims(e,'P1566')}
            if not (ident or norm(a['name']) in namekeys(e,norm)):continue
            files=[file_title(x) for x in claims(e,'P18')];files=[x for x in files if x]
            if files:good.append((q,files[0]))
        if len(good)==1:
            q,filename=good[0];candidates[i]={'qid':q,'file':filename,'method':'Wikidata P18 + source identity and coordinate','identitySource':'https://www.wikidata.org/wiki/'+q}
    # Independent title/coordinate/identity check against encyclopedic pages.
    # No guessing based on a photo filename or a nearby geographical point.
    for lang in ('it','de','fr','en'):
        missing=[i for i in pending if i not in candidates]
        if not missing:break
        names=defaultdict(list)
        for i in missing:names[cat[i]['name']].append(i)
        for b in chunks(names,20):
            d=f.get('https://'+lang+'.wikipedia.org/w/api.php',{'action':'query','format':'json','formatversion':2,'prop':'coordinates|pageprops|pageimages','ppprop':'wikibase_item|disambiguation','coprimary':'primary','piprop':'name','pilicense':'free','redirects':1,'titles':'|'.join(b),'maxlag':5}).get('query',{})
            for page in d.get('pages',[]):
                title=page.get('title','');props=page.get('pageprops',{});q=props.get('wikibase_item')
                if not qid(q) or 'disambiguation' in props or not page.get('pageimage'):continue
                for n in b:
                    if norm(re.sub(r'\s*\([^)]*\)$','',title))!=norm(n):continue
                    for i in names[n]:
                        a=cat[i]
                        if i in candidates:continue
                        if not any(isinstance(c,dict) and point({'lat':c.get('lat'),'lng':c.get('lon')}) and distance(point({'lat':c.get('lat'),'lng':c.get('lon')}),a['point'])<=.5 for c in page.get('coordinates',[])):continue
                        if qid_candidates[i] and q not in qid_candidates[i]:continue
                        file=file_title(page['pageimage'])
                        if file:candidates[i]={'qid':q,'file':file,'method':'Wikipedia exact title + coordinate + free page image','identitySource':'https://'+lang+'.wikipedia.org/wiki/'+quote(title.replace(' ','_'),safe='')}
    counts['identity_matched_image_candidates']=len(candidates)
    byfile=defaultdict(list)
    for i,m in candidates.items():byfile[m['file']].append(i)
    for batch in chunks(byfile,15):
        d=f.get(COMMONS,{'action':'query','format':'json','formatversion':2,'prop':'imageinfo','iiprop':'url|extmetadata|mime','iiurlwidth':720,'iiextmetadatafilter':'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|AttributionRequired','redirects':1,'titles':'|'.join(batch),'maxlag':5}).get('query',{})
        for page in d.get('pages',[]):
            if page.get('missing') or page.get('imagerepository') not in ('local',None):continue
            ii=next(iter(page.get('imageinfo',[])),{})
            if ii.get('mime') not in ('image/jpeg','image/png','image/webp'):continue
            meta=ii.get('extmetadata',{})
            val=lambda k:plain(meta.get(k,{}).get('value'))
            author=val('Artist') or val('Credit');licence=val('LicenseShortName');licence_url=val('LicenseUrl');src=ii.get('descriptionurl')
            if not author or not licence_ok(licence) or not src or urlsplit(src).hostname!='commons.wikimedia.org':continue
            if not licence_url and not licence.lower().startswith(('public domain','pdm')):continue
            # Exclude non-photographic or ambiguous file subjects conservatively.
            text=(page.get('title','')+' '+val('ImageDescription')).casefold()
            if any(x in text for x in ('map of','locator map','coat of arms','logo','statue','monument','carte de','landkarte','stemma','topographic map')):continue
            for title in batch:
                if filekey(title)!=filekey(page.get('title','')):continue
                for i in byfile[title]:
                    if cat[i].get('photo'):continue
                    local=f.download(ii.get('thumburl') or ii.get('url'),out)
                    if not local:continue
                    a=cat[i];m=candidates[i]
                    a['photo']={'url':local,'sourceUrl':src,'author':author,'licence':licence,'licenceUrl':licence_url,'kind':'territory','subject':a['name'],'caption':'Immagine di contesto della montagna associata dalla fonte. Soggetto da verificare editorialmente.','identitySource':m['identitySource'],'subjectMethod':m['method'],'subjectReviewRequired':True,'qid':m['qid']}
                    counts['new_local_summit_images']+=1
    # Reuse known personal Wikidata IDs; do not identify people by name.
    people=[p for p in idx['people'] if p.get('qid') and qid(p['qid']) and p['status']=='priority_editorial_preview']
    persons={}
    for b in chunks([p['qid'] for p in people],35):
        d=f.get(WD,{'action':'wbgetentities','ids':'|'.join(b),'props':'claims','format':'json','maxlag':5})
        persons.update(d.get('entities',{}))
    births={}
    for p in people:
        e=persons.get(p['qid'],{})
        if not any(isinstance(x,dict) and x.get('id')=='Q5' for x in claims(e,'P31')):continue
        places={x['id'] for x in claims(e,'P19') if isinstance(x,dict) and qid(x.get('id'))}
        if len(places)==1:births[p['id']]=next(iter(places))
    place_data={}
    for b in chunks(sorted(set(births.values())),35):
        d=f.get(WD,{'action':'wbgetentities','ids':'|'.join(b),'props':'labels','languages':'it|en|fr|de','format':'json','maxlag':5})
        place_data.update(d.get('entities',{}))
    birth_labels={}
    for i,q in births.items():
        name=next((place_data.get(q,{}).get('labels',{}).get(l,{}).get('value') for l in ('it','en','fr','de') if place_data.get(q,{}).get('labels',{}).get(l,{}).get('value')),None)
        if name:birth_labels[i]={'qid':q,'name':name,'sourceUrl':'https://www.wikidata.org/wiki/'+next(p['qid'] for p in people if p['id']==i),'href':'https://www.wikidata.org/wiki/'+q,'external':True}
    counts['birthplace_labels']=len(birth_labels)
    report={'coverage':dict(counts),'requests':dict(f.count),'errors':f.errors,'stoppedHosts':sorted(f.stopped),'candidates':candidates,'publicationAllowed':False}
    save(registry/'media-enrichment-v8.json',report)
    print('V8 media enrichment: '+json.dumps({k:v for k,v in report.items() if k not in ('candidates','errors')},ensure_ascii=False),flush=True)
    return birth_labels,report
