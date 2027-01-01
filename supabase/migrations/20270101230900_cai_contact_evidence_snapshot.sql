-- Preserve exact approved Camptocamp photo credit in immutable publication snapshots.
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
 'topos',coalesce((select jsonb_agg(jsonb_build_object('route_entity_id',t.route_entity_id,'revision',t.revision,'document',t.document) order by t.route_entity_id) from (select distinct on (route_entity_id) route_entity_id,revision,document from cima_atlas_v2_private.photo_topo_revisions where asset_id=a.asset_id order by route_entity_id,revision desc) t),'[]'::jsonb)) || case when (l.editorial_metadata->>'intake'='verified_commons_oidc' or
 (l.editorial_metadata->>'intake'='verified_camptocamp_oidc'
  and l.role='cover' and l.editorial_metadata->>'license'='CC-BY-SA-3.0'
  and l.editorial_metadata->>'license_url'='https://creativecommons.org/licenses/by-sa/3.0/'
  and l.editorial_metadata->>'source_url' ~ '^https://www[.]camptocamp[.]org/images/[1-9][0-9]*/[a-z]{2}/$'
  and a.metadata->>'hash_status'='server_verified'
  and exists(select 1 from cima_atlas_v2_private.source_documents s
   join public.cima_atlas_entities e on e.entity_id=l.entity_id
   where s.source_id::text=l.editorial_metadata->>'source_id'
    and a.metadata->>'source_id'=s.source_id::text
    and s.provider='camptocamp' and s.document_kind='editorial_photo_intake'
    and s.rights_status='permitted' and s.reconciliation_status='matched'
    and e.kind='summit' and e.atlas_id=s.rights->>'atlas_id'
    and s.rights->>'kind'='summit' and s.rights->>'entity_id'=l.entity_id::text
    and s.rights->>'path'=e.path and s.rights->>'role'=l.role
    and s.rights->>'schema'='cimabecco.commons-photo-intake.v1'
    and s.rights->'subject_checked'='true'::jsonb
    and s.content_sha256=a.sha256 and s.rights->>'sha256'=a.sha256
    and s.rights->'bytes'=a.metadata->'stored_bytes'
    and s.rights->>'mime'=a.metadata->>'mime'
    and s.source_url=l.editorial_metadata->>'source_url'
    and s.rights->>'license'=l.editorial_metadata->>'license'
    and s.rights->>'license_url'=l.editorial_metadata->>'license_url'
    and s.rights->>'author'=l.editorial_metadata->>'author'
    and s.rights->>'photo_title'=l.editorial_metadata->>'original_name'
    and s.rights->>'caption'=l.editorial_metadata->>'attribution_evidence'
    and s.rights->>'history_url'=regexp_replace(s.source_url,'^https://www[.]camptocamp[.]org/images/([1-9][0-9]*)/([a-z]{2})/$','https://www.camptocamp.org/images/history/\1/\2')
    and position((s.rights->>'history_url') in (l.editorial_metadata->>'attribution_evidence'))>0
    and s.rights->>'image_id'=split_part(s.source_url,'/',5)
    and s.rights->>'waypoint_id'=split_part(e.atlas_id,':',3)
    and s.rights->>'image_url' ~ '^https://media[.]camptocamp[.]org/c2corg-active/[1-9][0-9]*_[1-9][0-9]*[.]jpg$'
  ))) then jsonb_build_object('credit',jsonb_build_object('source_url',l.editorial_metadata->>'source_url','license_url',l.editorial_metadata->>'license_url','original_name',l.editorial_metadata->>'original_name','changes',l.editorial_metadata->>'changes')) else '{}'::jsonb end order by l.position,a.asset_id,l.role)
 from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id)
 where l.entity_id=p_entity and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private' and coalesce(l.editorial_metadata->>'publication_state','candidate')<>'withdrawn'),'[]'::jsonb))
 || coalesce((
  select jsonb_build_object('cai_contacts',jsonb_agg(jsonb_build_object(
   'provider',d.provider,'document_kind',d.document_kind,
   'external_id',d.external_id,'source_url',d.source_url,
   'content_sha256',d.content_sha256,'retrieved_at',d.retrieved_at,
   'method',l.evidence->>'method','values',l.evidence->'values'
  ) order by d.retrieved_at desc,d.content_sha256,d.source_id))
  from public.cima_atlas_entities e
  join cima_atlas_v2_private.entity_source_links l on l.entity_id=e.entity_id
  join cima_atlas_v2_private.source_documents d on d.source_id=l.source_id
  where e.entity_id=p_entity and e.kind='cai'
    and e.atlas_id~'^org:cai:(sezione|sottosezione):[0-9]{4,15}$'
    and l.relation='evidence' and l.evidence->>'method'='cai_registry_contact_refresh_v1'
    and jsonb_typeof(l.evidence->'values')='object'
    and d.provider='cai' and d.document_kind='section_contact_registry'
    and d.external_id=e.atlas_id and d.rights_status='permitted' and d.reconciliation_status='matched'
    and d.source_url='https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice='
      ||split_part(e.atlas_id,':',4)||'&tipo='||split_part(e.atlas_id,':',3)
  having count(*)>0
 ),'{}'::jsonb)
$function$;
