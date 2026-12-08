#!/usr/bin/env python3
"""Editorial adapter V6. Source-specific coordinate normalization; original archive untouched."""
import argparse, json, sqlite3, re, math, unicodedata, shutil, hashlib
from pathlib import Path
from collections import defaultdict, Counter
from urllib.parse import quote, urlsplit
from build_alpinism_preview_v4 import load, save, js, rows, url
BASE='https://www.cimabecco.it/'
def norm(s):
    return ' '.join(re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode().lower()).split())
def point(p):
    if isinstance(p,list) and len(p)>=2: p={'lng':p[0],'lat':p[1]}
    if isinstance(p,dict) and p.get('type')=='Point':return point(p.get('coordinates'))
    if isinstance(p,dict):
        lat=p.get('lat',p.get('latitude'));lon=p.get('lng',p.get('lon',p.get('longitude')))
        if type(lat) in (float,int) and type(lon) in (float,int) and math.isfinite(lat) and math.isfinite(lon) and -90<=lat<=90 and -180<=lon<=180:return {'lat':lat,'lng':lon}
    if isinstance(p,str):
        m=re.fullmatch(r'Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)',p,re.I)
        if m:return point([float(m[1]),float(m[2])])
    return None
def c2c_archive_point(v):
    # collect_specialist_sources.lonlat() explicitly returns [latitude, longitude]
    # AFTER converting the upstream EPSG:3857 geometry. This is NOT GeoJSON.
    if isinstance(v,list) and len(v)>=2:
        return point({'lat':v[0],'lng':v[1]})
    return point(v)
def in_collection_bounds(p):
    # Diagnostic bounding rectangle only, not a country/municipality assertion.
    return bool(p and 41<=p['lat']<=49 and 5<=p['lng']<=17)
assert c2c_archive_point([46.62,12.30])=={'lat':46.62,'lng':12.30}
assert point({'type':'Point','coordinates':[12.30,46.62]})=={'lat':46.62,'lng':12.30}
def distance(a,b):
    return 111.195*math.hypot(a['lat']-b['lat'],(a['lng']-b['lng'])*math.cos(math.radians((a['lat']+b['lat'])/2)))
def unique(rr):return list({js(r):r for r in rr}.values())
def strings(v):
    if isinstance(v,str):return [v]
    if isinstance(v,list):return [s for x in v for s in strings(x)]
    if isinstance(v,dict):return [str(v[k]) for k in ('name','label','value','title') if isinstance(v.get(k),str)]
    return []
def safe_photo(m,subject,kind):
    if not isinstance(m,dict) or not m.get('subjectVerified') or not m.get('reuseAllowed') or not m.get('author') or not m.get('licence') or not url(m.get('sourceUrl')) or not url(m.get('url')) or m.get('kind') not in ('photo','image'):return None
    if m.get('symbolType'):return None
    return {'url':m['url'],'sourceUrl':m['sourceUrl'],'author':m['author'],'licence':m['licence'],'subject':subject,'kind':kind,'caption':m.get('caption') or subject}
def load_catalog(root):
    cat={};byq=defaultdict(set);names=defaultdict(set);gn={}
    for filename,kind,section in [('summits-v1.json','summit','cime'),('municipalities-v1.json','municipality','comuni'),('settlements-v1.json','settlement','borghi'),('refuges-v1.json','refuge','rifugi'),('shelters-v1.json','bivouac','bivacchi')]:
        p=root/'atlas'/filename
        if not p.exists():continue
        for r in load(p).get('entities',[]):
            q=r.get('quality',{});ids=r.get('sourceIds') or {};pt=point((r.get('geo') or {}).get('point'))
            if not pt or not r.get('id') or not r.get('slug') or q.get('gate') not in ('G1','G2'):continue
            n=r.get('displayName') or r.get('name')
            if not n:continue
            slug=r['slug']
            if kind in ('refuge','bivouac'):
                tok=str(ids.get('cai',''))
                if tok.isdigit():slug=norm(r.get('name') or n).replace(' ','-')[:73].rstrip('-')+'-cai-'+tok
            # Only actual G2 permalink or known existing CAI slug/hash.
            if q.get('gate')=='G2' and q.get('seoIndexable') is True:href=BASE+section+'/'+quote(slug,safe='-')+'/'
            elif kind in ('refuge','bivouac'):href=BASE+'#'+section+'/'+quote(r['slug'],safe='-')
            else:href=None
            a=r.get('administrativeHierarchy') or {}
            photo=next((x for m in r.get('media',[]) if (x:=safe_photo(m,n,'territory'))),None)
            rec={'id':r['id'],'name':n,'kind':kind,'point':pt,'href':href,'qualityGate':q.get('gate'),'photo':photo,'region':a.get('region'),'province':a.get('province'),'country':a.get('countryCode') or a.get('country'),'sourceIds':ids}
            if kind=='summit':
                rec['canonicalSlug']=slug if href else None
                rec['legacySlug']=next((x for x in r.get('slugAliases',[]) if isinstance(x,str) and re.fullmatch(r'gn\d+-m?\d+xm?\d+',x)),None)
                el=(r.get('facts') or {}).get('elevationM',{}).get('value')
                if isinstance(el,(float,int)):rec['elevation']=el
            cat[rec['id']]=rec
            for s in [n,r.get('name')]+strings(r.get('aliases'))+strings(r.get('localNames'))+strings((r.get('facts') or {}).get('aliases',{}).get('value')):
                if norm(s):names[(kind,norm(s))].add(rec['id'])
            if ids.get('wikidata'):byq[ids['wikidata']].add(rec['id'])
            if kind=='summit' and ids.get('geonames'):gn[str(ids['geonames'])]=rec['id']
    # Full existing peak inventory, not just 86 G2 editorial profiles.
    pindex=load(root/'peaks/index.json');size=pindex['tile']
    for cell,count in pindex['cells'].items():
        if not count:continue
        for r in load(root/'peaks'/ (cell+'.json')):
            g,n,lat,lng,ele,method,country,ft=r
            g=str(g)
            if g in gn:continue
            ident='gn'+g;south=math.floor(lat/size)*size;west=math.floor(lng/size)*size
            tok=lambda v:'m'+str(-v) if v<0 else str(v)
            slug='gn'+g+'-'+tok(south)+'x'+tok(west)
            # Existing map detail route, no invented static SEO page.
            rec={'id':ident,'name':n,'kind':'summit','point':{'lat':lat,'lng':lng},'href':BASE+'#venue/'+slug,'legacySlug':slug,'qualityGate':'inventory','photo':None,'country':country,'sourceIds':{'geonames':g},'elevation':ele,'featureCode':ft}
            cat[ident]=rec;gn[g]=ident;names[('summit',norm(n))].add(ident)
    # The existing peak catalogue already has an attributed photo registry.
    # Reuse only the exact GeoNames slug, and never replace a better G2 photo.
    registry=root/'peaks/photos.json'
    if registry.is_file():
        byslug=load(registry).get('photos',{})
        for a in cat.values():
            if a['kind']!='summit' or a.get('photo') or not a.get('legacySlug'):continue
            v=byslug.get(a['legacySlug'])
            if not isinstance(v,list) or len(v)<4:continue
            u,source,author,licence=v[:4]
            if not all(isinstance(x,str) and x.strip() for x in (u,source,author,licence)):continue
            if not url(u) or not url(source) or not re.match(r'^(CC BY|CC0|Public domain)',licence,re.I):continue
            a['photo']={'url':u,'sourceUrl':source,'author':author,'licence':licence,'kind':'territory','subject':a['name'],'caption':'Foto già associata alla cima nel catalogo Cima Becco','subjectReviewRequired':True}
    return cat,byq,names,gn
def main():
    a=argparse.ArgumentParser()
    for x in ('archive','out','registry','data'):a.add_argument('--'+x,type=Path,required=True)
    args=a.parse_args();out=args.out;src=args.archive
    idx=load(out/'index.json')
    c=sqlite3.connect('file:'+str((src/'alpinismo-reconciled.sqlite').resolve())+'?mode=ro',uri=True);c.row_factory=sqlite3.Row
    cat,byq,names,gn=load_catalog(args.data)
    entities={r['id']:r for r in rows(c,'SELECT id,kind,name FROM entities')}
    ids=defaultdict(dict);aliases=defaultdict(set);facts=defaultdict(lambda:defaultdict(list));snap=defaultdict(lambda:defaultdict(list))
    for r in rows(c,'SELECT * FROM identifiers'):ids[r['entity_id']][r['scheme']]=r['value']
    for r in rows(c,'SELECT entity_id,name FROM aliases'):aliases[r['entity_id']].add(r['name'])
    coordinate_audit=Counter()
    for r in rows(c,"SELECT f.entity_id,f.field,f.value_json,s.provider FROM facts f JOIN sources s ON s.id=f.source_id WHERE f.field IN ('coordinates','waypointType','P625','P1566','birth_place','birth_date','death_date')"):
        v=json.loads(r['value_json'])
        if r['field']=='coordinates' and r['provider']=='camptocamp':
            # Convert only the documented archive representation; never swap
            # Wikidata or ordinary GeoJSON coordinates by geographic guessing.
            p=c2c_archive_point(v)
            k=entities[r['entity_id']]['kind']
            coordinate_audit[k+'_c2c_facts']+=1
            coordinate_audit[k+'_v5_in_bounds']+=int(in_collection_bounds(point(v)))
            coordinate_audit[k+'_v6_in_bounds']+=int(in_collection_bounds(p))
            coordinate_audit[k+'_array_latlon']+=int(isinstance(v,list) and p is not None)
            if p:facts[r['entity_id']]['coordinates'].append(p)
        else:
            facts[r['entity_id']][r['field']].append(v)
    for r in rows(c,"SELECT qid,property,value_json FROM snapshot_claims WHERE property IN ('P625','P1566','P19','P138')"):
        v=json.loads(r['value_json']);snap[r['qid']][r['property']].append(v.get('value') if isinstance(v,dict) else v)
    prior=defaultdict(list)
    for r in rows(c,"SELECT entity_id,target_id,status FROM crosswalk WHERE target_scheme='atlas'"):
        prior[r['entity_id']].append(r)
    route_assoc=defaultdict(list)
    for r in rows(c,"SELECT r.from_id,r.to_id,r.type,r.status,r.evidence_id,s.url source_url FROM relations r JOIN sources s ON s.id=r.source_id WHERE r.type IN ('associated_waypoint','main_waypoint_source_candidate','associated_peak_candidate')"):
        route_assoc[r['from_id']].append(r)
    def geo(i):
        for v in facts[i]['coordinates']+facts[i]['P625']+snap[ids[i].get('wikidata')]['P625']:
            if p:=point(v):return p
        return None
    def target(i,method,typ='same_identity',km=None):
        d=cat[i]
        return {'atlasId':i,'type':typ,'status':method,'target':{k:d.get(k) for k in ('id','name','kind','href','point','qualityGate','region','province','country')},'distanceKm':round(km,2) if km is not None else None}
    def match(i):
        e=entities[i];k=e['kind'];p=geo(i);q=ids[i].get('wikidata')
        if k=='peak':kind='summit'
        elif k=='waypoint':
            ts=set(str(v) for v in facts[i]['waypointType'])
            opts={'summit':'summit','hut':'refuge','bivouac':'bivouac','locality':'settlement','village':'settlement'}
            kinds={opts[v] for v in ts if v in opts}
            if len(kinds)!=1:return []
            kind=next(iter(kinds))
        else:return []
        matches=[a for a in byq.get(q,set()) if cat[a]['kind']==kind]
        if len(matches)==1 and (not p or distance(p,cat[matches[0]]['point'])<=2):
            return [target(matches[0],'exact_atlas_qid_candidate')]
        if kind=='summit':
            gg=set(str(v) for v in snap[q]['P1566']+facts[i]['P1566'])
            if ids[i].get('geonames'):gg.add(ids[i]['geonames'])
            good={gn[v] for v in gg if v in gn and p and distance(p,cat[gn[v]]['point'])<=.5 and cat[gn[v]].get('featureCode') not in ('MTS','HLLS')}
            if len(good)==1:return [target(next(iter(good)),'source_identifier_coordinate_candidate')]
            for r in prior[i]:
                g=re.fullmatch(r'gn(\d+)(?:-.*)?',r['target_id'])
                a=gn.get(g[1]) if g else r['target_id'] if r['target_id'] in cat else None
                if a and r['status'] in ('id_coordinate_candidate','identity_verified') and cat[a]['kind']==kind and (not p or distance(p,cat[a]['point'])<=.5):
                    good.add(a)
            if len(good)==1:return [target(next(iter(good)),'prior_identifier_coordinate_candidate')]
        nset={norm(s) for s in {e['name']}|aliases[i] if len(norm(s))>=3}
        matches=set().union(*(names.get((kind,n),set()) for n in nset)) if nset else set()
        if p:
            close=[a for a in matches if distance(p,cat[a]['point'])<=(.8 if kind=='summit' else .5)]
            if len(close)==1:return [target(close[0],'exact_name_coordinate_candidate')]
        # Nominal-only is NOT a geographical confirmation.
        if not p and k=='peak' and len(matches)==1:
            return [target(next(iter(matches)),'name_only_review')]
        return []
    matches={i:match(i) for i,e in entities.items() if e['kind'] in ('peak','waypoint')}
    from alpinism_media_v8 import enrich
    birth_labels,media_report=enrich(cat,matches,ids,entities,idx,out,args.registry,route_assoc,norm,point,distance,load,save)
    # Nearby towns are geographical context only, not municipality membership.
    towns=[r for r in cat.values() if r['kind']=='municipality' and r['href'] and r['qualityGate']=='G2']
    town_grid=defaultdict(list)
    for t in towns:
        p=t['point'];town_grid[(math.floor(p['lat']*5),math.floor(p['lng']*5))].append(t)
    def nearby(p):
        if not p:return []
        a,b=math.floor(p['lat']*5),math.floor(p['lng']*5)
        cand=[(distance(p,t['point']),t['id']) for x in range(a-1,a+2) for y in range(b-2,b+3) for t in town_grid[x,y]]
        return [target(i,'nearby_not_administrative_or_access','near',km) for km,i in sorted(cand)[:1] if km<=18]
    def normalize_rel(r):
        if r.get('atlasId') in cat:
            a=cat[r['atlasId']]
            return {**r,'target':{k:a.get(k) for k in ('id','name','kind','href','point','qualityGate','region','province','country')}}
        return r
    def joinrels(rr):
        seen={}
        for r in rr:
            k=(r['atlasId'],r['type'])
            if k not in seen or seen[k].get('status')=='name_only_review':seen[k]=r
        return list(seen.values())
    def territorial(rr):return [r for r in rr if r.get('target',{}).get('href') and r.get('status')!='name_only_review']
    def coords(rr):return [{**r['target']['point'],'id':r['atlasId'],'name':r['target']['name'],'kind':r['target']['kind']} for r in territorial(rr) if r['target'].get('point')]
    def context(rr):
        rs=territorial(rr)
        return ' · '.join(dict.fromkeys(r['target']['name'] for r in rs if r['target'].get('name')))[:240]
    def territory_photo(rr):
        for r in territorial(rr):
            if r.get('type')=='near':continue
            a=cat.get(r['atlasId'],{})
            if a.get('kind')=='summit' and a.get('photo'):return a['photo']
        return None
    # Documentary photographs: source-verified + explicit rights + archived
    # hash. No unknown portrait, no copying photos from namesakes.
    photos=defaultdict(list);photo_counts=Counter()
    for r in rows(c,"SELECT m.*,s.url source_url FROM media m JOIN sources s ON s.id=m.source_id WHERE m.archive_path IS NOT NULL"):
        if entities.get(r['entity_id'],{}).get('kind')!='person':continue
        m=json.loads(r['payload_json'])
        if not (m.get('subjectVerified') and m.get('reuseAllowed') and m.get('portraitCandidate') and r['author'] and r['licence']):photo_counts['held_rights_or_subject']+=1;continue
        u=r['source_url'] or m.get('sourceUrl')
        if not url(u) or any(t in (str(u)+str(m)).lower() for t in ('angelo_dibona.jpg','statue','monument','bust of','busto di','statua','grave','tomb')):photo_counts['held_subject_review']+=1;continue
        p=src/r['archive_path']
        if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=r['sha256']:photo_counts['held_missing_file']+=1;continue
        dest=out/'media'/p.name;dest.parent.mkdir(exist_ok=True)
        if not dest.exists():shutil.copy2(p,dest)
        photos[r['entity_id']].append({'url':'media/'+dest.name,'sourceUrl':u,'author':r['author'],'licence':r['licence'],'kind':'documentary','subject':entities[r['entity_id']]['name'],'caption':'Immagine documentaria associata dalla fonte; ritratto da confermare.'})
        photo_counts['shown_documentary']+=1
    # Use original localized source texts rather than technical database fields.
    source_meta={}
    for r in rows(c,"SELECT e.subject_id,e.payload_json,s.url,s.licence FROM evidence e JOIN sources s ON s.id=e.source_id WHERE e.kind='route_metadata'"):
        x=json.loads(r['payload_json']);source_meta[r['subject_id']]={'locales':x.get('locales',[]),'sourceUrl':r['url'],'licence':r['licence'],'version':x.get('documentVersion')}
    def clean(s):
        if not isinstance(s,str):return ''
        s=re.sub(r'<[^>]+>',' ',s)
        s=re.sub(r'!\[[^\]]*\]\([^)]*\)','',s)
        s=re.sub(r'\[([^\]]+)\]\([^)]*\)',r'\1',s)
        return s.strip()
    def story(i):
        m=source_meta.get(i,{})
        loc=sorted(m.get('locales',[]),key=lambda l:({'it':0,'en':1,'fr':2,'de':3}.get(l.get('lang'),4),-len(str(l.get('description','')))))
        loc=next((l for l in loc if len(clean(l.get('description')))+len(clean(l.get('summary')))>=60),None)
        if not loc:return None
        text=clean(loc.get('description') or loc.get('summary'))
        return {'title':loc.get('title'),'titlePrefix':loc.get('title_prefix'),'language':loc.get('lang'),'text':text[:12000],'summary':clean(loc.get('summary'))[:500] or text[:320],'gear':clean(loc.get('gear'))[:2500],'remarks':clean(loc.get('remarks'))[:2500],'sourceUrl':m.get('sourceUrl'),'licence':m.get('licence'),'version':m.get('version'),'localeVersion':loc.get('version')}
    def route_history(i):
        m=source_meta.get(i,{})
        locs=[l for l in m.get('locales',[]) if clean(l.get('route_history'))]
        locs.sort(key=lambda l:({'it':0,'en':1,'fr':2,'de':3}.get(l.get('lang'),4),-len(clean(l.get('route_history')))))
        if not locs:return None
        l=locs[0]
        return {'text':clean(l['route_history'])[:12000],'language':l.get('lang'),'sourceUrl':m.get('sourceUrl'),'licence':m.get('licence'),'version':m.get('version'),'localeVersion':l.get('version'),'status':'source_text_attribution_review_not_verified_opening'}
    routefiles={r['id']:r for r in idx['routes']};routes={};counts=Counter()
    metrics_fields=[('global_rating','Difficoltà'),('rock_free_rating','Libera'),('rock_required_rating','Obbligatorio'),('ice_rating','Ghiaccio'),('mixed_rating','Misto'),('route_length','Lunghezza'),('height_diff_difficulties','Dislivello difficoltà'),('elevation_max','Quota max')]
    def metrics(p):
        result=[]
        for k,l in metrics_fields:
            vals=p.get('facts',{}).get(k,[])
            v={str(r['value'])+((' '+r['unit']) if r.get('unit') else '') for r in vals if type(r.get('value')) in (str,int,float) and r['value']!=''}
            if len(v)==1:result.append({'label':l,'value':next(iter(v))})
        return result[:4]
    for i,r in routefiles.items():
        p=load(out/r['file']);st=story(i);history=route_history(i);g=geo(i)
        rr=[normalize_rel(x) for x in p.get('atlasRelations',[])]
        for a in route_assoc[i]:
            for rel in matches.get(a['to_id'],[]):
                rr.append({**rel,'type':'associated_peak_candidate' if entities[a['to_id']]['kind']=='peak' else 'source_associated_waypoint','sourceEntityId':a['to_id'],'sourceUrl':url(a['source_url']),'evidenceId':a['evidence_id'],'sourceRelationStatus':a['status']})
        rr=joinrels(rr+nearby(g))
        pp=coords(rr)
        if g:pp.append({**g,'name':r['name'],'id':i,'kind':'route_reference'})
        mt=metrics(p);tech=sum(bool(p.get('facts',{}).get(k)) for k in ('global_rating','rock_free_rating','rock_required_rating','ice_rating','mixed_rating','height_diff_difficulties','route_length','elevation_max','difficulties_height'))
        hist=any(e.get('date') and e.get('personCount') for e in p.get('events',[]))
        # Coordinates alone do not make a useful catalogue entry. Nearby context
        # is deliberately distinct from an identity or source-associated waypoint.
        linked=territorial(rr)
        direct=any(x['type']!='near' for x in linked)
        ready=bool(linked and ((st and len(st['text'])>=80 and tech>=2 and (in_collection_bounds(g) or direct)) or (hist and direct) or (history and tech>=2 and direct)))
        counts['routes_in_collection_bounds']+=int(in_collection_bounds(g))
        counts['routes_with_source_history']+=int(bool(history))
        counts['routes_near_context_only']+=int(bool(linked) and not direct)
        counts['routes_without_territorial_context']+=int(not linked)
        counts['routes_ready_direct_context']+=int(ready and direct)
        image=territory_photo(rr);ctx=context(rr)
        # No raw codes or empty metrics in the list. Label original language.
        name=(st or {}).get('title') or r['name']
        if st and st.get('titlePrefix') and norm(st['titlePrefix']) not in norm(name):name=st['titlePrefix']+' · '+name
        item={**r,'name':name,'points':unique(pp),'context':ctx,'image':image,'metrics':mt,'catalogReady':ready,'descriptionSummary':(st or {}).get('summary'),'descriptionLanguage':(st or {}).get('language'),'score':(3 if st else 0)+min(tech,6)+(3 if hist else 0)+(3 if territorial(rr) else 0)+(2 if image else 0)}
        routes[i]=item
        save(out/r['file'],{**p,**item,'atlasRelations':rr,'sourceDescription':st,'sourceHistory':history,'facts':p.get('facts',{})})
        counts['routes_ready']+=int(ready);counts['routes_coordinates']+=int(bool(g));counts['routes_territorial']+=int(bool(territorial(rr)));counts['routes_direct_source_place']+=int(any(x['type']!='near' for x in territorial(rr)));counts['routes_description']+=int(bool(st));counts['routes_image']+=int(bool(image))
    eventfiles={e['id']:e for e in idx['events']};events={}
    for i,r in eventfiles.items():
        p=load(out/r['file']);s=r['subjectId'];rr=[normalize_rel(x) for x in p.get('atlasRelations',[])]
        if s in routes:
            route=load(out/routes[s]['file']);rr+=route['atlasRelations'];pp=routes[s]['points'];image=routes[s]['image'];name=routes[s]['name']
        else:
            rr+=matches.get(s,[])+nearby(geo(s));pp=coords(rr);image=territory_photo(rr);name=r['name']
        rr=joinrels(rr);ctx=context(rr)
        ready=bool(r.get('date') and (r.get('personCount') or territorial(rr)))
        item={**r,'name':name,'points':unique(pp),'context':ctx,'image':image,'catalogReady':ready,'score':(4 if r.get('personCount') else 0)+(3 if r.get('date') else 0)+(3 if territorial(rr) else 0)+(2 if image else 0)}
        events[i]=item;save(out/r['file'],{**p,**item,'atlasRelations':rr})
        counts['events_ready']+=int(ready);counts['events_territorial']+=int(bool(territorial(rr)));counts['events_image']+=int(bool(image))
    # Compact chronology: retain all event IDs, display shared contextual data.
    def enrich_events(xs):return [{**e,**{k:events[e['id']].get(k) for k in ('name','context','image','points','catalogReady')}} if e['id'] in events else e for e in xs]
    for i,r in routes.items():
        p=load(out/r['file']);p['events']=enrich_events(p.get('events',[]));save(out/r['file'],p)
    # Cards use only a direct source/identity candidate; nearby towns are
    # context, never mountains climbed or a substitute for an ascent.
    people_index={p['id']:p for p in idx['people']}
    persons=[]
    for r in idx['people']:
        p=load(out/r['file']);i=r['id'];hist=enrich_events(p.get('events',[]))
        rr=[normalize_rel(x) for x in p.get('atlasRelations',[])]
        q=ids[i].get('wikidata')
        for v in snap[q]['P19']:
            qid=str(v).rsplit('/',1)[-1]
            tt=[a for a in byq.get(qid,set()) if cat[a]['kind']=='municipality' and cat[a]['sourceIds'].get('wikidataVerifiedBy')=='P635']
            if len(tt)==1:rr.append(target(tt[0],'exact_qid_P635_candidate','born_in'))
        rr=joinrels(rr)
        activity={}; associates=defaultdict(set); featured_routes={}
        for e in hist:
            if e['id'] not in events:continue
            ev=load(out/eventfiles[e['id']]['file'])
            for rel in territorial(ev.get('atlasRelations',[])):
                a=cat.get(rel.get('atlasId'))
                if not a or rel['type']=='near' or a['kind']!='summit':continue
                row=activity.setdefault(a['id'],{'point':{**a['point'],'id':a['id'],'name':a['name'],'kind':a['kind']},'href':a['href'],'image':a.get('photo'),'elevation':a.get('elevation'),'count':0,'events':[]})
                if e['id'] not in {x['id'] for x in row['events']}:
                    row['count']+=1
                    row['events'].append({k:e.get(k) for k in ('id','name','type','date','status')})
            for ref in e.get('personReferences',[]):
                other=ref.get('personId')
                if other and other!=i and other in people_index:associates[other].add(e['id'])
            if e.get('subjectKind')=='route' and e.get('subjectId') in routes:
                route=routes[e['subjectId']]
                row=featured_routes.setdefault(route['id'],{k:route.get(k) for k in ('id','name','context','image','metrics','descriptionSummary','descriptionLanguage')})
                row.setdefault('events',[]).append({k:e.get(k) for k in ('id','name','type','date','status')})
        ranked=sorted(activity.values(),key=lambda x:(not bool(x['image']),-x['count'],x['point']['name']))
        peers=[{'id':k,'name':people_index[k]['name'],'image':next(iter(photos[k]),None),'eventCount':len(v),'eventIds':sorted(v)} for k,v in sorted(associates.items(),key=lambda kv:(-len(kv[1]),people_index[kv[0]]['name']))]
        via=sorted(featured_routes.values(),key=lambda x:(not bool(x['image']),-len(x['events']),x['name']))
        # Keep all documented map positions, including reference points of routes,
        # but never label them as summits or personal residence.
        pp=unique(coords(rr)+[pt for e in hist for pt in e.get('points',[]) if pt.get('kind')!='route_reference' or in_collection_bounds(pt)]+[x['point'] for x in ranked[:60]])
        ctx=context(rr) or ' · '.join(x['point']['name'] for x in ranked[:3])
        image=next(iter(photos[i]),None)
        bio=p.get('biography') or ''
        # A flagship is an editorial presentation candidate, not publication
        # approval. Missing media or attribution cannot be disguised with filler.
        ready=bool(r['status']=='priority_editorial_preview' and len(bio.strip())>=180 and p.get('biographySources') and hist and (ranked or via))
        illustrated=bool(ready and image and sum(bool(x['image']) for x in ranked)>=2 and peers and any(e.get('date') for e in hist) and rr)
        birth=next((x for x in rr if x.get('type')=='born_in' and x.get('target',{}).get('name')),None)
        item={**r,'points':pp,'context':ctx,'image':image,'catalogReady':ready,'showcaseReady':illustrated,'score':(30 if illustrated else 0)+(12 if ready else 0)+(8 if image else 0)+min(len(hist),12)+min(len(ranked)*2,10)+(3 if birth else 0),'descriptionSummary':(p.get('description') or bio)[:280],'birthPlace':birth.get('target') if birth else birth_labels.get(i),'mountainCount':len(ranked),'routeCount':len(via),'relatedPersonCount':len(peers)}
        persons.append(item)
        save(out/r['file'],{**p,**item,'events':hist,'atlasRelations':rr,'activityPlaces':ranked,'featuredRoutes':via,'associatedPeople':peers,'documentaryPhotos':photos[i]})
        counts['people_images']+=int(bool(image));counts['people_territorial']+=int(bool(pp))
        counts['people_editorial_ready']+=int(ready);counts['people_showcase_ready']+=int(illustrated)
        counts['people_with_mountain_cards']+=int(bool(ranked));counts['people_with_route_cards']+=int(bool(via))
        counts['people_with_associated_people']+=int(bool(peers));counts['people_with_birthplace_link']+=int(bool(birth))
        counts['people_with_two_illustrated_mountains']+=int(sum(bool(x['image']) for x in ranked)>=2)
    # Preserve all archive IDs; hide incomplete records by default, direct links still work.
    result={**idx,'schemaVersion':'9-preview','people':persons,'events':list(events.values()),'routes':list(routes.values())}
    save(out/'index.json',result)
    assert all(len(result[k])==len(idx[k]) and {x['id'] for x in result[k]}=={x['id'] for x in idx[k]} for k in ('people','events','routes'))
    # Reverse crosswalk is a private review artefact, not published relationship
    # data. Retain all evidence and candidate status, including proximity.
    reverse=defaultdict(list)
    for category,items in (('person',persons),('event',events.values()),('route',routes.values())):
        for item in items:
            dossier=load(out/item['file'])
            for rel in dossier.get('atlasRelations',[]):
                if rel.get('atlasId') in cat:
                    reverse[rel['atlasId']].append({'entityId':item['id'],'kind':category,'name':item['name'],'relation':rel})
    save(args.registry/'atlas-reverse-candidates-v6.json',{'publicationAllowed':False,'targets':dict(reverse)})
    # A single reverse adapter per EXISTING summit slug, not a second catalogue.
    # Only geographically reconciled summit identities; proximity/name-only
    # records do not become historical ascents. Events and roles remain candidates.
    summit_rows={}
    pi={p['id']:p for p in persons}
    for aid,edges in reverse.items():
        a=cat[aid]
        if a['kind']!='summit' or not a.get('legacySlug'):continue
        ee={};rv={};pp={}
        for edge in edges:
            rel=edge['relation']
            if rel['type']=='near' or rel.get('status')=='name_only_review':continue
            ident=edge['entityId']
            if edge['kind']=='event' and ident in events:
                e=events[ident]
                ee[ident]={k:e.get(k) for k in ('id','name','date','type','personReferences','image')}
                ee[ident]['relationType']=rel['type'];ee[ident]['relationStatus']=rel['status'];ee[ident]['sourceUrl']=rel.get('sourceUrl')
                for ref in e.get('personReferences',[]):
                    pid=ref.get('personId')
                    if pid not in pi:continue
                    p=pi[pid]
                    record=pp.setdefault(pid,{'id':pid,'name':p['name'],'image':p.get('image'),'eventIds':[]})
                    if ident not in record['eventIds']:record['eventIds'].append(ident)
            elif edge['kind']=='route' and ident in routes:
                r=routes[ident];rv[ident]={k:r.get(k) for k in ('id','name','image','metrics','context','catalogReady')}
                rv[ident]['relationType']=rel['type'];rv[ident]['relationStatus']=rel['status']
        if not (ee or rv):continue
        payload={'publicationAllowed':False,'atlasId':aid,'name':a['name'],'image':a.get('photo'),'events':sorted(ee.values(),key=lambda x:(x.get('date') or '9999',x['id'])),'routes':sorted(rv.values(),key=lambda x:(not x.get('catalogReady'),not x.get('image'),x['name'])),'people':sorted(pp.values(),key=lambda x:(not x.get('image'),-len(x['eventIds']),x['name']))}
        slug=a['legacySlug']
        if slug in summit_rows:raise ValueError('Duplicate existing summit slug '+slug)
        summit_rows[slug]={'events':len(ee),'routes':len(rv),'people':len(pp),'image':bool(a.get('photo'))}
        save(out/'summit-history'/(slug+'.json'),payload)
    save(out/'summit-history/index.json',{'publicationAllowed':False,'summits':summit_rows})
    counts['summits_with_reverse_history']=len(summit_rows)
    counts['summits_with_reverse_people']=sum(x['people']>0 for x in summit_rows.values())
    counts['summits_with_reverse_routes']=sum(x['routes']>0 for x in summit_rows.values())
    counts['summits_with_reverse_image']=sum(x['image'] for x in summit_rows.values())
    report={'sourceArtifact':16172844902,'catalogEntities':len(cat),'peakWaypointMatches':sum(bool(x) for x in matches.values()),'coverage':dict(counts),'coordinateAudit':dict(coordinate_audit),'reverseAtlasTargets':len(reverse),'reverseAtlasCandidateEdges':sum(map(len,reverse.values())),'photoReview':dict(photo_counts),'allIdsPreserved':True,'publicationAllowed':0}
    assert coordinate_audit['route_c2c_facts']>0
    assert coordinate_audit['route_v6_in_bounds']>coordinate_audit['route_v5_in_bounds'], 'Known C2C archive coordinate convention did not improve geographic coverage'
    report['mediaEnrichment']=media_report['coverage']
    report['editorialGate']={'state':'HOLD','showcaseProfiles':[{'id':p['id'],'name':p['name']} for p in persons if p['showcaseReady']],'reason':'Preview only; verify photo subjects, biography rights, historical attribution, actual mountain cards and visual review before publication.'}
    save(args.registry/'editorial-report.json',report);print(json.dumps(report,indent=2,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
