import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {commonsBytesUrl,maxBytes,scheduledBatchLimit,mediaAudience,markerAudience,markerPath,validIntakeBatch,decodeMarker,jpegMagic,uuid} from '../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs';
const endpoint='https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-private-queue-worker';
const event=process.env.GITHUB_EVENT_NAME??'',scheduled=event==='schedule',push=event==='push';
if(process.env.GITHUB_REF!=='refs/heads/main'||!['workflow_dispatch','schedule','push'].includes(event))throw Error('main intake event required');
const configuredBatch=process.env.PHOTO_INTAKE_BATCH??'';
if(push&&configuredBatch!=='')throw Error('push must use explicit marker only');
const batch=push?decodeMarker(readFileSync(new URL('../'+markerPath,import.meta.url),'utf8')):configuredBatch;
if(!validIntakeBatch(event,batch))throw Error('invalid intake batch');
async function token(){
 const u=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 u.searchParams.set('audience',push?markerAudience:mediaAudience);
 const res=await fetch(u,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error('OIDC unavailable');
 const {value}=await res.json();if(typeof value!=='string')throw Error('OIDC token missing');
 console.log('::add-mask::'+value);return value;
}
async function call(action,params,bytes){
 const u=new URL(endpoint);u.searchParams.set('action',action);
 for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const headers={authorization:'Bearer '+await token()};
 if(bytes){headers['content-type']='image/jpeg';headers['content-length']=String(bytes.length);}
 return fetch(u,{method:'POST',headers,body:bytes,redirect:'error',signal:AbortSignal.timeout(60000)});
}
async function readPhoto(row){
 if(!uuid.test(row.id??'')||!commonsBytesUrl(row.url)||!Number.isInteger(row.bytes)||row.bytes<4||row.bytes>maxBytes||row.mime!=='image/jpeg'||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('invalid manifest');
 // Do NOT send OIDC token or any credential to Wikimedia; reject redirects.
 const res=await fetch(row.url,{redirect:'error',signal:AbortSignal.timeout(60000),headers:{'user-agent':'CimaBeccoEditorialPhotoIntake/1.0 (+https://www.cimabecco.it/fonti-e-crediti/)'}});
 if(!res.ok||res.headers.get('content-type')?.split(';')[0]!=='image/jpeg')throw Error('Commons download unavailable');
 const reader=res.body.getReader(),out=Buffer.alloc(row.bytes);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>out.length)throw Error('oversize photo');out.set(value,offset);offset+=value.length;}}finally{await reader.cancel();}
 if(offset!==out.length||!jpegMagic(out)||createHash('sha256').update(out).digest('hex')!==row.sha256)throw Error('Commons photo differs from approved bytes');
 return out;
}
const response=await call('commons-photo-list',{batch});
if(!response.ok)throw Error('Approved manifest unavailable: '+response.status);
const {rows}=await response.json();if(!Array.isArray(rows)||rows.length>(scheduled||push?scheduledBatchLimit:100))throw Error('Invalid batch');
let queued=0,skipped=0,failed=0;
for(const row of rows){
 try{
  const photo=await readPhoto(row);
  const x=await call('commons-photo-ingest',{id:row.id},photo);
  if(x.status===409){skipped++;continue;}
  if(!x.ok)throw Error('Intake rejected');
  const outcome=await x.json();if(outcome.state!=='queued')throw Error('Unconfirmed intake');
  queued++;
 }catch{failed++;}
}
console.log(JSON.stringify({requested:rows.length,queued,skipped,failed}));
if(failed)process.exitCode=1;
