/** Verify the actual static bytes of every affected CMS dataset after deployment.
 * Public manifest carries only dataset paths, never requests, revisions or source data.
 * Previous paths are included when checking a rollback, even if the target pack is empty.
 */
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {routeDataset,publicRouteRows} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {gpxPath} from './c2c_route_pages.mjs';
import {isPublisherDataset} from './atlas_v2_release_delta.mjs';

const origin='https://www.cimabecco.it';
const manifestPath='atlas/publisher-readback-v1.json';
const fixed=['atlas/activity-alpinisti-v1.json','atlas/refuges-v1.json','atlas/shelters-v1.json','atlas/relations-v1/index.json',
 ...Array.from({length:32},(_,i)=>'atlas/relations-v1/'+String(i).padStart(2,'0')+'.json')];
const catalogPath='atlas/editorial-catalog-v1.json';
const maxPaths=2500;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const validPaths=paths=>{
 if(!Array.isArray(paths)||paths.length>maxPaths||paths.some(p=>!isPublisherDataset(p)))throw Error('Invalid public publisher paths');
 return [...new Set(paths)].sort();
};
export function readbackPaths(previous,current,catalogEnabled=true){
 const affected=validPaths([...validPaths(previous),...validPaths(current)]);
 return [...new Set([...fixed,...(catalogEnabled?[catalogPath]:[]),...affected,manifestPath])].sort();
}
export function readbackDigests(root,previous,current,catalogEnabled=true){
 const paths=readbackPaths(previous,current,catalogEnabled);
 if(paths.includes(routeDataset))for(const r of publicRouteRows(JSON.parse(readFileSync(join(root,routeDataset),'utf8'))))paths.push(gpxPath(r));
 if(paths.length>maxPaths)throw Error('Too many readback paths');
 return Object.fromEntries(paths.map(path=>[path,sha(readFileSync(join(root,path)))]));
}
const cacheKey=()=>[process.env.GITHUB_RUN_ID,process.env.GITHUB_RUN_ATTEMPT].join('-');
const url=(path,attempt)=>origin+'/data/'+path+'?publisher='+encodeURIComponent(cacheKey()+'-'+attempt);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchPrevious(){
 for(let n=1;n<=5;n++){
  let response;
  try{response=await fetch(url(manifestPath,n),{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(60000)});}catch{}
  if(response?.status===404)return []; // first deployment with this manifest
  if(response?.ok){
   const value=await response.json();
   if(value?.schema!==1)throw Error('Invalid previous readback manifest');
   return validPaths(value.paths);
  }
  if(n<5)await sleep(10000);
 }
 throw Error('Previous live publisher manifest unavailable');
}
async function collect(){
 const root='dist/data',file='build/atlas-v2-shadow/approved-delta.json';
 const pack=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
 if(pack&&!Array.isArray(pack.files))throw Error('Invalid private publisher pack');
 const current=validPaths(pack?pack.files.map(f=>f.path):[]),previous=await fetchPrevious();
 writeFileSync(join(root,manifestPath),JSON.stringify({schema:1,paths:current})+'\n');
 const catalogEnabled=process.env.ATLAS_READBACK_CATALOG_ENABLED!=='false';
 const digests=readbackDigests(root,previous,current,catalogEnabled);
 appendFileSync(process.env.GITHUB_OUTPUT,'manifest='+JSON.stringify(digests)+'\n');
 console.log(JSON.stringify({readbackFiles:Object.keys(digests).length,current:current.length,previous:previous.length}));
}
async function verify(){
 const expected=JSON.parse(process.env.ATLAS_READBACK_MANIFEST??'null');
 if(!expected||typeof expected!=='object'||Array.isArray(expected))throw Error('Missing readback manifest');
 const entries=Object.entries(expected);
 const required=[...fixed,manifestPath,...(process.env.ATLAS_READBACK_CATALOG_ENABLED==='false'?[]:[catalogPath])];
 if(entries.length>maxPaths+required.length||required.some(p=>!Object.hasOwn(expected,p))||entries.some(([p,h])=>!(required.includes(p)||isPublisherDataset(p)||/^atlas\/c2c-route-gpx\/c2c-[1-9]\d*\.gpx$/.test(p))||!(/^[a-f0-9]{64}$/.test(h))))throw Error('Invalid readback digest manifest');
 let cursor=0;
 async function worker(){
  while(cursor<entries.length){
   const [path,hash]=entries[cursor++];
   let ok=false;
   for(let n=1;n<=5;n++){
    try{
     const r=await fetch(url(path,n),{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(60000)});
     if(r.ok&&sha(Buffer.from(await r.arrayBuffer()))===hash){ok=true;break;}
    }catch{}
    if(n<5)await sleep(10000);
   }
   if(!ok)throw Error('Live publisher dataset differs: '+path);
   console.log(path+': live digest verified');
  }
 }
 await Promise.all(Array.from({length:Math.min(6,entries.length)},worker));
 console.log(JSON.stringify({verifiedLiveFiles:entries.length}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const action=process.argv[2];
 if(action==='collect')await collect();
 else if(action==='verify')await verify();
 else throw Error('Unknown readback action');
}
