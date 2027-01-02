import {legacyPersonIdentity,isPersonDescriptionOnly,isIndependentPersonDescription} from './legacy_person_catalog.mjs';
import {routeSourceKinds} from './route_source_contract.mjs';
import {routePublicPath,isRouteDescriptionOnly} from './route_catalog.mjs';
import {compactRouteProjection} from './stage_proof_contract.mjs';
import {resolveRouteSources} from './route_source.ts';
/** Pass a typed JSONB parameter, not a pre-serialized JSON string. postgres.js
 * serializes typed parameters itself, including with prepare:false. */
export function jsonArrayParameter(tx:any,rows:unknown[]){
 if(!Array.isArray(rows))throw Error('Release JSON parameter must be an array');
 return tx.json(rows);
}
/** Pure release membership validation; database access is limited to three set-based lookups.
 * Transaction and locks are owned by the caller. No writes or public activation here.
 */
export async function buildStageMembers(tx:any,requests:any[],byId:Map<any,any>,files:any[]=[]){
 return buildStageMembersFromProof(tx,requests,byId,compactRouteProjection(files));
}
export async function buildStageMembersFromProof(tx:any,requests:any[],byId:Map<any,any>,routeProjection:any){
   // Fetch proof and history for the entire candidate in fixed round trips.
   // Preserve the exact identity, rights, slug, clash and historical-path gates.
   const additions=requests.filter((q:any)=>{
    const row:any=byId.get(q.request_id);
    const addition=row.publication_state==='draft';
    if(addition!==Boolean(q.new_identity))throw Error('new identity mismatch');
    return addition;
   }).map((q:any)=>{const row:any=byId.get(q.request_id);return {entity_id:q.entity_id,kind:row.kind,atlas_id:row.atlas_id,public_path:q.public_path??null};});
   const summitAdditions=additions.filter((a:any)=>a.kind==='summit'&&/^c2c:waypoint:[1-9][0-9]*$/.test(a.atlas_id));
   const personAdditions=additions.filter((a:any)=>a.kind==='person');
   const routeAdditions=additions.filter((a:any)=>routeSourceKinds.has(a.kind));
   const routeRequests=requests.filter((q:any)=>routeSourceKinds.has(byId.get(q.request_id)?.kind));
   if(routeRequests.length!==routeAdditions.length)throw Error('Route cumulative identity projection required');
   const routeProof=await resolveRouteSources(tx,routeRequests.map((q:any)=>q.request_id));
   const revisedRoutes=routeRequests.filter((q:any)=>q.revision_id!==null);
   const editorialProof=revisedRoutes.length?await tx.unsafe(
    "select q.request_id,q.queued_content,q.queued_fields,q.editorial_snapshot,m.public_path from cima_atlas_v2_private.publication_queue_effective_v1 q join cima_atlas_v2_private.release_members m on m.entity_id=q.entity_id join cima_atlas_v2_private.release_head h on h.active_sha=m.export_sha256 and h.singleton where q.request_id=any($1::uuid[]) and q.snapshot_valid and m.public_path is not null",
    [revisedRoutes.map((q:any)=>q.request_id)]):[];
   const editorialByRequest=new Map(editorialProof.map((p:any)=>[p.request_id,p]));
   for(const q of revisedRoutes){
    const p:any=editorialByRequest.get(q.request_id);
    if(!p||p.public_path!==q.public_path||!isRouteDescriptionOnly(p.queued_content,p.queued_fields,p.editorial_snapshot)||JSON.stringify(p.queued_content)!==JSON.stringify(q.legacy_content)||JSON.stringify(p.editorial_snapshot)!==JSON.stringify(q.editorial_snapshot))throw Error('Invalid active route editorial membership');
   }
   if(routeProjection.fileCount!==(routeRequests.length?1:0))throw Error('Invalid route dataset membership');
   const routeRows=routeProjection.rows;
   if(routeRows.length!==routeRequests.length)throw Error('Incomplete route catalog membership');
   const routeProofByEntity=new Map(routeProof.map((p:any)=>[p.entity_id,p]));
   const routeRowsById=new Map(routeRows.map((r:any)=>[r.id,r]));
   const proofRows=summitAdditions.length?await tx.unsafe(
    "with requested as (select * from jsonb_to_recordset($1::jsonb) as a(entity_id uuid,atlas_id text,public_path text)) select distinct on (a.entity_id) a.entity_id,d.payload from requested a join cima_atlas_v2_private.import_batch_items i on i.canonical_entity_id=a.entity_id join cima_atlas_v2_private.import_batches b using(import_batch_id) join cima_atlas_v2_private.entity_data d on d.entity_id=a.entity_id join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id where i.decision='create_draft' and b.state='sealed' and b.mapping_version='summit-full-catalog-crosswalk-v1' and d.origin='external' and s.provider='camptocamp' and s.document_kind='waypoint' and s.external_id=split_part(a.atlas_id,':',3) and s.territorial_scope='italy_reference_point' and s.rights->>'id'='CC-BY-SA-3.0' order by a.entity_id,i.item_id",
    [jsonArrayParameter(tx,summitAdditions)]):[];
   const personProof=personAdditions.length?await tx.unsafe(
    "with requested as (select * from jsonb_to_recordset($1::jsonb) as a(entity_id uuid,atlas_id text,public_path text)) select a.entity_id,e.display_name,d.payload,s.provider,s.external_id,q.request_id,q.queued_content,q.queued_fields,q.editorial_snapshot from requested a join public.cima_atlas_entities e on e.entity_id=a.entity_id and e.kind='person' and e.atlas_id=a.atlas_id join cima_atlas_v2_private.entity_data d on d.entity_id=e.entity_id join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id join cima_atlas_v2_private.publication_queue_effective_v1 q on q.entity_id=a.entity_id where q.snapshot_valid and d.origin='external' and s.provider in ('people-atlas-v1','alpinismo-v9') and s.document_kind='person' and s.external_id='person:'||split_part(a.atlas_id,':',2)",
    [jsonArrayParameter(tx,personAdditions)]):[];
   const peopleByEntity=new Map(personProof.map((r:any)=>[r.entity_id,r]));
   const historyRows=additions.length?await tx.unsafe(
    "select distinct on (m.entity_id) m.entity_id,m.public_path,m.draft_path from cima_atlas_v2_private.release_members m where m.entity_id=any($1::uuid[]) and m.public_path is not null order by m.entity_id,m.export_sha256",
    [additions.map((a:any)=>a.entity_id)]):[];
   const uniqueAdditions=[...summitAdditions,...routeAdditions,...personAdditions];
   const clashes=uniqueAdditions.length?await tx.unsafe(
    "with requested as (select * from jsonb_to_recordset($1::jsonb) as a(entity_id uuid,public_path text)) select a.entity_id from requested a where exists(select 1 from public.cima_atlas_entities e where e.path=a.public_path and e.entity_id<>a.entity_id) or exists(select 1 from cima_atlas_v2_private.release_members m where m.public_path=a.public_path and m.entity_id<>a.entity_id)",
    [jsonArrayParameter(tx,uniqueAdditions)]):[];
   const proofByEntity=new Map(proofRows.map((r:any)=>[r.entity_id,r.payload]));
   const historyByEntity=new Map(historyRows.map((r:any)=>[r.entity_id,r]));
   const clashing=new Set(clashes.map((r:any)=>r.entity_id));
   const members=[];
   for(const q of requests){
    const row:any=byId.get(q.request_id);const addition=row.publication_state==='draft';
    let draftPath=null;
    if(addition){
     const previous:any=historyByEntity.get(row.entity_id);
     const summitId=row.kind==='summit'&&/^c2c:waypoint:[1-9][0-9]*$/.test(row.atlas_id)?row.atlas_id.split(':').at(-1):null;
     if(summitId){
      if(typeof q.public_path!=='string'||!/^\/cime\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(q.public_path)||/^\/cime\/c2c-[1-9][0-9]*\/$/.test(q.public_path))throw Error('unapproved summit path');
      const p:any=proofByEntity.get(row.entity_id);if(!p)throw Error('summit provenance missing');
      const base=String(p.name??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100).replace(/-+$/,'');
      const collision=base+'-'+String(p.facts.elevation).replace(/\./g,'-')+'m-'+Math.round(p.lat*100000)+'-'+Math.round(p.lon*100000);
      if(!base||!['/cime/'+base+'/','/cime/'+collision+'/'].includes(q.public_path))throw Error('invalid summit speaking permalink');
      if(previous&&previous.public_path!==q.public_path)throw Error('summit permalink changed');
      if(clashing.has(row.entity_id))throw Error('summit path already used');
     }else if(row.kind==='person'){
      const proof:any=peopleByEntity.get(row.entity_id),expected=legacyPersonIdentity(row.atlas_id);
      if(!proof||!expected||proof.request_id!==q.request_id||!isPersonDescriptionOnly(proof.queued_content,proof.queued_fields,proof.editorial_snapshot)||!isIndependentPersonDescription(proof.queued_content,proof.payload)||JSON.stringify(proof.queued_content)!==JSON.stringify(q.legacy_content)||JSON.stringify(proof.editorial_snapshot)!==JSON.stringify(q.editorial_snapshot)||proof.display_name!==expected.name||proof.payload.name!==expected.name||proof.payload.id!=='person:'+row.atlas_id.split(':')[1]||q.public_path!==expected.path||clashing.has(row.entity_id)||(previous&&previous.public_path!==q.public_path))throw Error('Invalid existing public person membership');
     }else if(routeSourceKinds.has(row.kind)){
      const p:any=routeProofByEntity.get(row.entity_id),r:any=routeRowsById.get(row.atlas_id);
      if(!p||!r||r.name!==p.title||r.kind!==row.kind||r.source.sourceSha256!==p.sha256||r.geometryFacts.pointCount!==p.points||r.geometryFacts.segmentCount!==p.parts||q.public_path!==routePublicPath(row.kind,row.atlas_id,p.title)||clashing.has(row.entity_id)||(previous&&previous.public_path!==q.public_path))throw Error('Invalid approved route membership');
     }else if(!['climbing_crag','climbing_sector','climbing_route'].includes(row.kind)||typeof q.public_path!=='string'||!q.public_path.endsWith('/scheda-'+row.entity_id+'/')&&q.public_path!=='/falesie/scheda-'+row.entity_id+'/')throw Error('unapproved public path');
     draftPath=previous?.draft_path??row.path;
    }
    members.push({request_id:q.request_id,entity_id:q.entity_id,public_path:addition?q.public_path:null,draft_path:draftPath});
   }

 return members;
}
