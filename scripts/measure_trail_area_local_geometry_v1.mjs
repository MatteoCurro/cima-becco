// Candidate-only measurement. Does not write publication assets or modify the archive.
import { readFileSync as read } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { cellsAround, localParts, samples } from './trail_area_local_geometry_v1.mjs';

const [root, pack]=process.argv.slice(2);
if(!root||!pack) throw new Error('usage: node scripts/measure_trail_area_local_geometry_v1.mjs <routes-data-dir> <existing-index-dir>');
const manifest=JSON.parse(read(join(pack,'manifest.json')));
const zoneFile=new Map(manifest.zones.map(r=>[r.zone,r.file]));
const index=new Map(), compressed=new Map(), archive=new Map();
const zipSize=value=>gzipSync(value).length;
function readShard(id) {
  if(!archive.has(id)) {
    const bytes=read(join(root,manifest.files[id]));
    archive.set(id,{size:zipSize(bytes),bySlug:new Map(JSON.parse(bytes).routes.map(r=>[r.slug,r]))});
  }
  return archive.get(id);
}
function getCell(key) {
  const [x,y]=key.split(':').map(Number);
  const zone=Math.floor(x/8)+'_'+Math.floor(y/8);
  if(!zoneFile.has(zone)) return [];
  if(!index.has(zone)) {
    const bytes=read(join(pack,zoneFile.get(zone)));
    index.set(zone,JSON.parse(bytes));
    compressed.set(zone,zipSize(bytes));
  }
  return index.get(zone)[key]??[];
}
for(const [label,[lng,lat]] of Object.entries(samples)) {
  const wanted=cellsAround(lng,lat);
  const candidates=new Set(), sources=new Set();
  let localBytes=0,cellCount=0,fragments=0;
  for(const key of wanted){
    const members=getCell(key);
    if(!members.length)continue;
    const [x,y]=key.split(':').map(Number);
    const rows=[];
    for(const [id,slugs] of members) {
      sources.add(id);
      for(const slug of slugs) {
        const route=readShard(id).bySlug.get(slug);
        if(!route)throw new Error('missing geometry: '+slug);
        const parts=localParts(route,x,y);
        if(!parts.length)throw new Error('cell has no original candidate segment: '+key+' '+slug);
        // Preview payload deliberately minimal. Include ID and label; leave details in full dossier.
        rows.push([id,slug,typeof route.name==='string'?route.name:'',parts]);
        candidates.add(id+':'+slug);fragments+=parts.length;
      }
    }
    cellCount++;localBytes+=zipSize(JSON.stringify(rows));
  }
  const legacyBytes=[...sources].reduce((sum,id)=>sum+readShard(id).size,0);
  console.log(JSON.stringify({label,cellCount,candidates:candidates.size,fragments,legacyBytes,localBytes}));
}
