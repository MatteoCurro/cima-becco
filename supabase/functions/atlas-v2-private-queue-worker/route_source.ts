import {assertRouteSourceMetadata} from './route_source_contract.mjs';
// This query is anchored to the effective queue request, not a caller-supplied object key.
// All proof rows must agree with the sealed import, canonical identity, geometry and private asset.
export const routeSourceQuery = `select q.request_id,q.entity_id,q.payload->>'name' as title,q.kind,q.atlas_id,s.content_sha256 as sha256,a.storage_key as key,
 a.metadata->>'stored_sha256' as stored_sha256,(a.metadata->>'bytes')::int as bytes,(a.metadata->>'stored_bytes')::int as stored_bytes,
 s.territorial_scope as scope,(c.geometry_summary->>'points')::int as points,(c.geometry_summary->>'parts')::int as parts
 from cima_atlas_v2_private.publication_queue_effective_v1 q
 join cima_atlas_v2_private.entity_data d using(entity_id)
 join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id
 join cima_atlas_v2_private.import_candidates c on c.source_id=s.source_id
 join cima_atlas_v2_private.entity_assets l on l.entity_id=q.entity_id and l.role='track'
 join cima_atlas_v2_private.assets a on a.asset_id=l.asset_id
 join storage.objects o on o.bucket_id='atlas-tracks-private' and o.name=a.storage_key
 join storage.buckets bk on bk.id=o.bucket_id and not bk.public
 where q.request_id=$1::uuid and q.snapshot_valid and q.kind in ('ski_tour','alpine_route')
 and q.atlas_id='c2c:route:'||s.external_id and d.origin='external' and s.provider='camptocamp' and s.document_kind='route'
 and s.territorial_scope in ('italy_geometry','italy_reference_point') and s.rights_status in ('review','permitted') and s.rights->>'id'='CC-BY-SA-3.0'
 and c.family=q.kind and c.italian_title=q.payload->>'name' and c.geometry_summary->>'gate'='line_candidate'
 and q.external_fields#>>'{/geometry,source_id}'=s.source_id::text and q.external_fields#>>'{/geometry,content_sha256}'=s.content_sha256
 and q.external_fields#>>'{/geometry,source_pointer}'='/geometry/geom_detail' and q.external_fields#>>'{/geometry,crs}'='EPSG:3857'
 and a.asset_kind='geometry' and a.sha256=s.content_sha256 and a.metadata->>'verified'='true' and a.metadata->>'geometry_gate'='line_candidate'
 and a.metadata->>'encoding'='gzip' and a.metadata->>'stored_sha256'=c.archive_metadata->>'stored_sha256'
 and a.metadata->>'point_count'=c.geometry_summary->>'points' and s.archive_locator='supabase://atlas-tracks-private/'||a.storage_key
 and exists(select 1 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
 where i.canonical_entity_id=q.entity_id and i.content_sha256=s.content_sha256 and i.decision='create_draft' and b.state='sealed' and b.mapping_version='route-discipline-crosswalk-v1-20261215-'||q.kind)
 limit 2`;
export async function resolveRouteSource(tx:any,requestId:string){
 const rows=await tx.unsafe(routeSourceQuery,[requestId]);
 if(rows.length!==1)return null;
 return assertRouteSourceMetadata(rows[0]);
}

export async function resolveRouteSources(tx:any,requestIds:string[]){
 if(!requestIds.length)return [];
 const query=routeSourceQuery.replace('q.request_id=$1::uuid','q.request_id=any($1::uuid[])').replace(/\s+limit 2$/,'');
 const rows=await tx.unsafe(query,[requestIds]);
 if(rows.length!==requestIds.length||new Set(rows.map((p:any)=>p.request_id)).size!==rows.length)throw Error('Incomplete approved route source proof');
 return rows.map(assertRouteSourceMetadata);
}
