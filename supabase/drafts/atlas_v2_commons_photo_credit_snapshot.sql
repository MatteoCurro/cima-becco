-- Candidate migration. Generate migration name with Supabase CLI before applying.
-- Only new verified Commons intake rows acquire the additional credit object.
-- Existing editorial_snapshot results are unchanged. Apply BEFORE any intake.
BEGIN;
CREATE OR REPLACE FUNCTION cima_atlas_v2_private.editorial_snapshot(p_entity uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
 'track',(select jsonb_build_object('revision',r.revision,'asset_id',a.asset_id,'sha256',a.sha256,'key',a.storage_key,'bytes',a.metadata->'stored_bytes','author',r.author,'license',r.license,'caption',r.caption) from cima_atlas_v2_private.editorial_track_revisions r left join cima_atlas_v2_private.assets a using(asset_id) where r.entity_id=p_entity order by r.revision desc limit 1),
 'relations',coalesce((select jsonb_agg(jsonb_build_object('from',r.from_entity_id,'to',r.to_entity_id,'type',r.relation_type,'active',coalesce(r.evidence->>'publication_state','candidate')<>'withdrawn') order by r.from_entity_id,r.to_entity_id,r.relation_type)
 from cima_atlas_v2_private.entity_relations r where (r.from_entity_id=p_entity or r.to_entity_id=p_entity) and r.evidence->>'method'='manual_admin_candidate'),'[]'::jsonb),
 'photos',coalesce((select jsonb_agg(jsonb_build_object('asset_id',a.asset_id,'sha256',a.sha256,'key',a.storage_key,'mime',a.metadata->>'mime','bytes',a.metadata->'stored_bytes','role',l.role,'author',l.editorial_metadata->>'author','license',l.editorial_metadata->>'license','caption',l.editorial_metadata->>'caption','position',l.position,
 'topos',coalesce((select jsonb_agg(jsonb_build_object('route_entity_id',t.route_entity_id,'revision',t.revision,'document',t.document) order by t.route_entity_id) from (select distinct on (route_entity_id) route_entity_id,revision,document from cima_atlas_v2_private.photo_topo_revisions where asset_id=a.asset_id order by route_entity_id,revision desc) t),'[]'::jsonb)) || case when l.editorial_metadata->>'intake'='verified_commons_oidc' then jsonb_build_object('credit',jsonb_build_object('source_url',l.editorial_metadata->>'source_url','license_url',l.editorial_metadata->>'license_url','original_name',l.editorial_metadata->>'original_name','changes',l.editorial_metadata->>'changes')) else '{}'::jsonb end order by l.position,a.asset_id,l.role)
 from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id)
 where l.entity_id=p_entity and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private' and coalesce(l.editorial_metadata->>'publication_state','candidate')<>'withdrawn'),'[]'::jsonb))
$function$
;
COMMIT;
