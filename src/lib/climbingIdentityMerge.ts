/** M5 — identity-first, non-destructive reconciliation preflight.
 *
 * The only applicable merge is a reviewed COMMUNITY identity -> existing G1
 * identity of the same kind. G1 records, source media, user ticks and revision
 * history are never rewritten. Any ambiguity FAILS CLOSED in the browser and
 * again inside the database approval RPC.
 */
import type {CuratedClimbingRow,CuratedClimbingKind} from './climbingCurated';
import type {ClimbingState} from './climbingContributions';
import {findPotentialClimbingDuplicates} from './climbingDuplicateCheck';

export type ClimbingIdentityMergeStatus='pending'|'approved'|'rejected'|'reverted';
export type ClimbingIdentityMerge={
  id:string;source_id:string;target_id:string;entity_kind:CuratedClimbingKind;
  source_version:number;status:ClimbingIdentityMergeStatus;
  evidence_url:string;reason:string;
  author_id:string|null;reviewer_id:string|null;
  reviewer_note:string|null;target_path:string|null;
  target_name:string|null;reviewed_at:string|null;created_at:string;
};
/** Public alias projection: deliberately has no author/reviewer UUID or private evidence. */
export type ClimbingCanonicalAlias={
  source_id:string;target_id:string;entity_kind:CuratedClimbingKind;
  source_version:number;target_name:string;target_path:string;
  merge_id:string;reviewed_at:string;
};
export type ClimbingIdentityAudit={
  id:number;merge_id:string;event:'submitted'|'approved'|'rejected'|'reverted';
  before_status:ClimbingIdentityMergeStatus|null;
  after_status:ClimbingIdentityMergeStatus;
  source_version:number;actor_id:string|null;
  source_snapshot:Record<string,unknown>|null;
  canonical_snapshot:Record<string,unknown>|null;
  reason:string;created_at:string;
};
export type ClimbingIdentityPreflight={
  sourceId:string;targetId:string;kind:CuratedClimbingKind;
  sourceName:string;targetName:string;targetPath:string|null;
  sourceVersion:number|null;blockers:string[];warnings:string[];
  linkedCommunityChildren:string[];
  /** A validated candidate never grants the right to merge automatically. */
  canPropose:boolean;canApproveWithManualReview:boolean;
};
const COMMUNITY=/^community:(site|sector|subsector|route):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Genuine G1 IDs include cragguide:/crags/<site>/<sector> and route UUIDs.
const G1=/^cragguide:(?:\/crags\/[a-z0-9-]+(?:\/[a-z0-9-]+)*|[a-z0-9:_-]{2,130})$/;
export function isCommunityClimbingIdentity(id:string,kind?:CuratedClimbingKind){
  const found=COMMUNITY.exec(id);
  return Boolean(found&&(!kind||found[1]===kind));
}
export function isG1ClimbingIdentity(id:string){return G1.test(id);}
export function readCanonicalAliases(
  records:readonly ClimbingCanonicalAlias[],
  validG1:readonly CuratedClimbingRow[],
  states:readonly ClimbingState[],
):Map<string,{canonicalId:string;canonicalPath:string}>{
  const catalog=new Map(validG1.map(r=>[r.id,r]));
  const versions=new Map(states.map(r=>[r.entity_id,r.version]));
  const resolved=new Map<string,{canonicalId:string;canonicalPath:string}>();
  // Caller must provide canonical G1 paths explicitly; never guess URL from a
  // source name. Invalid/missing aliases must not hide a community record.
  for(const merge of records){
    if(!isCommunityClimbingIdentity(merge.source_id,
      merge.entity_kind)||!isG1ClimbingIdentity(merge.target_id))continue;
    const target=catalog.get(merge.target_id);
    if(!target||target.kind!==merge.entity_kind||
      versions.get(merge.source_id)!==merge.source_version||!merge.target_path||
      !merge.target_path.startsWith('/falesie/'))continue;
    // The path is never authoritative: the caller must match the current
    // canonical permalink registry before redirecting.
    if(resolved.has(merge.source_id)){
      resolved.delete(merge.source_id);continue;
    }
    resolved.set(merge.source_id,{canonicalId:target.id,
      canonicalPath:merge.target_path});
  }
  return resolved;
}
export function preflightClimbingIdentityMerge(args:{
  sourceId:string;targetId:string;kind:CuratedClimbingKind;
  catalog:readonly CuratedClimbingRow[];states:readonly ClimbingState[];
  currentMerges:readonly ClimbingIdentityMerge[];
  canonicalPath:(id:string)=>string|null;
}):ClimbingIdentityPreflight{
  const {sourceId,targetId,kind,catalog,states,currentMerges,canonicalPath}=args;
  const blockers:string[]=[],warnings:string[]=[];
  // M5 stage 1: the only public community dossier with a stable navigable
  // lifecycle is a crag/site. Keep route/sector aliases locked until their
  // public dossier, relation graph and rollback work end-to-end.
  if(kind!=='site')blockers.push(
    'Per il momento sono riconciliabili solo le falesie community. Settori e vie richiedono un flusso di migrazione dedicato.');
  const source=states.find(s=>s.entity_id===sourceId);
  const target=catalog.find(r=>r.id===targetId);
  if(!isCommunityClimbingIdentity(sourceId,kind))blockers.push(
    'L’origine deve essere una scheda community approvata dello stesso tipo.');
  if(!source||source.entity_kind!==kind||!Number.isInteger(source.version)||
    source.version<1)blockers.push('Origine non pubblicata o versione non valida.');
  if(!isG1ClimbingIdentity(targetId)||!target||target.kind!==kind)
    blockers.push('Destinazione non presente come identità G1 dello stesso tipo.');
  const targetPath=target?canonicalPath(targetId):null;
  if(!targetPath||!targetPath.startsWith('/falesie/'))
    blockers.push('Permalink canonico non disponibile.');
  if(sourceId===targetId)blockers.push('Una scheda non può essere unita a sé stessa.');
  if(currentMerges.some(m=>m.source_id===sourceId&&
    ['pending','approved'].includes(m.status)))
    blockers.push('Esiste già una riconciliazione aperta o approvata per questa identità.');
  const children=states.filter(row=>row.entity_id!==sourceId&&
    row.facts.parentId===sourceId).map(row=>row.entity_id);
  if(children.length)blockers.push(
    'La scheda possiede elementi figli: serve una revisione delle relazioni, non un alias automatico.');
  const sourceName=String(source?.facts.name??'');
  if(source&&target){
    const hits=findPotentialClimbingDuplicates({
      name:sourceName,kind,point:typeof source.facts.latitude==='number'&&
        typeof source.facts.longitude==='number'
        ?{lat:source.facts.latitude,lng:source.facts.longitude}:null,
      parentId:typeof source.facts.parentId==='string'
        ?source.facts.parentId:null,
    },[{id:target.id,kind:target.kind,name:target.name,parentId:target.parentId,
      point:target.point?{lat:target.point.lat,lng:target.point.lon}:null}],1);
    if(!hits.length)warnings.push(
      'Nessuna corrispondenza automatica: richiedere prove documentali di identità.');
    else warnings.push('La somiglianza di nome/posizione è un indizio, non prova del merge.');
    const protectedFields=['gradeReported','gradeSystemReported','lengthReportedM',
      'boltsCountReported','pitchesReported','rockTypeReported','boltingTypeReported'];
    for(const field of protectedFields){
      const community=source.facts[field as keyof typeof source.facts];
      const verified=target[field as keyof CuratedClimbingRow];
      if(community!=null&&verified!=null&&String(community)!==String(verified)){
        warnings.push('Dati divergenti ('+field+'): NON sono trasferiti alla scheda G1.');
      }
    }
  }
  warnings.push('Prima dell’approvazione il server controlla revisioni, tick, foto e permessi.');
  return {sourceId,targetId,kind,sourceName,targetName:target?.name??'',
    targetPath:targetPath??null,sourceVersion:source?.version??null,
    blockers,warnings,linkedCommunityChildren:children,
    canPropose:blockers.length===0,canApproveWithManualReview:blockers.length===0};
}
/** A canonical redirect is permitted only with same source version, an active
 * reviewed alias and a path matching the current G1 permalink registry.
 * Returning null keeps the legacy community URL accessible.
 */
export function resolveClimbingCanonicalRedirect(
  sourceId:string,
  aliases:ReadonlyMap<string,{canonicalId:string;canonicalPath:string}>,
  canonicalPath:(id:string)=>string|null,
):string|null{
  const alias=aliases.get(sourceId);
  if(!alias)return null;
  const actual=canonicalPath(alias.canonicalId);
  return actual===alias.canonicalPath&&actual.startsWith('/falesie/')
    ?actual:null;
}
