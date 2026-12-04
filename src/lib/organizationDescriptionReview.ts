import { supabase } from './api';
import { type ClaimScope, verifiedSession } from './organizationClaimRequest';
import { type Proposal } from './organizationDescriptionProposal';
import { type Entry, type Target } from './editorialCms';

export type Submission = {revision:number; status:'submitted'|'adopted'|'rejected'|'superseded'; current_assignment:boolean};
export class DescriptionSubmissionAccessError extends Error {}
export type PendingProposal = {id:string;description:string;submitted_at:string;can_adopt:boolean};

export async function readOwnDescriptionSubmission(scope:ClaimScope,accountId:string,signal:AbortSignal) {
  const identity=await verifiedSession(accountId,signal);
  if(!identity?.confirmed||signal.aborted)return null;
  const {data,error}=await supabase.rpc('cima_org_description_submission_status',{p_kind:scope.kind,p_atlas_id:scope.atlasId})
    .setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  return !error&&Array.isArray(data)?(data[0] as Submission|undefined)??null:null;
}

export async function sendDescriptionSubmission(scope:ClaimScope,accountId:string,draft:Proposal,signal:AbortSignal) {
  const identity=await verifiedSession(accountId,signal);
  if(!identity?.confirmed||signal.aborted)throw new DescriptionSubmissionAccessError('Accesso non disponibile.');
  const {data,error}=await supabase.rpc('cima_org_submit_description_proposal',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_assignment:draft.assignment,p_revision:draft.revision,
  }).setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if(error?.code==='PT409')throw new Error('La bozza è cambiata. Riapri la scheda prima di inviarla.');
  if(error?.code==='42501')throw new DescriptionSubmissionAccessError('L’incarico non è più attivo. La proposta non è stata inviata.');
  if(error||!Array.isArray(data)||data[0]?.revision!==draft.revision)throw new Error('Invio non confermato. Controlla lo stato prima di riprovare.');
  return data[0] as Submission;
}

export async function listDescriptionSubmissions(target:Target,signal:AbortSignal) {
  const {data,error}=await supabase.rpc('cima_admin_description_proposals',{p_kind:target.kind,p_atlas_id:target.atlas_id}).abortSignal(signal);
  if(error)throw new Error('Lista non disponibile.');
  return data as PendingProposal[];
}

export async function reviewDescriptionSubmission(target:Target,proposal:PendingProposal,decision:'adopt'|'reject',entry:Entry|null,note:string,signal:AbortSignal) {
  const {data,error}=await supabase.rpc('cima_admin_review_description_proposal',{
    p_kind:target.kind,p_atlas_id:target.atlas_id,p_submission:proposal.id,p_decision:decision,
    p_expected_revision_id:entry?.revision_id??null,p_note:note.trim(),
  }).abortSignal(signal);
  if(error?.code==='PT409')throw new Error('La proposta o la revisione della scheda non è più corrente. Riapri questa scheda prima di decidere.');
  if(error||!data||(decision==='adopt'&&!data.entry))throw new Error('Esito non confermato.');
  return (data.entry??null) as Entry|null;
}
