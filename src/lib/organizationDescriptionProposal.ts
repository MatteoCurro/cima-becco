import { supabase } from './api';
import { verifiedSession, type ClaimScope } from './organizationClaimRequest';

export type Proposal = {assignment:string; revision:number; description:string|null};
export type SaveProposal = {type:'saved'; proposal:Proposal} | {type:'stale'|'denied'|'limit'|'error'};

function parse(data: unknown): Proposal | null {
  if (!Array.isArray(data) || data.length !== 1) return null;
  const row = data[0];
  return row && typeof row.assignment === 'string' && typeof row.revision === 'number' &&
    Number.isInteger(row.revision) && row.revision >= 0 &&
    (typeof row.description === 'string' || row.description === null) ? row : null;
}

export async function getProposal({kind,atlasId}:ClaimScope, accountId:string, signal:AbortSignal) {
  const identity=await verifiedSession(accountId,signal);
  if (!identity?.confirmed || signal.aborted) return null;
  const {data,error}=await supabase.rpc('cima_org_own_description_proposal',{p_kind:kind,p_atlas_id:atlasId})
    .setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if (error) throw new Error('Proposal unavailable');
  return !signal.aborted ? parse(data) : null;
}

export async function saveProposal({kind,atlasId}:ClaimScope, accountId:string, expected:Proposal,
    description:string, signal:AbortSignal):Promise<SaveProposal> {
  const identity=await verifiedSession(accountId,signal);
  if (!identity?.confirmed || signal.aborted) return {type:'denied'};
  const {data,error}=await supabase.rpc('cima_org_save_description_proposal',{
    p_kind:kind,p_atlas_id:atlasId,p_expected_assignment:expected.assignment,
    p_expected_revision:expected.revision,p_description:description.trim(),
  }).setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if (error?.code==='PT409') return {type:'stale'};
  if (error?.code==='42501') return {type:'denied'};
  if (error?.code==='22023' && error.message==='proposal revision limit reached') return {type:'limit'};
  const proposal=parse(data);
  return !signal.aborted && !error && proposal?.assignment===expected.assignment
    ? {type:'saved',proposal} : {type:'error'};
}
