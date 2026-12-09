import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
const p=process.argv[2];
assert(p, 'Pass the root of the local CAI preview');
const {toGpx}=await import(pathToFileURL(join(p,'main/src/lib/gpx.ts')).href);
const read=(f)=>JSON.parse(readFileSync(f,'utf8'));
const rows=JSON.parse(gunzipSync(readFileSync(join(p,'payload.gz'))));
assert.equal(rows.length,400);
const d=join(p,'main/dist');
const pub=read(join(p,'live.json'));
const after=read(join(d,'data/routes-manifest.json'));
const ids=new Set(rows.map(r=>r.slug));
const m=new Map();
for(const t of after.tiles)
 for(const f of t.files.filter(f=>/_9\d\d\.json$/.test(f))) {
  for(const a of read(join(d,'data',f)).routes)
   if(ids.has(a.slug)){
    assert(!m.has(a.slug));
    assert.equal(after.lookup[a.slug],t.id);
    m.set(a.slug,a);
   }
 }
const prevKeys=new Set(Object.keys(pub.lookup));
const added=Object.keys(after.lookup).filter(s=>!prevKeys.has(s));
const removed=Object.keys(pub.lookup).filter(s=>!Object.hasOwn(after.lookup,s));
const missing=rows.filter(r=>!m.has(r.slug));
assert.equal(missing.length,0);
assert.deepEqual(new Set(added),ids);
assert.deepEqual(removed,[]);
assert.equal(after.routeCount,pub.routeCount+400);
const representatives=[9857015,11628667,14753221,15009924,17271273];
mkdirSync(join(p,'gpx'),{recursive:true});
for(const r of rows){
 const a=m.get(r.slug);
 assert.equal(a.name,r.name);
 assert.equal(a.elevationAvailable,false);
 assert.deepEqual(a.coordinates,r.coordinates);
 const file=join(d,'route',r.slug,'index.html');
 assert(existsSync(file),file);
 const html=readFileSync(file,'utf8');
 assert(html.includes('https://www.cimabecco.it/route/'+r.slug+'/'),r.slug);
}
for(const id of representatives){
 const a=m.get('osm-hiking-'+id);
 writeFileSync(join(p,'gpx',id+'.gpx'),toGpx(a.name,a.coordinates,[],a.elevationAvailable));
}
console.log(JSON.stringify({reference:pub.routeCount,staged:after.routeCount,verifiedPages:rows.length,matchedShardRows:m.size,removed:removed.length,gpxRepresentatives:representatives}));
