// Read-only construction of candidate loops from two entire proved pedestrian routes.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const POS=/^[1-9]\d*$/;
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAG='https://opendatacommons.org/licenses/odbl/1-0/';
const root=(type,id)=>'https://www.openstreetmap.org/'+type+'/'+id;
const intId=v=>typeof v==='string'&&POS.test(v);
const reverse=a=>a.slice().reverse();
const xy=p=>p.join(',');
function eligible(r){
 if(!r||!intId(r.relationId)||typeof r.slug!=='string'||!SLUG.test(r.slug)||!['hike','foot'].includes(r.discipline)||
   r.source!==root('relation',r.relationId)||r.licence!==TAG||
   r.status!=='candidate-permitted'||r.topologyProof!=='osm-node-chain-verified'||
   !['forward','both'].includes(r.allowedDirection)||!Array.isArray(r.points)||r.points.length<2)return false;
 return r.points.every(p=>p&&intId(p.nodeId)&&Array.isArray(p.xy)&&p.xy.length===2&&
  p.xy.every(Number.isFinite)&&Math.abs(p.xy[0])<=180&&Math.abs(p.xy[1])<=90)&&
  new Set(r.points.map(p=>p.nodeId)).size===r.points.length&&new Set(r.points.map(p=>xy(p.xy))).size===r.points.length;
}
function namedPlaceOk(s,p,kind){
 if(!s||s.nodeId!==p.nodeId||s.kind!==kind||
   !Array.isArray(s.xy)||s.xy.length!==2||!s.xy.every(Number.isFinite)||xy(s.xy)!==xy(p.xy)||typeof s.label!=='string'||
   !s.label.trim()||s.label.length>120||/[<>\r\n]/.test(s.label))return false;
 try{const u=new URL(s.source);return u.protocol==='https:'&&Boolean(u.hostname)&&!u.username&&!u.password;}catch{return false;}
}
const dirs=r=>r.allowedDirection==='both'?[r.points,reverse(r.points)]:[r.points];
function compose(a,b,start){
 const all=[...a,...b.slice(1)];
 // Reject a repeated intermediate junction, duplicate geometric vertex or any common path.
 // This also catches the same route imported twice under different relation IDs.
 const ids=all.slice(0,-1).map(p=>p.nodeId), coords=all.slice(0,-1).map(p=>xy(p.xy));
 const [lng,lat]=all[0].xy;
 let area2=0;
 for(let i=1;i<all.length;i++){
  const [x,y]=all[i-1].xy,[u,v]=all[i].xy;
  area2+=(x-lng)*(v-lat)-(u-lng)*(y-lat);
 }
 // Reject a subdivided return along the identical straight line even when IDs differ.
 return Math.abs(area2)>1e-12&&all.length>=4&&new Set(ids).size===ids.length&&new Set(coords).size===coords.length&&namedPlaceOk(start,all[0],'documented-trailhead')?all:null;
}
export function generateProposedLoops(data){
 if(!data||data.version!==1||typeof data.snapshot!=='string'||!data.snapshot.trim()||
   !Array.isArray(data.routes)||!Array.isArray(data.trailheads)||(data.waypoints!==undefined&&!Array.isArray(data.waypoints)))throw Error('Missing graph snapshot or dataset');
 const starts=new Map(), disputed=new Set();
 const waypoints=new Map(), disputedWaypoints=new Set();
 for(const spot of data.waypoints??[])if(spot&&intId(spot.nodeId)){
  const old=waypoints.get(spot.nodeId);
  if(old&&JSON.stringify(old)!==JSON.stringify(spot))disputedWaypoints.add(spot.nodeId);
  else waypoints.set(spot.nodeId,spot);
 }
 for(const id of disputedWaypoints)waypoints.delete(id);
 for(const start of data.trailheads)if(start&&intId(start.nodeId)){
  const old=starts.get(start.nodeId);
  if(old&&JSON.stringify(old)!==JSON.stringify(start))disputed.add(start.nodeId);
  else starts.set(start.nodeId,start);
 }
 for(const id of disputed)starts.delete(id);
 const pairs=new Map(), ids=new Set(), slugs=new Set(), nodes=new Map();
 let rejectedInputs=0;
 for(const r of data.routes){
  if(!eligible(r)){rejectedInputs++;continue;}
  if(ids.has(r.relationId)||slugs.has(r.slug))throw Error('Duplicate route identity');
  ids.add(r.relationId);slugs.add(r.slug);
  for(const p of r.points){
   if(nodes.has(p.nodeId)&&nodes.get(p.nodeId)!==xy(p.xy))throw Error('Conflicting node coordinates in snapshot');
   nodes.set(p.nodeId,xy(p.xy));
  }
  const key=[r.points[0].nodeId,r.points.at(-1).nodeId].sort().join(':');
  if(!pairs.has(key))pairs.set(key,[]);
  pairs.get(key).push(r);
 }
 const entries=[];
 for(const bucket of pairs.values()){
  bucket.sort((a,b)=>a.relationId<b.relationId?-1:1);
  // A large bucket indicates highly duplicate/branching evidence requiring editorial review.
  if(bucket.length>64)throw Error('Ambiguous endpoint bucket');
  for(let i=0;i<bucket.length;i++)for(let j=i+1;j<bucket.length;j++){
   const choices=[];
   for(const [first,second] of [[bucket[i],bucket[j]],[bucket[j],bucket[i]]]){
    for(const a of dirs(first))for(const b of dirs(second)){
     const start=starts.get(a[0].nodeId);
     if(!start||a.at(-1).nodeId!==b[0].nodeId||b.at(-1).nodeId!==a[0].nodeId)continue;
     const geometry=compose(a,b,start);
     if(geometry)choices.push({start,geometry,first,second,turn:a.at(-1)});
    }
   }
   if(!choices.length)continue;
   choices.sort((a,b)=>a.start.nodeId.localeCompare(b.start.nodeId)||a.first.relationId.localeCompare(b.first.relationId));
   const {start,geometry,first,second,turn}=choices[0];
   const otherStart=starts.get(turn.nodeId), waypoint=waypoints.get(turn.nodeId);
   const via=namedPlaceOk(waypoint,turn,'documented-junction')?waypoint:
    namedPlaceOk(otherStart,turn,'documented-trailhead')?otherStart:null;
   const normalized=s=>s.trim().replace(/\s+/gu,' ').toLocaleLowerCase('it-IT');
   const usefulVia=via&&normalized(via.label)!==normalized(start.label)?via:null;
   const title='Anello da '+start.label.trim()+(usefulVia?' passando per '+usefulVia.label.trim():'');
   if([first.originalTitle,second.originalTitle].some(t=>typeof t==='string'&&normalized(t)===normalized(title)))continue;
   const id='proposed-loop-'+createHash('sha256').update('osm:'+bucket[i].relationId+'+osm:'+bucket[j].relationId).digest('hex').slice(0,20);
   entries.push({id,title,catalogue:'anelli-proposti',kind:'loop',
    status:'draft',isOfficialCai:false,routingAllowed:false,seoIndexable:false,
    passability:'not-verified',licence:TAG,attribution:'© OpenStreetMap contributors',
    start:{nodeId:start.nodeId,label:start.label.trim(),source:start.source},
    ...(usefulVia?{via:{nodeId:usefulVia.nodeId,label:usefulVia.label.trim(),source:usefulVia.source}}:{}),
    joins:[first.points[0].nodeId,first.points.at(-1).nodeId].sort(),
    legs:[first,second].map(r=>({relationId:r.relationId,slug:r.slug,source:r.source})),
    geometry:{type:'LineString',coordinates:geometry.map(p=>p.xy)},nodeIds:geometry.map(p=>p.nodeId)});
  }
 }
 return {version:1,dataset:'anelli-proposti-non-ufficiali',snapshot:data.snapshot,
  status:'draft',publication:false,rejectedInputs,entries:entries.sort((a,b)=>a.id.localeCompare(b.id))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv.length!==3)throw Error('Usage: node scripts/stage_proposed_hiking_loops_v1.mjs <offline-proved-graph.json>');
 console.log(JSON.stringify(generateProposedLoops(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));
}
