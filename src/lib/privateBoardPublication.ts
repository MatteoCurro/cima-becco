import { supabase } from './api';
import { PRIVATE_ORG_BOARD_READY, type BoardScope } from './privateOrganizationBoard';

export const PRIVATE_BOARD_PUBLICATION_READY=PRIVATE_ORG_BOARD_READY &&
  import.meta.env.VITE_ORG_BOARD_PUBLICATION_ENABLED==='true';

export type BoardPublicationState={
  enabled:boolean; draftRevision:number; publishedRevision:number|null; publicationGeneration:number; canPublish:boolean; canWithdraw:boolean;
};
export type BoardPublicationAction='publish'|'withdraw';
type QueryResult={status:'ok';state:BoardPublicationState}|{status:'denied'|'stale'|'unknown'};
type DraftKey=BoardScope&{assignment:string;id:string};

const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=1;
function parseState(data:unknown):BoardPublicationState|null{
  if(!data||typeof data!=='object'||Array.isArray(data))return null;
  const row=data as Record<string,unknown>;
  if(typeof row.enabled!=='boolean'||!revision(row.draft_revision)||
    (row.published_revision!==null&&!revision(row.published_revision))||
    (typeof row.publication_generation!=='number'||!Number.isSafeInteger(row.publication_generation)||row.publication_generation<0)||
    typeof row.can_publish!=='boolean'||typeof row.can_withdraw!=='boolean')return null;
  return {enabled:row.enabled,draftRevision:row.draft_revision,publishedRevision:row.published_revision,
    publicationGeneration:row.publication_generation,canPublish:row.can_publish,canWithdraw:row.can_withdraw};
}
function outcome(data:unknown,code?:string):QueryResult{
  if(code==='42501'||code==='PT404')return {status:'denied'};
  if(code==='PT409')return {status:'stale'};
  const state=code?null:parseState(data);
  return state?{status:'ok',state}:{status:'unknown'};
}

export async function readBoardPublication(key:DraftKey,signal:AbortSignal):Promise<QueryResult>{
  if(!PRIVATE_BOARD_PUBLICATION_READY)return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_board_publication_state',{
    p_kind:key.kind,p_atlas_id:key.atlasId,p_expected_assignment:key.assignment,p_draft_id:key.id,
  }).abortSignal(signal);
  return outcome(data,error?error.code||'unknown':undefined);
}

export async function changeBoardPublication(key:DraftKey,seen:BoardPublicationState,
  action:BoardPublicationAction,signal:AbortSignal):Promise<QueryResult>{
  if(!PRIVATE_BOARD_PUBLICATION_READY||!seen.enabled||!(action==='publish'?seen.canPublish:seen.canWithdraw))return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_set_board_publication',{
    p_kind:key.kind,p_atlas_id:key.atlasId,p_expected_assignment:key.assignment,p_draft_id:key.id,
    p_expected_revision:seen.draftRevision,p_expected_published_revision:seen.publishedRevision,
    p_expected_publication_generation:seen.publicationGeneration,p_action:action,
  }).abortSignal(signal);
  return outcome(data,error?error.code||'unknown':undefined);
}
