import {SUPABASE_CONFIGURED,supabase} from './api';
import type {CuratedClimbingKind} from './climbingCurated';

export type ClimbingAction='edit'|'create'|'claim';
export type ClimbingFactKey='name'|'parentId'|'gradeReported'|'gradeSystemReported'|
  'lengthReportedM'|'boltsCountReported'|'pitchesReported'|'rockTypeReported'|
  'boltingTypeReported'|'orientation'|'exposure'|'routeType'|'routeDescription'|
  'routeHeightM'|'approachNotes'|'parkingNotes'|'latitude'|'longitude'|
  'coordinateRole'|'topoNotes'|'accessNotes'|'claimRole'|'__withdrawn';
export type ClimbingPatch=Partial<Record<ClimbingFactKey,string|number|null>>;
export type ClimbingState={
  entity_id:string;entity_kind:CuratedClimbingKind;version:number;
  facts:ClimbingPatch;updated_at:string;
};
export type ClimbingProposal={
  id:string;author_id:string;entity_id:string;entity_kind:CuratedClimbingKind;
  action:ClimbingAction;patch:ClimbingPatch;source_url:string|null;note:string;
  base_version:number;status:'pending'|'approved'|'rejected'|'superseded';
  reviewer_id:string|null;review_note:string|null;created_at:string;reviewed_at:string|null;
};
export type ClimbingCredit={
  contribution_id:string;author_id:string;entity_id:string;entity_kind:CuratedClimbingKind;
  action:ClimbingAction;version:number|null;created_at:string;
};
export const CLIMBING_FIELDS:readonly {
  key:ClimbingFactKey;label:string;type:'text'|'number'|'textarea'|'select';
  kinds:readonly CuratedClimbingKind[];options?:readonly string[];
}[]=[
  {key:'name',label:'Nome / denominazione',type:'text',kinds:['site','sector','subsector','route']},
  {key:'gradeReported',label:'Grado originale',type:'text',kinds:['route']},
  {key:'gradeSystemReported',label:'Scala di difficoltà',type:'select',kinds:['route'],
    options:['Francese','UIAA','YDS','Ewbank','Fontainebleau','V','Altra / non definita']},
  {key:'lengthReportedM',label:'Lunghezza via (m)',type:'number',kinds:['route']},
  {key:'routeHeightM',label:'Altezza complessiva (m)',type:'number',kinds:['site','sector','subsector','route']},
  {key:'boltsCountReported',label:'Spit / rinvii (numero)',type:'number',kinds:['route']},
  {key:'pitchesReported',label:'Numero di tiri',type:'number',kinds:['route']},
  {key:'rockTypeReported',label:'Tipo di roccia',type:'text',kinds:['site','sector','subsector','route']},
  {key:'boltingTypeReported',label:'Tipo di chiodatura',type:'text',kinds:['site','sector','subsector','route']},
  {key:'orientation',label:'Esposizione / orientamento',type:'select',kinds:['site','sector','subsector','route'],
    options:['N','NE','E','SE','S','SO','O','NO','Variabile']},
  {key:'exposure',label:'Sole e ombra',type:'text',kinds:['site','sector','subsector','route']},
  {key:'routeType',label:'Disciplina / stile',type:'select',kinds:['route'],
    options:['Sportiva','Trad','Multipitch','Boulder','Mista','Altra']},
  {key:'routeDescription',label:'Descrizione della via / parete',type:'textarea',kinds:['site','sector','subsector','route']},
  {key:'approachNotes',label:'Avvicinamento',type:'textarea',kinds:['site','sector','subsector']},
  {key:'parkingNotes',label:'Parcheggio',type:'textarea',kinds:['site','sector','subsector']},
  {key:'accessNotes',label:'Accesso e indicazioni',type:'textarea',kinds:['site','sector','subsector']},
  {key:'topoNotes',label:'Informazioni topo / relazione',type:'textarea',kinds:['site','sector','subsector','route']},
  {key:'coordinateRole',label:'Ruolo del punto sulla mappa',type:'select',kinds:['site','sector','subsector','route'],
    options:['site_reference','sector_reference','route_bottom','route_node_not_necessarily_attack','approximate']},
];
const numericKeys=new Set<ClimbingFactKey>([
 'lengthReportedM','routeHeightM','boltsCountReported','pitchesReported','latitude','longitude']);
export function prepareClimbingPatch(draft:Record<string,string>):ClimbingPatch{
 const patch:ClimbingPatch={};
 for(const [key,value] of Object.entries(draft)){
   if(!value.trim())continue;const k=key as ClimbingFactKey;
   if(numericKeys.has(k)){
     const n=Number(value.replace(',','.'));
     if(!Number.isFinite(n))throw Error('Valore numerico non valido: '+key);
     patch[k]=n;
   }else patch[k]=value.trim();
 }
 return patch;
}
export async function readClimbingState(entityId:string):Promise<ClimbingState|null>{
 if(!SUPABASE_CONFIGURED)return null;
 const {data,error}=await supabase.from('climbing_entity_state')
   .select('entity_id,entity_kind,version,facts,updated_at')
   .eq('entity_id',entityId).maybeSingle();
 if(error)throw error;
 return (data as ClimbingState|null)??null;
}
export async function readClimbingCommunitySites():Promise<ClimbingState[]>{
 if(!SUPABASE_CONFIGURED)return [];
 const {data,error}=await supabase.from('climbing_entity_state')
   .select('entity_id,entity_kind,version,facts,updated_at')
   .eq('entity_kind','site').like('entity_id','community:site:%')
   .order('updated_at',{ascending:false}).limit(150);
 if(error)throw error;
 return ((data??[]) as ClimbingState[]).filter(row=>String(row.facts.__withdrawn)!=='true');
}
export async function submitClimbingContribution(args:{
 entityId:string|null;kind:CuratedClimbingKind;action:ClimbingAction;
 patch:ClimbingPatch;sourceUrl:string|null;note:string;version:number;
}):Promise<string>{
 if(!SUPABASE_CONFIGURED)throw Error('Contributi non disponibili');
 const {data,error}=await supabase.rpc('submit_climbing_contribution',{
  p_entity_id:args.entityId,p_kind:args.kind,p_action:args.action,p_patch:args.patch,
  p_source_url:args.sourceUrl||null,p_note:args.note,p_expected_version:args.version,
 });
 if(error)throw error;
 if(typeof data!=='string')throw Error('Contributo senza identificativo');
 return data;
}
export async function readMyClimbingProposals(authorId:string):Promise<ClimbingProposal[]>{
 if(!SUPABASE_CONFIGURED)return [];
 const {data,error}=await supabase.from('climbing_contributions')
   .select('id,author_id,entity_id,entity_kind,action,patch,source_url,note,base_version,status,reviewer_id,review_note,created_at,reviewed_at')
   .eq('author_id',authorId).order('created_at',{ascending:false}).limit(150);
 if(error)throw error;
 return (data??[]) as ClimbingProposal[];
}
export async function readApprovedClimbingCredits(authorId:string):Promise<ClimbingCredit[]>{
 if(!SUPABASE_CONFIGURED)return [];
 const {data,error}=await supabase.from('climbing_approved_credits')
  .select('contribution_id,author_id,entity_id,entity_kind,action,version,created_at')
  .eq('author_id',authorId).order('created_at',{ascending:false}).limit(150);
 if(error)throw error;
 return (data??[]) as ClimbingCredit[];
}
export async function readClimbingReviewQueue():Promise<ClimbingProposal[]>{
 const {data,error}=await supabase.from('climbing_contributions')
   .select('id,author_id,entity_id,entity_kind,action,patch,source_url,note,base_version,status,reviewer_id,review_note,created_at,reviewed_at')
   .eq('status','pending').order('created_at',{ascending:true}).limit(75);
 if(error)throw error;
 return (data??[]) as ClimbingProposal[];
}
export async function reviewClimbingContribution(id:string,decision:'approved'|'rejected',note:string){
 const {data,error}=await supabase.rpc('review_climbing_contribution',{
  p_id:id,p_decision:decision,p_note:note
 });
 if(error)throw error;
 return Number(data);
}
export async function readClimbingEntityRevisions(entityId:string){
 const {data,error}=await supabase.from('climbing_entity_revisions')
  .select('entity_id,version,change_type,previous_facts,next_facts,contribution_id,created_at,reason')
  .eq('entity_id',entityId).order('version',{ascending:false}).limit(30);
 if(error)throw error;
 return data??[];
}
export async function revertClimbingEntity(entityId:string,version:number,reason:string){
 const {data,error}=await supabase.rpc('revert_climbing_entity',{
   p_entity_id:entityId,p_target_version:version,p_reason:reason
 });
 if(error)throw error;
 return Number(data);
}
