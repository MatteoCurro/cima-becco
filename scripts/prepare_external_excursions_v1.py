import json,re,math,sys,xml.etree.ElementTree as ET,collections,urllib.parse,hashlib
from pathlib import Path
src,existing,out=map(Path,sys.argv[1:]); out.mkdir(exist_ok=True,parents=True)
base='https://memo.anpi.it'
rows={r['id']:r for r in json.loads((src/'memo.json.selected').read_text())}
def dist(a,b):
 x,y=map(math.radians,a[:2]);u,v=map(math.radians,b[:2])
 q=math.sin((y-v)*.5)**2+math.cos(y)*math.cos(v)*math.sin((x-u)*.5)**2
 return 12742017*math.asin(math.sqrt(min(1,q)))
def key(p):return tuple(math.floor(x*240) for x in p[:2])
index=collections.defaultdict(list)
def add(a,b,d,s):
 for p,q in ((a,b),(b,a)):index[key(p)].append((p,q,d,s))
def collision(a,b,d):
 x,y=key(a)
 for i in [-1,0,1]:
  for j in [-1,0,1]:
   for p,q,n,slug in index[(x+i,y+j)]:
    if .92*d<n<1.09*d and dist(a,p)<=110 and dist(b,q)<=110:return slug
for f in (existing/'routes-tiles').glob('*.json'):
 for r in json.loads(f.read_text())['routes']:
  p=r.get('coordinates') or []
  if p:add(p[0],p[-1],float(r['distanceM']),r['slug'])
counts=collections.Counter(); result=[]; manifest=[]; geo=set()
for f in sorted((src/'gpx').glob('*.gpx'),key=lambda f:int(f.stem)):
 x=rows[int(f.stem)]
 if re.search(r'\b(?:chius[oaie]|impraticabile|vietat[oa]|sospes[oa])\b',x.get('warnings') or '',re.I):counts['explicit_warning_review']+=1;continue
 try:
  root=ET.parse(f).getroot()
  parts=root.findall('.//{*}trkseg')
  if len(parts)!=1:counts['multiple_segments_review']+=1;continue
  pp=parts[0].findall('./{*}trkpt')
  p=[[float(t.attrib['lon']),float(t.attrib['lat']),float(t.findtext('{*}ele')) if t.findtext('{*}ele') not in ('',None) else None] for t in pp]
  if not 25<=len(p)<=20000 or not all(6.5<=a[0]<=18.6 and 35.4<=a[1]<=47.2 for a in p):counts['sparse_or_outside']+=1;continue
 except (ET.ParseError,ValueError,TypeError,KeyError):counts['invalid_file']+=1;continue
 clean=[p[0]]
 for t in p[1:]:
  if t[:2]!=clean[-1][:2]:clean.append(t)
 p=clean; ed=[dist(a,b) for a,b in zip(p,p[1:])]
 d=round(sum(ed))
 if len(p)<25 or d<1500 or d>38000 or max(ed)>250 or abs(x['length_m']-d)>max(150,.045*d):counts['length_or_gap_review']+=1;continue
 loop=dist(p[0],p[-1])<=55
 if re.search(r'\banello\b',x['title'],re.I) and not loop:counts['uncertain_loop']+=1;continue
 start=x['starting_point_name'].strip(); finish=x['ending_point_name'].strip() if x.get('ending_point_name') else (start if loop else '')
 if not start or not finish:counts['unknown_endpoint']+=1;continue
 if collision(p[0],p[-1],d):counts['similar_to_existing_or_batch']+=1;continue
 name=x['title'].strip(); slug=f"memo-anpi-{x['id']}"
 if not 3<=len(name)<=105 or re.search(r'[<>]',name):counts['invalid_name']+=1;continue
 if any('<' in s or '>' in s or len(s)>130 for s in (start,finish)):counts['invalid_endpoint']+=1;continue
 el=all(t[2] is not None and math.isfinite(t[2]) and -30<=t[2]<=4900 for t in p) and max(t[2] for t in p)-min(t[2] for t in p)>1
 existingElev=el and isinstance(x.get('uphill_m'),int) and isinstance(x.get('downhill_m'),int) and min(x['uphill_m'],x['downhill_m'])>=0
 q=[[round(t[0],7),round(t[1],7),round(t[2],1) if el else 0] for t in p]
 code=hashlib.sha256(json.dumps(q,separators=(',',':')).encode()).hexdigest()
 if code in geo:counts['same_geometry']+=1;continue
 reg=(x['region_list'] or [{}])[0].get('name')
 if not reg:counts['missing_region']+=1;continue
 where=(f'Anello da {start}' if loop else f'Da {start} a {finish}')
 desc=f'{where}. Itinerario della memoria documentato da MEMO, il portale dell’ANPI.'
 w=x.get('warnings') or ''
 if w and len(w)<=250 and not re.search('[<>]',w):desc+=f' Indicazioni della fonte: {w.strip()}'
 link=urllib.parse.urljoin(base,x['memo_url'])
 route=dict(slug=slug,name=name,venueSlugs=[],distanceM=d,gainM=x['uphill_m'] if existingElev else 0,lossM=x['downhill_m'] if existingElev else 0,elevationAvailable=bool(existingElev),loop=loop,coordinates=q,source='curated',description=desc,country='Italy',sourceUrl=link,licence='MEMO – ANPI · CC BY 4.0',activity='hike',caiDifficulty=x['difficulty'])
 if x.get('url','').startswith('https://'):route['officialDescriptionUrl']=x['url']
 result.append(route); geo.add(code); add(p[0],p[-1],d,slug)
 manifest.append({'slug':slug,'name':name,'region':reg,'originalGpxSha256':hashlib.sha256(f.read_bytes()).hexdigest(),'origin':start,'destination':finish,'reportedYear':x.get('year'),'trackUrl':urllib.parse.urljoin(base,x['track_url']['gpx'])})
# RPE catalog only: complete named loops, not numbered ways, variants or stages.
rpe_source='https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon:5202db04-0c5f-4417-b9af-de3949066860'
def same(a,b):return a[:2]==b[:2]
def chain(g):
 if not g:return None
 if g['type']=='LineString':return g['coordinates']
 if g['type']!='MultiLineString':return None
 parts=[p for p in g['coordinates'] if len(p)>=2]
 if len(parts)!=len(g['coordinates']) or not parts:return None
 q=parts.pop(0)
 while parts:
  opts=[(i,p if same(q[-1],p[0]) else p[::-1]) for i,p in enumerate(parts) if same(q[-1],p[0]) or same(q[-1],p[-1])]
  if len(opts)!=1:return None
  i,p=opts[0]; q=q+p[1:];parts.pop(i)
 return q
def valid_rpe_name(s):return 3<=len(s)<=105 and not re.search(r'[<>]',s)
rpe=src/'rpe-60.json'
if rpe.exists():
 for feature in json.loads(rpe.read_text())['features']:
  x=feature['properties']; name=(x.get('denom_itinerario') or '').strip()
  if x.get('cod_categ_itin')!='ES' or not re.search(r'\banello\b',name,re.I) or re.search(r'\b(variante|tappa|alta via|ciclabile|ferrata)\b',name,re.I) or (x.get('invernale') or '').lower()!='no':continue
  p=chain(feature.get('geometry'))
  ref=(x.get('cod_itinerario') or '').lower()
  if not p or not re.fullmatch(r'[a-z0-9]{2,13}',ref) or not valid_rpe_name(name):counts['rpe_identity_or_geometry']+=1;continue
  clean=[p[0]]
  for v in p[1:]:
   if not same(clean[-1],v):clean.append(v)
  p=clean
  if len(p)<25 or len(p)>20000 or dist(p[0],p[-1])>55 or not all(6.6<=a[0]<=9.5 and 43.9<=a[1]<=47.0 for a in p):counts['rpe_open_or_sparse']+=1;continue
  ed=[dist(a,b) for a,b in zip(p,p[1:])];d=round(sum(ed))
  try:target=float(x['lunghezza'])*1000
  except (TypeError,KeyError,ValueError):counts['rpe_missing_length']+=1;continue
  if not 1500<=d<=38000 or max(ed)>250 or abs(target-d)>max(170,.065*d):counts['rpe_length_or_gap']+=1;continue
  if collision(p[0],p[-1],d):counts['rpe_duplicate']+=1;continue
  q=[[round(t[0],7),round(t[1],7),0] for t in p]
  slug='rpe-piemonte-'+ref
  code=hashlib.sha256(json.dumps(q,separators=(',',':')).encode()).hexdigest()
  if code in geo:counts['rpe_duplicate']+=1;continue
  desc=f'Anello registrato nella Rete del Patrimonio Escursionistico del Piemonte, codice {ref.upper()}.'
  grade=x.get('difficolta')
  if grade not in ('Turistico','Escursionistico','Escursionistico difficile'):counts['rpe_grade_unknown']+=1;continue
  desc+=f' Difficoltà indicata dal catasto regionale: {grade.lower()}.'
  route=dict(slug=slug,name=name if not name.isupper() else name.capitalize(),venueSlugs=[],distanceM=d,gainM=0,lossM=0,elevationAvailable=False,loop=True,coordinates=q,source='curated',description=desc,country='Italy',sourceUrl=rpe_source,licence='Regione Piemonte · CC BY 4.0',activity='hike')
  result.append(route); geo.add(code); add(p[0],p[-1],d,slug)
  manifest.append({'slug':slug,'name':route['name'],'region':'Piemonte','rpeId':ref.upper(),'sourceUrl':rpe_source,'sourceGeometry':'EPSG:32632 converted to WGS84'})
(out/'routes.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')
(out/'evidence.json').write_text(json.dumps({'initial':len(rows),'fetched':len(list((src/'gpx').glob('*.gpx'))),'qualified':len(result),'held':dict(counts),'regions':dict(collections.Counter(x['region'] for x in manifest)),'evidence':manifest},ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'fetched':len(list((src/'gpx').glob('*.gpx'))),'qualified':len(result),'held':dict(counts),'regions':dict(collections.Counter(x['region'] for x in manifest))},ensure_ascii=False))
