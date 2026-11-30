/** M5 — Supabase identity merge service.
 * Direct table mutation is forbidden for anon/authenticated (RLS + grants);
 * all state transitions go through owner-checked PostgreSQL RPCs.
 */
import {SUPABASE_CONFIGURED,supabase} from './api';
import type {CuratedClimbingKind} from './climbingCurated';
import type {ClimbingState} from './climbingContributions';
import type {ClimbingCanonicalAlias,ClimbingIdentityMerge,ClimbingIdentityAudit} from './climbingIdentityMerge';
const PROPOSAL_FIELDS='id,source_id,target_id,entity_kind,source_version,author_id,evidence_url,reason,status,reviewer_id,reviewer_note,target_name,target_path,reviewed_at,created_at';
const ALIAS_FIELDS='source_id,target_id,entity_kind,source_version,target_name,target_path,merge_id,reviewed_at';
const EVENT_FIELDS='id,merge_id,event,before_status,after_status,source_version,actor_id,source_snapshot,canonical_snapshot,reason,created_at';

export async function listApprovedClimbingIdentityAliases():Promise<ClimbingCanonicalAlias[]>{
  if(!SUPABASE_CONFIGURED)return [];
  const {data,error}=await supabase.from('climbing_identity_aliases')
    .select(ALIAS_FIELDS).limit(3000);
  // Missing/offline migration: fail OPEN for source visibility, FAIL CLOSED
  // for redirect/hiding. We never synthesize aliases from proximity.
  if(error)throw error;
  return (data??[]) as ClimbingCanonicalAlias[];
}
/** Review preflight needs all approved community relationships, not just
 * nearby sites. A truncated server result must not yield false confidence. */
export async function listReviewedCommunityIdentityStates():Promise<ClimbingState[]>{
  if(!SUPABASE_CONFIGURED)return [];
  const {data,error}=await supabase.from('climbing_entity_state')
    .select('entity_id,entity_kind,version,facts,updated_at')
    .like('entity_id','community:%').limit(3000);
  if(error)throw error;
  if((data??[]).length===3000)throw Error('Inventario community troncato: approvazione sospesa');
  return (data??[]) as ClimbingState[];
}
export async function submitClimbingIdentityMerge(args:{
  sourceId:string;targetId:string;kind:CuratedClimbingKind;
  evidenceUrl:string;reason:string;sourceVersion:number;
}):Promise<string>{
  if(!SUPABASE_CONFIGURED)throw Error('Riconciliazione non disponibile');
  const {data,error}=await supabase.rpc('submit_climbing_identity_merge',{
    p_source_id:args.sourceId,p_target_id:args.targetId,p_kind:args.kind,
    p_evidence_url:args.evidenceUrl,p_reason:args.reason,
    p_expected_source_version:args.sourceVersion,
  });
  if(error)throw error;
  if(typeof data!=='string')throw Error('Proposta di merge senza identificativo');
  return data;
}
export async function listMyClimbingIdentityMerges(authorId:string):Promise<ClimbingIdentityMerge[]>{
  if(!SUPABASE_CONFIGURED)return [];
  const {data,error}=await supabase.from('climbing_identity_merges')
    .select(PROPOSAL_FIELDS).eq('author_id',authorId)
    .order('created_at',{ascending:false}).limit(75);
  if(error)throw error;
  return (data??[]) as ClimbingIdentityMerge[];
}
export async function listClimbingIdentityMergeQueue():Promise<ClimbingIdentityMerge[]>{
  if(!SUPABASE_CONFIGURED)return [];
  const {data,error}=await supabase.from('climbing_identity_merges')
    .select(PROPOSAL_FIELDS).eq('status','pending')
    .order('created_at',{ascending:true}).limit(75);
  if(error)throw error;
  return (data??[]) as ClimbingIdentityMerge[];
}
export async function listReviewedClimbingIdentityMerges():Promise<ClimbingIdentityMerge[]>{
  if(!SUPABASE_CONFIGURED)return [];
  const {data,error}=await supabase.from('climbing_identity_merges')
    .select(PROPOSAL_FIELDS).in('status',['approved','reverted','rejected'])
    .order('reviewed_at',{ascending:false}).limit(100);
  if(error)throw error;
  return (data??[]) as ClimbingIdentityMerge[];
}
export async function listClimbingIdentityMergeEvents(mergeId:string):Promise<ClimbingIdentityAudit[]>{
  if(!SUPABASE_CONFIGURED)return [];
  const {data,error}=await supabase.from('climbing_identity_merge_events')
    .select(EVENT_FIELDS).eq('merge_id',mergeId)
    .order('id',{ascending:false}).limit(100);
  if(error)throw error;
  return (data??[]) as ClimbingIdentityAudit[];
}
export async function reviewClimbingIdentityMerge(args:{
  id:string;decision:'approved'|'rejected';reason:string;
  expectedSourceVersion:number;expectedTargetId:string;
  verifiedTargetName?:string;verifiedTargetPath?:string;
}):Promise<void>{
  if(!SUPABASE_CONFIGURED)throw Error('Moderazione non disponibile');
  const {data,error}=await supabase.rpc('review_climbing_identity_merge',{
    p_merge_id:args.id,p_decision:args.decision,p_reason:args.reason,
    p_expected_source_version:args.expectedSourceVersion,
    p_expected_target_id:args.expectedTargetId,
    p_verified_target_name:args.verifiedTargetName??null,
    p_verified_target_path:args.verifiedTargetPath??null,
  });
  if(error)throw error;
  if(data!==args.decision)throw Error('Decisione non confermata dal server');
}
export async function revertClimbingIdentityMerge(args:{
  id:string;reason:string;sourceVersion:number;
}):Promise<void>{
  if(!SUPABASE_CONFIGURED)throw Error('Ripristino non disponibile');
  const {data,error}=await supabase.rpc('revert_climbing_identity_merge',{
    p_merge_id:args.id,p_reason:args.reason,
    p_expected_source_version:args.sourceVersion,
  });
  if(error)throw error;
  if(data!=='reverted')throw Error('Ripristino non confermato dal server');
}
