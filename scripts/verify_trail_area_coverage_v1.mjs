// Verify the bounded coverage batch using the final, publication-filtered route data.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync as read } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { trailCandidateCells } from './trail_area_cells_v1.mjs';
import { cellsAround, coverageBatchDec07, localParts } from './trail_area_local_geometry_v1.mjs';

const [root,mode]=process.argv.slice(2);
if(!root || (mode&&mode!=='--simulate')) throw new Error('usage: node scripts/verify_trail_area_coverage_v1.mjs <final-data-dir> [--simulate]');
const parse=f=>JSON.parse(read(join(root,f)));
const manifest=parse('routes-manifest.json');
const pack=mode?null:parse('trail-search-pilot-v1/manifest.json');
if(pack)assert.ok(Array.isArray(pack.starts),'Documented starts metadata was lost');
const bySite=Object.entries(coverageBatchDec07).map(([label,center])=>({label,center,keys:[...cellsAround(...center)],reference:new Set()}));
const rows=new Map(bySite.flatMap(s=>s.keys).map(key=>[key,[]]));
assert.equal(rows.size,20);
function inside(parts,[lng,lat],radius=5000) {
  // Independent segment distance reference; no roads and no inter-segment joins.
  const scale=111320, mPerLng=scale*Math.cos(lat*Math.PI/180);
  for(const part of parts)for(let i=1;i<part.length;i++){
    const [a,b]=[part[i-1],part[i]];
    if(!a||!b || ![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
    const ax=(a[0]-lng)*mPerLng,ay=(a[1]-lat)*scale,dx=(b[0]-a[0])*mPerLng,dy=(b[1]-a[1])*scale;
    const d=dx*dx+dy*dy,t=d?Math.min(1,Math.max(0,-(ax*dx+ay*dy)/d)):0;
    if(Math.hypot(ax+t*dx,ay+t*dy)<=radius)return true;
  }
  return false;
}
let checked=0;
for(const tile of manifest.tiles)for(const f of tile.files)for(const route of parse(f).routes){
  checked++;
  if(['cycle','run'].includes(route.activity))continue;
  const parts=route.segments??[route.coordinates??[]];
  for(const s of bySite)if(inside(parts,s.center))s.reference.add(route.slug);
  if(!mode)continue;
  for(const key of trailCandidateCells(parts)){
    if(!rows.has(key))continue;
    const [x,y]=key.split(':').map(Number), p=localParts(route,x,y);
    if(p.length)rows.get(key).push([f+':'+route.slug,route.slug,String(route.name||route.slug).slice(0,160),route.activity==='ferrata'?'ferrata':'trail',p]);
  }
}
assert.equal(checked,manifest.routeCount,'Final manifest and geometry archive disagree');
const checkedCells=new Map();
for(const [key, simulated] of rows){
  if(mode){checkedCells.set(key,JSON.stringify(simulated));continue;}
  assert.ok(Object.hasOwn(pack.cells,key),'Missing cell '+key);
  const file=pack.cells[key];
  if(file===null){checkedCells.set(key,'[]');continue;}
  assert.ok(new RegExp('^cell-'+key.replace(':','_')+'-[a-f0-9]{12}\\.json$').test(file),'Wrong cell pathname');
  const bytes=read(join(root,'trail-search-pilot-v1',file));
  assert.ok(file.endsWith(createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.json'),'Wrong cell digest');
  checkedCells.set(key,bytes);
}
const evidence=bySite.map(s=>{
  assert.ok(s.keys.length<=4,'Four cell envelope exceeded at '+s.label);
  let raw=0,gzip=0,files=0;
  const found=new Set();
  for(const key of s.keys){
    const data=checkedCells.get(key), list=JSON.parse(data);
    if(list.length){raw+=Buffer.byteLength(data);gzip+=gzipSync(data).length;files++;}
    for(const row of list){
      // Candidate geometry only, not inferred starts.
      if(row[0]==='cb-ferrata-0014')continue; // The separately verified PAT track is supplemental.
      assert.ok(Object.hasOwn(manifest.lookup,row[1]),'Non-public route '+row[1]);
      if(inside(row[4],s.center))found.add(row[1]);
    }
  }
  assert.ok(s.reference.size>0,'No eligible trail at '+s.label);
  assert.deepEqual([...found].sort(),[...s.reference].sort(),'Local area loses or invents a route at '+s.label);
  assert.ok(raw<=350_000 && gzip<=100_000,'Network budget exceeded at '+s.label+': '+raw+'/'+gzip);
  return {label:s.label,files,raw,gzip,results:found.size};
});
console.log(JSON.stringify({mode:mode?'candidate-simulation':'final-pilot-pack',checked,coverageCells:rows.size,evidence}));
