// Explicit staging output only. No app, workflow or public directory writes by default.
import { readFileSync as read, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { colodriCenter, ferrataPilotRow, readPilotFerrata } from './trail_area_pat_gpx_v1.mjs';
import { readDocumentedStageStarts } from './trail_area_documented_starts_v1.mjs';
import { TRAIL_CELL_DEGREES } from './trail_area_cells_v1.mjs';
import { cellsAround, localParts, samples } from './trail_area_local_geometry_v1.mjs';

const [root, pack, output]=process.argv.slice(2);
if(!root||!pack||!output||[root,pack].map(r=>resolve(r)).includes(resolve(output)))
  throw new Error('usage: node scripts/stage_trail_search_pilot_v1.mjs <routes-dir> <index-dir> <new-output-dir>');
const parse=path=>JSON.parse(read(path,'utf8'));
const manifest=parse(join(pack,'manifest.json'));
if (manifest.version!==1 || manifest.cellDegrees!==TRAIL_CELL_DEGREES ||
   !manifest.files.every(name=>/^routes-tiles\/[a-z\d_]+\.json$/.test(name))) throw new Error('unexpected source index format');
const sampleCells=[...new Set([...Object.values(samples),colodriCenter].flatMap(([lng,lat])=>[...cellsAround(lng,lat)]))].sort();
const zoneFile=new Map(manifest.zones.map(r=>[r.zone,r.file]));
const index=new Map(), archive=new Map(), result={};
function members(x,y,key) {
  const zone=Math.floor(x/8)+'_'+Math.floor(y/8);
  const name=zoneFile.get(zone);
  if(!name)return [];
  if(!/^zone--?\d+_-?\d+-[a-f0-9]{12}\.json$/.test(name))throw new Error('unexpected zone filename');
  if(!index.has(zone))index.set(zone,parse(join(pack,name)));
  return index.get(zone)[key]??[];
}
const starts=readDocumentedStageStarts(root);
const ferrata=readPilotFerrata(root);
mkdirSync(output);
let fragments=0;
for(const key of sampleCells){
  const [x,y]=key.split(':').map(Number);
  const rows=[];
  for(const [id,slugs] of members(x,y,key)){
    const path=manifest.files[id];
    if(!path)throw new Error('unknown shard id '+id);
    if(!archive.has(id))archive.set(id,new Map(parse(join(root,path)).routes.map(r=>[r.slug,r])));
    for(const slug of slugs){
      const route=archive.get(id).get(slug);
      if(!route)throw new Error('missing route '+slug);
      if (['cycle','run'].includes(route.activity)) continue;
      const parts=localParts(route,x,y);
      if(!parts.length)throw new Error('candidate has no local segments '+slug);
      fragments+=parts.length;
      rows.push([id+':'+slug,slug,String(route.name||slug).slice(0,160),route.activity==='ferrata'?'ferrata':'trail',parts]);
    }
  }
  const documented=ferrataPilotRow(ferrata,x,y);
  if(documented)rows.push(documented);
  if (!rows.length){result[key]=null;continue;}
  const bytes=JSON.stringify(rows), sha=createHash('sha256').update(bytes).digest('hex');
  const name='cell-'+x+'_'+y+'-'+sha.slice(0,12)+'.json';
  writeFileSync(join(output,name),bytes,{flag:'wx'});
  result[key]=name;
}
const nonempty=Object.values(result).filter(Boolean).length;
writeFileSync(join(output,'manifest.json'),JSON.stringify({
  version:1, dataset:'italy-legacy-pilot-not-complete',degrees:TRAIL_CELL_DEGREES,cells:result,starts,
}),{flag:'wx'});
console.log(JSON.stringify({scopedCells:sampleCells.length,nonempty,fragments,documentedStarts:starts.length}));
