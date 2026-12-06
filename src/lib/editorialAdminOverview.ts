import {supabase} from './api';
import {canonicalClaimScope,verifiedSession,type ClaimScope} from './organizationClaimRequest';

export type AdminView = 'overview'|'claims'|'assignments';
type Role = 'manager'|'editor';
type Row = ClaimScope & {id:string; name:string; date:string};
export type AdminClaim = Row;
export type AdminAssignment = Row & {role:Role; userId:string; publicName:string|null; endsAt:string|null};
export type AdminResult =
  | {view:'overview'; claims:number; managers:number; editors:number; targets:number}
  | {view:'claims'; rows:AdminClaim[]; count:number}
  | {view:'assignments'; rows:AdminAssignment[]; count:number};
export const ADMIN_PAGE_SIZE=20;
const adminViews = {overview:'panoramica',claims:'riscatti',assignments:'incarichi'} as const;
const unavailable='Non riesco a caricare questi dati amministrativi. Riprova.';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function readAdminOverviewView(search:string):AdminView|null {
  const params=new URLSearchParams(search);
  if(params.has('tipo')||params.has('scheda'))return null;
  const keys=params.getAll('vista');
  if(!keys.length)return null;
  return keys.length===1 ? (Object.keys(adminViews) as AdminView[]).find(view=>adminViews[view]===keys[0])??null : null;
}

export function adminOverviewHref(view:AdminView){
  return import.meta.env.BASE_URL+'amministrazione/?'+new URLSearchParams({vista:adminViews[view]});
}

type SummaryRaw={id:string;kind:string;atlas_id:string;target:{display_name:string}|{display_name:string}[]|null};
function scope(row:SummaryRaw,date:string):Row {
  const target=Array.isArray(row.target)?(row.target.length===1?row.target[0]:null):row.target;
  if((row.kind!=='gym'&&row.kind!=='cai')||!canonicalClaimScope({kind:row.kind,atlasId:row.atlas_id})||
    !uuid.test(row.id)||typeof target?.display_name!=='string'||!target.display_name.trim()||
    !Number.isFinite(Date.parse(date)))throw Error(unavailable);
  return {id:row.id,kind:row.kind,atlasId:row.atlas_id,name:target.display_name,date};
}

function countOf(result:{count:number|null;error:unknown}){
  if(result.error||result.count===null||!Number.isSafeInteger(result.count)||result.count<0)throw Error(unavailable);
  return result.count;
}

/** All requests use the same verified account; the underlying owner-or-admin RLS remains authoritative. */
export async function readAdminOverview(accountId:string,view:AdminView,page:number,signal:AbortSignal):Promise<AdminResult>{
  if(signal.aborted||!Number.isSafeInteger(page)||page<0||page>50000)throw Error(unavailable);
  const identity=await verifiedSession(accountId,signal);
  if(!identity?.confirmed||signal.aborted)throw Error(unavailable);
  const header='Bearer '+identity.token;
  const admin=async()=>await supabase.rpc('cima_org_is_admin').setHeader('Authorization',header).abortSignal(signal);
  const allowed=await admin();
  if(allowed.error||allowed.data!==true||signal.aborted)throw Error(unavailable);
  const edge=new Date().toISOString();
  const start=page*ADMIN_PAGE_SIZE,end=start+ADMIN_PAGE_SIZE-1;
  const claims=(head=false)=>supabase.from('cima_org_claims')
    .select('id,kind,atlas_id,created_at,target:cima_org_targets!inner(display_name)',{count:'exact',head})
    .eq('status','requested').setHeader('Authorization',header).abortSignal(signal);
  const assignments=(head=false)=>supabase.from('cima_org_assignments')
    .select('id,kind,atlas_id,user_id,role,valid_from,valid_until,target:cima_org_targets!inner(display_name)',{count:'exact',head})
    .is('revoked_at',null).lte('valid_from',edge).or('valid_until.is.null,valid_until.gt.'+edge)
    .setHeader('Authorization',header).abortSignal(signal);
  let result:AdminResult;
  if(view==='overview'){
    const [claimsCount,managers,editors,targets]=await Promise.all([
      claims(true),assignments(true).eq('role','manager'),assignments(true).eq('role','editor'),
      supabase.from('cima_org_targets').select('atlas_id',{count:'exact',head:true}).eq('active',true)
        .setHeader('Authorization',header).abortSignal(signal),
    ]);
    result={view,claims:countOf(claimsCount),managers:countOf(managers),editors:countOf(editors),targets:countOf(targets)};
  }else if(view==='claims'){
    const rows=await claims().order('created_at',{ascending:true}).order('id').range(start,end);
    if(!Array.isArray(rows.data))throw Error(unavailable);
    result={view,count:countOf(rows),rows:rows.data.map(row=>scope(row,row.created_at))};
  }else{
    const rows=await assignments().order('valid_from',{ascending:false}).order('id').range(start,end);
    if(!Array.isArray(rows.data))throw Error(unavailable);
    const count=countOf(rows);
    const ids=[...new Set(rows.data.map(r=>r.user_id))];
    if(ids.some(id=>!uuid.test(id)))throw Error(unavailable);
    const names=new Map<string,string>();
    if(ids.length){
      const profiles=await supabase.from('cima_public_profiles').select('user_id,display_name')
        .eq('is_public',true).in('user_id',ids).setHeader('Authorization',header).abortSignal(signal);
      if(!profiles.error)for(const item of profiles.data??[]){
        if(ids.includes(item.user_id)&&typeof item.display_name==='string'&&item.display_name.trim())names.set(item.user_id,item.display_name);
      }
    }
    result={view,count,rows:rows.data.map(row=>{
      if((row.role!=='manager'&&row.role!=='editor')||
        (row.valid_until!==null&&!Number.isFinite(Date.parse(row.valid_until))))throw Error(unavailable);
      return {...scope(row,row.valid_from),role:row.role,userId:row.user_id,publicName:names.get(row.user_id)??null,endsAt:row.valid_until};
    })};
  }
  // An owner can still read their own rows after losing admin rights. Do not present
  // a result as a global view if the server gate changed while loading.
  const stillAllowed=await admin();
  if(stillAllowed.error||stillAllowed.data!==true||signal.aborted)throw Error(unavailable);
  return result;
}
