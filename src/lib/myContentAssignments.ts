import {supabase} from './api';
import {canonicalClaimScope, verifiedSession, type ClaimScope} from './organizationClaimRequest';

export const MY_ASSIGNMENT_PAGE_SIZE = 20;
export type MyAssignment = {
  id:string; kind:ClaimScope['kind']; atlasId:string; role:'manager'|'editor'; displayName:string; slug:string;
};
export type MyAssignmentsPage = {items:MyAssignment[]; hasNext:boolean};
export type MyAssignmentsLoad = (accountId:string,page:number,signal:AbortSignal)=>Promise<MyAssignmentsPage>;

export const readMyAssignments:MyAssignmentsLoad = async (accountId,page,signal)=>{
  if (!Number.isSafeInteger(page) || page<0 || page>500) throw Error('Pagina non disponibile.');
  const identity=await verifiedSession(accountId,signal);
  if (!identity?.confirmed || signal.aborted) throw Error('Account non verificato.');
  const time=new Date().toISOString();
  const start=page*MY_ASSIGNMENT_PAGE_SIZE;
  const {data,error}=await supabase.from('cima_org_assignments')
    .select('id,kind,atlas_id,role,cima_org_targets!inner(kind,atlas_id,slug,display_name,active)')
    .eq('user_id',accountId).is('revoked_at',null).lte('valid_from',time)
    .or('valid_until.is.null,valid_until.gt.'+time)
    .eq('cima_org_targets.active',true)
    .order('created_at',{ascending:false}).order('id',{ascending:false})
    .range(start,start+MY_ASSIGNMENT_PAGE_SIZE)
    .setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
  if (error || signal.aborted || !Array.isArray(data)) throw Error('Incarichi non disponibili.');
  const items = (data as unknown[]).slice(0,MY_ASSIGNMENT_PAGE_SIZE).map((raw):MyAssignment=>{
    const row=(raw && typeof raw==='object') ? raw as Record<string,unknown> : {};
    const joined=row.cima_org_targets;
    const target=(joined && typeof joined==='object' && !Array.isArray(joined)) ? joined as Record<string,unknown> : {};
    const {id,kind,atlas_id:atlasId,role}=row;
    if (typeof id!=='string' || (kind!=='gym'&&kind!=='cai'&&kind!=='refuge') ||
      typeof atlasId!=='string' || (role!=='manager'&&role!=='editor') ||
      !canonicalClaimScope({kind,atlasId}) || target.active!==true || target.kind!==kind ||
      target.atlas_id!==atlasId || typeof target.slug!=='string' ||
      target.slug.length>160 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(target.slug) ||
      typeof target.display_name!=='string'|| !target.display_name.trim()) throw Error('Incarichi non verificabili.');
    return {id,kind,atlasId,role,slug:target.slug,displayName:target.display_name};
  });
  return {items,hasNext:data.length>MY_ASSIGNMENT_PAGE_SIZE};
};
