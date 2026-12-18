import gzip,hashlib,json,re,sys
from pathlib import Path
batch_file,base_file,out,live_file=map(Path,sys.argv[1:])
rows=json.loads(gzip.decompress(batch_file.read_bytes())); catalog=json.loads(live_file.read_text())['lookup']
if not 400<=len(rows)<=1200:raise SystemExit('outside release gate; nothing packaged')
known=set()
for r in rows:
 s=r['slug']; n=r['name']; assert re.fullmatch(r'osm-hiking-[1-9][0-9]*',s)
 assert s not in known and s not in catalog
 assert r['sourceUrl']==f"https://www.openstreetmap.org/relation/{s.rsplit('-',1)[1]}"
 assert r['caiDifficulty'] in {'T','E','EE'} and len(n)<=100 and r['distanceM']>=1000
 known.add(s)
m=json.loads(base_file.read_text()); num=1+max(int(n['id']) for n in m['batches'])
tag=f'{num:03d}'; out.mkdir(exist_ok=False)
parts=[]; part=[]; points=0
def flush(items):
 data=(json.dumps(items,ensure_ascii=False,separators=(',',':'))+'\n').encode()
 b=gzip.compress(data,compresslevel=9,mtime=0); name=f'new-routes-bulk-{tag}-part-{len(parts)+1:02d}.json.gz'
 (out/name).write_bytes(b);parts.append({'file':name,'sha256':hashlib.sha256(b).hexdigest(),'count':len(items)})
for row in rows:
 size=len(row['coordinates'])
 if part and (len(part)>=100 or points+size>18000):flush(part);part=[];points=0
 part.append(row);points+=size
if part:flush(part)
m['batches'].append({'id':tag,'count':len(rows),'parts':parts})
(out/'bulk-release-v1.json').write_text(json.dumps(m,indent=2)+'\n')
print(json.dumps({'lot':tag,'rows':len(rows),'parts':len(parts),'bytes':sum((out/p['file']).stat().st_size for p in parts)}))
