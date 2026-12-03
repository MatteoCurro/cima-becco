import { supabase } from './api';

export type OrganizationKind = 'gym' | 'cai';
export type AssignmentRole = 'manager' | 'editor';
export interface Target { kind: OrganizationKind; atlas_id: string; display_name: string; slug: string; active: boolean }
export interface Claim { id: string; kind: OrganizationKind; atlas_id: string; requester_id: string; evidence_note: string; status: 'requested' | 'approved' | 'rejected' | 'withdrawn'; created_at: string; reviewed_at: string | null }
export interface Assignment { id: string; kind: OrganizationKind; atlas_id: string; user_id: string; role: AssignmentRole; revoked_at: string | null; valid_from: string; valid_until: string | null }
export interface ExactAccount { user_id: string; email: string }

export const claimStatus = { requested: 'In verifica', approved: 'Approvata', rejected: 'Respinta', withdrawn: 'Ritirata' } as const;
export const roleLabel = { manager: 'Responsabile', editor: 'Redattore' } as const;
export const siteRoute = (name: string) => import.meta.env.BASE_URL + name + '/';
export const targetKey = (kind: OrganizationKind, id: string) => kind + ':' + id;
export const activeAssignment = (a: Assignment, now = Date.now()) => !a.revoked_at && Date.parse(a.valid_from) <= now && (!a.valid_until || Date.parse(a.valid_until) > now);
const take = <T>(r: { data: unknown; error: unknown }): T => {
  if (r.error) throw new Error('Operazione non disponibile. Riprova o verifica i permessi.');
  return r.data as T;
};
const claimCols = 'id,kind,atlas_id,requester_id,evidence_note,status,created_at,reviewed_at';
const assignmentCols = 'id,kind,atlas_id,user_id,role,valid_from,valid_until,revoked_at';

export async function activeTarget(kind: OrganizationKind, id: string) {
  return take<Target | null>(await supabase.from('cima_org_targets').select('kind,atlas_id,display_name,slug,active').eq('kind',kind).eq('atlas_id',id).eq('active',true).maybeSingle());
}
export async function ownClaims(user: string, kind: OrganizationKind, id: string) {
  return take<Claim[]>(await supabase.from('cima_org_claims').select('id,kind,atlas_id,requester_id,status,created_at,reviewed_at').eq('requester_id',user).eq('kind',kind).eq('atlas_id',id).order('created_at',{ascending:false}));
}
export async function requestClaim(kind: OrganizationKind, id: string, evidence: string) {
  take(await supabase.rpc('cima_org_request_claim',{p_kind:kind,p_atlas_id:id,p_evidence_note:evidence}));
}
export async function isOrganizationAdmin() {
  return take<boolean>(await supabase.rpc('cima_org_is_admin')) === true;
}
export async function adminQueues() {
  const [claims, targets, assignments] = await Promise.all([
    supabase.from('cima_org_claims').select(claimCols).eq('status','requested').order('created_at',{ascending:true}).limit(100),
    supabase.from('cima_org_targets').select('kind,atlas_id,slug,display_name,active').eq('active',true).order('display_name').limit(1000),
    supabase.from('cima_org_assignments').select(assignmentCols).is('revoked_at',null).order('created_at',{ascending:false}).limit(100),
  ]);
  return { claims:take<Claim[]>(claims), targets:take<Target[]>(targets), assignments:take<Assignment[]>(assignments).filter(a => activeAssignment(a)) };
}
export async function reviewClaim(id: string, decision: 'approved' | 'rejected', note: string, role: AssignmentRole) {
  take(await supabase.rpc('cima_org_review_claim',{p_claim_id:id,p_decision:decision,p_review_note:note,p_role:role}));
}
export async function lookupAccount(email: string) {
  return take<ExactAccount[]>(await supabase.rpc('cima_org_lookup_account',{p_email:email}))[0] ?? null;
}
export async function assign(target: Target, user: string, role: AssignmentRole, reason: string) {
  take(await supabase.rpc('cima_org_assign',{p_kind:target.kind,p_atlas_id:target.atlas_id,p_user_id:user,p_role:role,p_reason:reason}));
}
export async function revoke(id: string, reason: string) {
  take(await supabase.rpc('cima_org_revoke',{p_assignment_id:id,p_reason:reason}));
}
