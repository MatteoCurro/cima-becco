// Candidate-only measurement. Does not write publication assets or modify the archive.
import { readFileSync as read } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { searchEnvelopeCells, TRAIL_CELL_DEGREES as CELL } from './trail_area_cells_v1.mjs';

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
function localParts(route,x,y) {
  const out=[];
  const w=x*CELL,s=y*CELL,e=(x+1)*CELL,n=(y+1)*CELL;
  for(const part of route.segments??[route.coordinates]) {
    let count=0,current;
    for(let i=1;i<part.length;i++){
      const a=part[i-1],b=part[i];
      if(!a||!b || ![a[0],a[1],b[0],b[1]].every(Number.isFinite) ||
        Math.min(a[0],b[0])>e || Math.max(a[0],b[0])<w ||
        Math.min(a[1],b[1])>n || Math.max(a[1],b[1])<s) {count=0;continue;}
      if(count===0) {current=[[a[0],a[1]]];out.push(current);}
      current.push([b[0],b[1]]);count++;
    }
  }
  return out;
}
const sample={Cortina:[12.1357,46.5405],Grappa:[11.800,45.870],Courmayeur:[6.969,45.794],Ascoli:[13.577,42.853],Etna:[15.005,37.751],CrossZone:[12.986219,43.316065]};
for(const [label,[lng,lat]] of Object.entries(sample)) {
  const dy=.0451,dx=dy/Math.cos((lat+dy)*Math.PI/180);
  const wanted=searchEnvelopeCells({west:lng-dx,south:lat-dy,east:lng+dx,north:lat+dy});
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
