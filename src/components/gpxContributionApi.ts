import { SUPABASE_CONFIGURED, supabase } from '../lib/api';
import {GPX_WORKSPACE_ENABLED} from '../lib/gpxRelease';
import {verifiedSession} from '../lib/organizationClaimRequest';
import type { PhotoTrack } from './GpxPhotoPosition';

export type GpxCapability = {
  eligible: boolean; reason: string; max_points: number; max_segments: number;
  max_payload_bytes: number; photo_enabled: boolean;
};
export type GpxProposal = {
  title:string; kind:'hike'|'trail'|'ferrata'; description:string;
  track:PhotoTrack; allowDeviceElevation:boolean; sharePublicly:boolean;
  photo?:{ blob:Blob; position:{lng:number;lat:number}|null };
};

export type GpxReceipt = { id:string; status:'approved'|'pending'; reasons:string[]; publicId:string|null };
export const GPX_CONTRIBUTION_ENABLED = SUPABASE_CONFIGURED && GPX_WORKSPACE_ENABLED;

export type GpxSubmissionSummary = {
  id:string; title:string; category:GpxProposal['kind']; status:'pending'|'approved'|'rejected'|'withdrawn';
  createdAt:string; publicId:string|null;
};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function listMyGpxSubmissions(accountId:string,signal:AbortSignal):Promise<GpxSubmissionSummary[]> {
  if(!GPX_CONTRIBUTION_ENABLED || signal.aborted)throw Error('Tracce non disponibili.');
  const identity=await verifiedSession(accountId,signal);
  if(!identity?.confirmed || signal.aborted)throw Error('Account non verificato.');
  const {data,error}=await supabase.rpc('cima_gpx_list_my_submissions')
    .setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if(error || signal.aborted || !Array.isArray(data) || data.length>100)throw Error('Tracce non disponibili.');
  return (data as unknown[]).map(raw=>{
    const row=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
    const {id,title,category,status,created_at:createdAt,public_id:publicId}=row;
    if(typeof id!=='string'||!uuid.test(id)||typeof title!=='string'||!title.trim()||title.length>160||
      (category!=='hike'&&category!=='trail'&&category!=='ferrata')||
      (status!=='pending'&&status!=='approved'&&status!=='rejected'&&status!=='withdrawn')||
      typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt))||
      (publicId!==null&&(status!=='approved'||typeof publicId!=='string'||!uuid.test(publicId))))throw Error('Tracce non verificabili.');
    return {id,title,category,status,createdAt,publicId};
  });
}

function firstRow(data: unknown): Record<string,unknown> | null {
  const row=Array.isArray(data)?data[0]:data;
  return row&&typeof row==='object'?row as Record<string,unknown>:null;
}
export async function getGpxCapability(): Promise<GpxCapability> {
  if(!GPX_CONTRIBUTION_ENABLED) throw Error('L’invio alla redazione non è attivo in questo ambiente.');
  const {data,error}=await supabase.rpc('cima_gpx_contribution_capability');
  if(error) throw Error('L’invio alla redazione non è disponibile. Puoi continuare ad analizzare e scaricare il file.');
  const row=firstRow(data);
  if(!row||typeof row.eligible!=='boolean'||typeof row.max_points!=='number'||typeof row.max_segments!=='number'||typeof row.max_payload_bytes!=='number')
    throw Error('Il servizio non ha restituito una configurazione valida per le proposte.');
  return {eligible:row.eligible,reason:typeof row.reason==='string'?row.reason:'',
    max_points:row.max_points,max_segments:row.max_segments,max_payload_bytes:row.max_payload_bytes,
    photo_enabled:row.photo_enabled===true};
}

export function prepareGpxProposal(proposal:GpxProposal, max: Pick<GpxCapability,'max_points'|'max_segments'|'max_payload_bytes'>) {
  const p_segments=proposal.track.segments.flatMap(seg=>{
    if(seg.endIndexExclusive-seg.startIndex<2)return [];
    return [proposal.track.points.slice(seg.startIndex,seg.endIndexExclusive).map(([lng,lat],i)=>{
      const elevation=proposal.track.elevations?.[seg.startIndex+i];
      return proposal.allowDeviceElevation&&elevation!=null&&Number.isFinite(elevation) ? [lng,lat,elevation] : [lng,lat];
    })];
  });
  const pointCount=p_segments.reduce((count,seg)=>count+seg.length,0);
  if(p_segments.length===0)throw Error('La traccia non contiene tratti continui da inviare.');
  if(p_segments.length>max.max_segments||pointCount>max.max_points||
     new TextEncoder().encode(JSON.stringify(p_segments)).length>max.max_payload_bytes)
    throw Error('La traccia supera i limiti di invio. Accorciala o suddividila in più tracce.');
  return {p_metadata:{title:proposal.title,category:proposal.kind,description:proposal.description,
    license:'CC-BY-4.0',consent_version:'gpx-v1',share_publicly:proposal.sharePublicly},p_segments};
}
export async function submitGpxProposal(proposal:GpxProposal, cap:GpxCapability):Promise<GpxReceipt> {
  if(!cap.eligible)throw Error('Accedi con un account con email confermata.');
  if(proposal.photo)throw Error('L’invio privato delle foto non è ancora attivo. Rimuovi la foto o riprova più tardi.');
  const {data,error}=await supabase.rpc('cima_gpx_submit', prepareGpxProposal(proposal,cap));
  if(error){
    if(error.code==='42501')throw Error('L’account deve avere un’email confermata per inviare una proposta.');
    if(error.code==='23505')throw Error('Una proposta identica risulta già inviata.');
    throw Error('Non è stato possibile confermare l’invio alla redazione. Il file è ancora aperto nel browser.');
  }
  const row=firstRow(data);
  if(!row||(row.status!=='pending'&&row.status!=='approved')||typeof row.id!=='string'||!/^[a-f0-9-]{36}$/i.test(row.id))
    throw Error('Non è arrivata una ricevuta valida. L’invio non è confermato.');
  return {id:row.id,status:row.status,reasons:Array.isArray(row.review_reasons)?row.review_reasons.filter((x):x is string=>typeof x==='string'):[],publicId:typeof row.public_id==='string'?row.public_id:null};
}

export async function withdrawPrivateGpxProposal(id:string):Promise<void> {
  const recover='Ritiro non confermato. Il file e il ritaglio sono ancora aperti: riprova.';
  if(!GPX_CONTRIBUTION_ENABLED||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))throw Error(recover);
  const {data,error}=await supabase.rpc('cima_gpx_withdraw_pending_private',{p_submission_id:id});
  const row=firstRow(data);
  if(error?.code==='42501')throw Error('Questo account non può ritirare la proposta. Il file resta aperto.');
  if(error?.code==='PT409')throw Error('La proposta non è più privata e in attesa di controllo. Non è stata ritirata. Chiudi il modulo per tornare al file locale.');
  if(error||!row||row.id!==id||row.status!=='withdrawn'||row.public_id!==null)throw Error(recover);
}

/** Revoke sharing for the signed-in owner. No frontend-only state is trusted. */
export async function makeMyGpxPrivate(accountId:string,id:string,signal:AbortSignal):Promise<void> {
  const recover='Non riesco a confermare il cambio di visibilità. Aggiorna lo storico o riprova.';
  if(!GPX_CONTRIBUTION_ENABLED||!uuid.test(id)||signal.aborted)throw Error(recover);
  const identity=await verifiedSession(accountId,signal);
  if(!identity?.confirmed||signal.aborted)throw Error(recover);
  const {data,error}=await supabase.rpc('cima_gpx_set_visibility',{p_submission_id:id,p_share_publicly:false})
    .setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  const row=firstRow(data);
  if(error||signal.aborted||!row||row.id!==id||row.status!=='approved'||row.public_id!==null)throw Error(recover);
}
