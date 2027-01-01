import {supabase} from './api';
import {verifiedSession,type ClaimScope} from './organizationClaimRequest';

export type DescriptionState={assignment:string;revision_id:string|null;base_content_md5:string;description:string;state:'ready'|'queued'|'busy'|'blocked';request_id?:string};
export function parseCanonicalDescription(data:unknown):DescriptionState|null{
 if(!data||typeof data!=='object'||Array.isArray(data))return null;
 const x=data as Record<string,unknown>,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if(typeof x.assignment!=='string'||!uuid.test(x.assignment)||
  !(x.revision_id===null||typeof x.revision_id==='string'&&uuid.test(x.revision_id))||
  typeof x.base_content_md5!=='string'||!/^[a-f0-9]{32}$/.test(x.base_content_md5)||
  typeof x.description!=='string'||!['ready','queued','busy','blocked'].includes(String(x.state))||
  !(x.request_id===undefined||typeof x.request_id==='string'&&uuid.test(x.request_id)))return null;
 return x as DescriptionState;
}
export async function readCanonicalDescription({kind,atlasId}:ClaimScope,accountId:string,signal:AbortSignal){
 const session=await verifiedSession(accountId,signal);
 if(!session?.confirmed||signal.aborted)return null;
 const {data,error}=await supabase.rpc('cima_org_canonical_description_get',{p_kind:kind,p_atlas_id:atlasId})
  .setHeader('Authorization','Bearer '+session.token).abortSignal(signal);
 if(error?.code==='42501')return null;
 if(error)throw Error('Descrizione non disponibile');
 return signal.aborted?null:parseCanonicalDescription(data);
}
export type PublishResult={type:'published';snapshot:DescriptionState}|{type:'stale'|'denied'|'error'};
export async function publishCanonicalDescription({kind,atlasId}:ClaimScope,accountId:string,expected:DescriptionState,description:string,signal:AbortSignal):Promise<PublishResult>{
 const session=await verifiedSession(accountId,signal);
 if(!session?.confirmed||signal.aborted)return {type:'denied'};
 if(expected.state!=='ready')return {type:'stale'};
 const {data,error}=await supabase.rpc('cima_org_canonical_description_publish',{p_kind:kind,p_atlas_id:atlasId,
  p_assignment:expected.assignment,p_expected_revision:expected.revision_id,p_expected_base:expected.base_content_md5,p_description:description.trim()})
  .setHeader('Authorization','Bearer '+session.token).abortSignal(signal);
 if(error?.code==='PT409')return {type:'stale'};
 if(error?.code==='42501')return {type:'denied'};
 const snapshot=parseCanonicalDescription(data);
 return !error&&!signal.aborted&&snapshot&&snapshot.assignment===expected.assignment?{type:'published',snapshot}:{type:'error'};
}
