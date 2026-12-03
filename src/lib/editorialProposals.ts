import { supabase } from './api';
import { adapters, normalizeContent, type EditorialContent, type FieldKey } from './editorialCms';
import type { OrganizationKind } from './organizationClaims';

export type ProposalStatus = 'pending'|'approved'|'rejected'|'withdrawn'|'requested';
export type Proposal = {id:string; kind:OrganizationKind; atlas_id:string; patch:EditorialContent; note:string; status:ProposalStatus; base_revision_id:string|null; created_at:string; reviewed_at:string|null};
export const proposalLabel = {pending:'In revisione',requested:'In revisione',approved:'Approvata',rejected:'Respinta',withdrawn:'Ritirata'} as const;

export function proposalPatch(kind:OrganizationKind, fields:FieldKey[], draft:EditorialContent) {
  const keys=adapters[kind].fields.filter(k=>fields.includes(k));
  if(!keys.length)throw new Error('Scegli almeno un campo.');
  const selected=Object.fromEntries(keys.map(k=>[k,draft[k]])) as EditorialContent;
  const clean=normalizeContent(kind,selected);
  return Object.fromEntries(keys.map(k=>[k,clean[k]??null])) as EditorialContent;
}
function unwrap<T>(result:{data:unknown;error:{code?:string}|null}):T {
  if(result.error?.code==='40001')throw new Error('La scheda è cambiata dopo l’invio: aggiorna la coda e rivedi la proposta prima di decidere.');
  if(result.error)throw new Error('Operazione non disponibile. Riprova dopo aver verificato accesso e permessi.');
  return result.data as T;
}
export async function proposalCapability() {
  return unwrap<{eligible:boolean;reason:string}[]>(await supabase.rpc('cima_cms_proposal_capability'))[0]?.eligible===true;
}
export async function ownProposals(kind:OrganizationKind,atlasId:string) {
  return unwrap<Proposal[]>(await supabase.rpc('cima_cms_list_my_proposals')).filter(p=>p.kind===kind&&p.atlas_id===atlasId);
}
export async function submitProposal(kind:OrganizationKind,atlasId:string,patch:EditorialContent,note:string) {
  const [row]=unwrap<Proposal[]>(await supabase.rpc('cima_cms_submit_proposal',{p_kind:kind,p_atlas_id:atlasId,p_patch:patch,p_note:note}));
  if(!row)throw new Error('Il server non ha confermato l’invio.');
  return row;
}
export async function proposalQueue() {
  return unwrap<Proposal[]>(await supabase.rpc('cima_cms_list_proposal_queue'));
}
export async function reviewProposal(id:string,decision:'approved'|'rejected',reason:string) {
  const [row]=unwrap<Proposal[]>(await supabase.rpc('cima_cms_review_proposal',{p_proposal_id:id,p_decision:decision,p_reason:reason}));
  if(!row)throw new Error('Il server non ha confermato l’esito.');
  return row;
}
