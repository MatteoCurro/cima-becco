import { supabase } from './api';

export type ClaimScope = {kind: 'gym' | 'cai' | 'refuge'; atlasId: string};
export type ClaimStatus = 'requested' | 'approved' | 'rejected' | 'withdrawn';
export type ClaimSnapshot = {status: ClaimStatus};
export type ClaimAccess =
  | {mode: 'inactive'} | {mode: 'error'} | {mode: 'unverified'} | {mode: 'assigned'}
  | {mode: 'ready'; own: ClaimSnapshot | null};
export type ClaimResult = 'requested' | 'duplicate' | 'unverified' | 'assigned' | 'unavailable';

export function canonicalClaimScope({kind, atlasId}: ClaimScope): boolean {
  return typeof atlasId === 'string' && atlasId.length <= 160 &&
    (kind === 'gym' ? /^it-gym-[0-9]+$/.test(atlasId)
      : kind === 'cai' ? /^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$/.test(atlasId)
      : kind === 'refuge' && /^(?:osm:(?:node|way|relation):[1-9]\d*|cai:[1-9]\d*)$/.test(atlasId));
}

export async function verifiedSession(accountId: string, signal: AbortSignal) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (signal.aborted || error || !session || session.user.id !== accountId) return null;
  // Validate this exact credential through GoTrue; do not treat any metadata as evidence of delegation.
  const token = session.access_token;
  const { data, error: accountError } = await supabase.auth.getUser(token);
  if (signal.aborted || accountError || data.user?.id !== accountId || data.user.is_anonymous) return null;
  return { token, confirmed: Boolean(data.user.email_confirmed_at) };
}

export async function readOwnClaim(scope: ClaimScope, accountId: string, signal: AbortSignal): Promise<ClaimAccess> {
  if (!canonicalClaimScope(scope)) return {mode:'inactive'};
  const identity = await verifiedSession(accountId, signal);
  if (!identity || signal.aborted) return {mode:'inactive'};
  const auth = 'Bearer ' + identity.token;
  if (scope.kind === 'refuge' && !identity.confirmed) return {mode:'unverified'};
  if (scope.kind === 'refuge') {
    const result = await supabase.rpc('cima_org_ensure_refuge_target',{p_atlas_id:scope.atlasId}).setHeader('Authorization',auth).abortSignal(signal);
    if (result.error || result.data !== true) return {mode:'inactive'};
  }
  const target = await supabase.from('cima_org_targets').select('atlas_id')
    .eq('kind', scope.kind).eq('atlas_id', scope.atlasId).eq('active', true)
    .setHeader('Authorization',auth).abortSignal(signal).maybeSingle();
  if (target.error) throw new Error('Claim target unavailable');
  if (signal.aborted || target.data?.atlas_id !== scope.atlasId) return {mode:'inactive'};
  if (!identity.confirmed) return {mode:'unverified'};
  const now = new Date().toISOString();
  const assignment = await supabase.from('cima_org_assignments').select('id')
    .eq('kind',scope.kind).eq('atlas_id',scope.atlasId).eq('user_id',accountId)
    .is('revoked_at',null).lte('valid_from',now).or('valid_until.is.null,valid_until.gt.'+now)
    .setHeader('Authorization',auth).abortSignal(signal).limit(1);
  if (assignment.error) throw new Error('Assignment unavailable');
  if (assignment.data?.length) return {mode:'assigned'};
  const { data, error } = await supabase.from('cima_org_claims').select('status')
    .eq('kind',scope.kind).eq('atlas_id',scope.atlasId).eq('requester_id',accountId)
    .order('created_at',{ascending:false}).limit(1)
    .setHeader('Authorization',auth).abortSignal(signal).maybeSingle();
  if (error) throw new Error('Claim status unavailable');
  const status = data?.status;
  if (data && status !== 'requested' && status !== 'approved' && status !== 'rejected' && status !== 'withdrawn') {
    throw new Error('Claim status not recognized');
  }
  return {mode:'ready',own:status ? {status} : null};
}

export async function sendOwnClaim(scope: ClaimScope, accountId: string, evidence: string,
    signal: AbortSignal): Promise<ClaimResult> {
  const note = evidence.trim();
  if (!canonicalClaimScope(scope) || note.length < 10 || note.length > 1500) return 'unavailable';
  const identity = await verifiedSession(accountId,signal);
  if (!identity || signal.aborted) return 'unavailable';
  if (!identity.confirmed) return 'unverified';
  const { data, error } = await supabase.rpc('cima_org_request_claim',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_evidence_note:note,
  }).setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if (error?.code === '23505') return 'duplicate';
  if (error?.code === '42501') return 'unverified';
  if (error?.code === '22023' && error.message === 'account already assigned') return 'assigned';
  const row = Array.isArray(data) && data.length === 1 ? data[0] : data;
  return !signal.aborted && !error && row?.status === 'requested' && row.requester_id === accountId &&
    row.kind === scope.kind && row.atlas_id === scope.atlasId ? 'requested' : 'unavailable';
}
