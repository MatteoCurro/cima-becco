import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {approvedBytesUrl,maxBytes,scheduledBatchLimit,mediaAudience,markerAudience,markerPath,validIntakeBatch,decodeMarker,jpegMagic,uuid} from '../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs';
const endpoint='https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-private-queue-worker';
const event=process.env.GITHUB_EVENT_NAME??'',scheduled=event==='schedule',push=event==='push';
if(process.env.GITHUB_REF!=='refs/heads/main'||!['workflow_dispatch','schedule','push'].includes(event))throw Error('main intake event required');
const configuredBatch=process.env.PHOTO_INTAKE_BATCH??'';
if(push&&configuredBatch!=='')throw Error('push must use explicit marker only');
const batch=push?decodeMarker(readFileSync(new URL('../'+markerPath,import.meta.url),'utf8')):configuredBatch;
if(!validIntakeBatch(event,batch))throw Error('invalid intake batch');
class IntakeFailure extends Error{
 constructor(stage,code,status=null,retry=false,wait=0){super(code);Object.assign(this,{stage,code,status,retry,wait});}
}
const temporaryTransport=e=>['TimeoutError','AbortError'].includes(e?.name)||['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET'].includes(e?.cause?.code??e?.code);
function retryDelay(value){
 if(!value)return 0;
 const n=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-Date.now();
 return Number.isFinite(n)?Math.max(0,n):(/^\d+$/.test(value)?Infinity:0);
}
async function token(){
 const u=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 u.searchParams.set('audience',push?markerAudience:mediaAudience);
 let res;
 try{res=await fetch(u,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(15000)});}
 catch{throw new IntakeFailure('oidc','transport');}
 if(!res.ok)throw new IntakeFailure('oidc','http',res.status);
 let value;
 try{({value}=await res.json());}catch{throw new IntakeFailure('oidc','response');}
 if(typeof value!=='string')throw new IntakeFailure('oidc','missing-token');
 console.log('::add-mask::'+value);return value;
}
async function call(action,params,bytes){
 const u=new URL(endpoint);u.searchParams.set('action',action);
 for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const headers={authorization:'Bearer '+await token()};
 if(bytes){headers['content-type']='image/jpeg';headers['content-length']=String(bytes.length);}
 // Never retry a worker POST: its transaction may already have committed.
 try{return await fetch(u,{method:'POST',headers,body:bytes,redirect:'error',signal:AbortSignal.timeout(60000)});}
 catch{throw new IntakeFailure('worker','transport');}
}
async function downloadPhoto(row){
 // Do NOT send OIDC token or any credential to a photo host; reject redirects.
 let res;
 try{res=await fetch(row.url,{redirect:'error',signal:AbortSignal.timeout(60000),headers:{'user-agent':'CimaBeccoEditorialPhotoIntake/1.0 (+https://www.cimabecco.it/fonti-e-crediti/)'}});}
 catch(e){throw new IntakeFailure('download','transport',null,temporaryTransport(e));}
 if(!res.ok){
  const wait=retryDelay(res.headers.get('retry-after'));
  await res.body?.cancel().catch(()=>{});
  throw new IntakeFailure('download','http',res.status,[408,429,500,502,503,504].includes(res.status)&&wait<=10000,wait);
 }
 if(res.headers.get('content-type')?.split(';')[0]!=='image/jpeg'||!res.body){
  await res.body?.cancel().catch(()=>{});
  throw new IntakeFailure('download','mime');
 }
 const reader=res.body.getReader(),out=Buffer.alloc(row.bytes);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>out.length)throw new IntakeFailure('download','oversize');out.set(value,offset);offset+=value.length;}}
 catch(e){if(e instanceof IntakeFailure)throw e;throw new IntakeFailure('download','stream',null,temporaryTransport(e));}
 finally{await reader.cancel().catch(()=>{});}
 if(offset!==out.length||!jpegMagic(out)||createHash('sha256').update(out).digest('hex')!==row.sha256)throw new IntakeFailure('download','integrity');
 return out;
}
async function readPhoto(row){
 if(!uuid.test(row.id??'')||!approvedBytesUrl(row.url)||!Number.isInteger(row.bytes)||row.bytes<4||row.bytes>maxBytes||row.mime!=='image/jpeg'||!/^[a-f0-9]{64}$/.test(row.sha256))throw new IntakeFailure('manifest','invalid-row');
 for(let attempt=1;attempt<=3;attempt++){
  try{return await downloadPhoto(row);}
  catch(e){
   if(!(e instanceof IntakeFailure)||!e.retry||attempt===3)throw e;
   console.log(JSON.stringify({sourceId:row.id,outcome:'retry-download',code:e.code,httpStatus:e.status,attempt}));
   await delay(Math.max(e.wait,attempt*1000));
  }
 }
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
  if(!x.ok)throw new IntakeFailure('worker','http',x.status);
  let outcome;try{outcome=await x.json();}catch{throw new IntakeFailure('worker','response');}
  if(outcome.state!=='queued')throw new IntakeFailure('worker','unconfirmed');
  queued++;
 }catch(e){
  failed++;
  const safe=e instanceof IntakeFailure?e:new IntakeFailure('runner','unexpected');
  console.log(JSON.stringify({sourceId:uuid.test(row?.id??'')?row.id:null,outcome:'failed',stage:safe.stage,code:safe.code,httpStatus:safe.status}));
 }
}
console.log(JSON.stringify({requested:rows.length,queued,skipped,failed}));
if(failed)process.exitCode=1;
