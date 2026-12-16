import {assertRouteSourceMetadata} from './route_source_contract.mjs';
// Limit the effective queue calculation to requested identities *before* selecting
// their winning requests and evaluating snapshots. The cumulative view computes
// every entity's snapshot for each request and timed out in production.
// Keep winner ordering and snapshot predicates in parity with publication_queue_effective_v1.
// 15 Dec 2026: real DB parity on 398 approved routes (0 missing/extra);
// EXPLAIN ANALYZE 21ms one request / 1265ms all 398, no timeout increase.
// All asset, rights and sealed import predicates remain unchanged.
export const routeSourceQuery = `with requested as materialized (
 select request_id,entity_id from cima_atlas_v2_private.publication_queue where request_id=any($1::uuid[])
), effective as materialized (
 select picked.*,e.kind,e.atlas_id,d.payload,d.external_fields,
 picked.base_content_md5=md5(d.content_md5||':'||d.external_fields::text)
 and (picked.state='exported' or picked.revision_id is not distinct from h.revision_id)
 and (picked.revision_id is null or r.id is not null)
 and picked.projection_specs is not null and picked.editorial_snapshot is not null
 and (picked.state='exported' or picked.editorial_snapshot=cima_atlas_v2_private.editorial_snapshot(picked.entity_id)) as snapshot_valid
 from requested input
 cross join lateral (
  select x.* from cima_atlas_v2_private.publication_queue x
  where x.entity_id=input.entity_id and (x.state='ready_for_shadow' or (x.state='exported' and exists(
   select 1 from cima_atlas_v2_private.release_members m join cima_atlas_v2_private.release_head rh on rh.active_sha=m.export_sha256 where m.request_id=x.request_id
  )))
  order by (x.state='ready_for_shadow') desc,x.requested_at desc,x.request_id desc limit 1
 ) picked
 join public.cima_atlas_entities e on e.entity_id=picked.entity_id
 join cima_atlas_v2_private.entity_data d on d.entity_id=picked.entity_id
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 left join cima_cms_private.revisions r on r.id=picked.revision_id and r.kind=e.kind and r.atlas_id=e.atlas_id
 where picked.request_id=input.request_id and e.kind in ('ski_tour','alpine_route','itinerary')
)
select q.request_id,q.entity_id,q.payload->>'name' as title,q.kind,q.atlas_id,s.content_sha256 as sha256,a.storage_key as key,
 a.metadata->>'stored_sha256' as stored_sha256,(a.metadata->>'bytes')::int as bytes,(a.metadata->>'stored_bytes')::int as stored_bytes,
 s.territorial_scope as scope,(c.geometry_summary->>'points')::int as points,(c.geometry_summary->>'parts')::int as parts, loc.proof as localization
 from effective q
 join cima_atlas_v2_private.entity_data d using(entity_id)
 join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id
 join cima_atlas_v2_private.import_candidates c on c.source_id=s.source_id
 join cima_atlas_v2_private.entity_assets l on l.entity_id=q.entity_id and l.role='track'
 join cima_atlas_v2_private.assets a on a.asset_id=l.asset_id
 join storage.objects o on o.bucket_id='atlas-tracks-private' and o.name=a.storage_key
 join storage.buckets bk on bk.id=o.bucket_id and not bk.public
 cross join lateral (select case when c.italian_title is null then cima_atlas_v2_private.localized_route_release_proof(q.entity_id,s.content_sha256) else null end as proof) loc
 where q.snapshot_valid and q.kind in ('ski_tour','alpine_route','itinerary')
 and q.atlas_id='c2c:route:'||s.external_id and d.origin='external' and s.provider='camptocamp' and s.document_kind='route'
 and s.territorial_scope in ('italy_geometry','italy_reference_point') and s.rights_status in ('review','permitted') and s.rights->>'id'='CC-BY-SA-3.0'
 and c.family=q.kind and (c.italian_title=q.payload->>'name' or loc.proof is not null) and c.geometry_summary->>'gate'='line_candidate'
 and q.external_fields#>>'{/geometry,source_id}'=s.source_id::text and q.external_fields#>>'{/geometry,content_sha256}'=s.content_sha256
 and q.external_fields#>>'{/geometry,source_pointer}'='/geometry/geom_detail' and q.external_fields#>>'{/geometry,crs}'='EPSG:3857'
 and a.asset_kind='geometry' and a.sha256=s.content_sha256 and a.metadata->>'verified'='true' and a.metadata->>'geometry_gate'='line_candidate'
 and a.metadata->>'encoding'='gzip' and a.metadata->>'stored_sha256'=c.archive_metadata->>'stored_sha256'
 and a.metadata->>'point_count'=c.geometry_summary->>'points' and s.archive_locator='supabase://atlas-tracks-private/'||a.storage_key
 and (exists(select 1 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
 where i.canonical_entity_id=q.entity_id and i.content_sha256=s.content_sha256 and i.decision='create_draft' and b.state='sealed' and b.mapping_version=case when q.kind='itinerary' then 'route-itinerary-crosswalk-v1-20261215' else 'route-discipline-crosswalk-v1-20261215-'||q.kind end) or (q.kind='itinerary' and cima_atlas_v2_private.itinerary_pilot_release_proof(q.entity_id,s.content_sha256)) or loc.proof is not null)
 and (q.kind<>'itinerary' or (c.normalized_facts->'activities'='["hiking"]'::jsonb and cima_atlas_v2_private.itinerary_track_ok(q.entity_id)))`;
export async function resolveRouteSource(tx:any,requestId:string){
 const rows=await tx.unsafe(routeSourceQuery,[[requestId]]);
 if(rows.length!==1)return null;
 return assertRouteSourceMetadata(rows[0]);
}
export async function resolveRouteSources(tx:any,requestIds:string[]){
 if(!requestIds.length)return [];
 if(new Set(requestIds).size!==requestIds.length)throw Error('Duplicate route request IDs');
 const rows=await tx.unsafe(routeSourceQuery,[requestIds]);
 const ids=new Set(requestIds);
 if(rows.length!==requestIds.length||new Set(rows.map((p:any)=>p.request_id)).size!==rows.length||rows.some((p:any)=>!ids.has(p.request_id)))throw Error('Incomplete approved route source proof');
 return rows.map(assertRouteSourceMetadata);
}
