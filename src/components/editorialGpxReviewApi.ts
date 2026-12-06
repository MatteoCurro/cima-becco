import {supabase} from '../lib/api';
import {verifiedSession} from '../lib/organizationClaimRequest';

export type GpxReviewDecision='approved'|'rejected';
type Kind='hike'|'trail'|'ferrata';
type Point=[number,number] | [number,number,number|null];
export type GpxReviewSummary={id:string;title:string;kind:Kind;distanceM:number;pointCount:number;segmentCount:number;createdAt:string;reasons:string[]};
export type GpxReviewDetail={summary:GpxReviewSummary;description:string|null;segments:Point[][];gainM:number|null;lossM:number|null};

export const GPX_KIND_LABELS:Record<Kind,string>={hike:'Escursione',trail:'Trail running',ferrata:'Ferrata'};
export const GPX_REASON_LABELS:Record<string,string>={
  large_point_jump:'Salto anomalo tra due punti',
  large_segment_gap:'Tratti troppo distanti tra loro',
  sparse_geometry:'Pochi punti rispetto alla distanza',
  ferrata_distance_review:'Lunghezza insolita per una ferrata',
};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const count=(value:unknown,min:number,max:number):value is number=>
  typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
const metric=(value:unknown):value is number|null=>value===null||count(value,0,Number.MAX_SAFE_INTEGER);
const kind=(value:unknown):value is Kind=>value==='hike'||value==='trail'||value==='ferrata';
const point=(value:unknown):value is Point=>Array.isArray(value)&&(value.length===2||value.length===3)&&
  typeof value[0]==='number'&&Number.isFinite(value[0])&&Math.abs(value[0])<=180&&
  typeof value[1]==='number'&&Number.isFinite(value[1])&&Math.abs(value[1])<=90&&
  (value.length===2||value[2]===null||(typeof value[2]==='number'&&Number.isFinite(value[2])));
const badData=()=>new Error('I dati della traccia non sono verificabili. Ricarica la coda.');

export class GpxReviewError extends Error {
  constructor(public readonly kind:'permission'|'stale'|'unavailable',message:string){super(message);}
}
async function rpc(name:string,params:Record<string,string>,accountId:string,signal:AbortSignal):Promise<unknown> {
  const identity=await verifiedSession(accountId,signal);
  if(!identity?.confirmed||signal.aborted)throw new GpxReviewError('permission','Serve un account amministrativo con email confermata.');
  const {data,error}=await supabase.rpc(name,params).setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if(error?.code==='42501')throw new GpxReviewError('permission','Non hai più accesso alla revisione delle tracce.');
  if(error?.code==='PT409'||error?.code==='22023')throw new GpxReviewError('stale','La traccia non è più in revisione. Ricarica la coda.');
  if(error||signal.aborted)throw new GpxReviewError('unavailable','Operazione non confermata. Ricarica la coda prima di riprovare.');
  return data;
}
function summary(raw:unknown):GpxReviewSummary {
  const {id,title,category,distance_m,point_count,segment_count,created_at,review_reasons}=object(raw);
  if(typeof id!=='string'||!uuid.test(id)||typeof title!=='string'||!title.trim()||title.length>160||!kind(category)||
    !count(distance_m,0,Number.MAX_SAFE_INTEGER)||!count(point_count,2,20_000)||!count(segment_count,1,100)||
    typeof created_at!=='string'||!Number.isFinite(Date.parse(created_at))||!Array.isArray(review_reasons)||
    review_reasons.length>10||!review_reasons.every(reason=>typeof reason==='string'&&reason.length<=80))throw badData();
  return {id,title,kind:category,distanceM:distance_m,pointCount:point_count,segmentCount:segment_count,createdAt:created_at,reasons:review_reasons};
}
function requireId(id:string){if(!uuid.test(id))throw badData();}
export async function listGpxReviewQueue(accountId:string,signal:AbortSignal):Promise<GpxReviewSummary[]> {
  const raw=await rpc('cima_gpx_list_review_queue',{},accountId,signal);
  if(!Array.isArray(raw)||raw.length>100)throw badData();
  return raw.map(summary);
}
export async function getGpxReviewDetail(accountId:string,id:string,signal:AbortSignal):Promise<GpxReviewDetail> {
  requireId(id);
  const raw=await rpc('cima_gpx_review_detail',{p_submission_id:id},accountId,signal);
  if(Array.isArray(raw)&&raw.length===0)throw new GpxReviewError('stale','La traccia non è più disponibile. Ricarica la coda.');
  if(!Array.isArray(raw)||raw.length!==1)throw badData();
  const value=object(raw[0]),meta=object(value.metadata);
  if(value.status!=='pending')throw new GpxReviewError('stale','La traccia non è più in revisione. Ricarica la coda.');
  const item=summary({...value,title:meta.title,category:meta.category});
  const {segments,gain_m,loss_m}=value;
  if(item.id!==id||!Array.isArray(segments)||segments.length!==item.segmentCount||!metric(gain_m)||!metric(loss_m))throw badData();
  let total=0;
  if(!segments.every(s=>Array.isArray(s)&&s.length>=2&&(total+=s.length)<=20_000&&s.every(point))||total!==item.pointCount)throw badData();
  return {summary:item,description:typeof meta.description==='string'&&meta.description.length<=2000?meta.description:null,
    segments:segments as Point[][],gainM:gain_m,lossM:loss_m};
}
export async function saveGpxReview(accountId:string,id:string,decision:GpxReviewDecision,reason:string,signal:AbortSignal){
  requireId(id);
  if(!reason.trim()||reason.trim().length>1000)throw new Error('Scrivi una motivazione breve (massimo 1.000 caratteri).');
  const raw=await rpc('cima_gpx_review',{p_submission_id:id,p_decision:decision,p_reason:reason.trim()},accountId,signal);
  if(!Array.isArray(raw)||raw.length!==1)throw badData();
  const {id:returnedId,status,public_id:publicId}=object(raw[0]);
  if(returnedId!==id||status!==decision||(publicId!==null&&(status!=='approved'||typeof publicId!=='string'||!uuid.test(publicId))))throw badData();
  return {publiclyShared:publicId!==null};
}
