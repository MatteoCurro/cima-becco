-- Permit only this sealed, source-verified localized route import. No changes to raw
-- source titles, publication states, queue entries, public grants or existing release paths.
-- Apply after adapter/GPX validation, before compatible worker deployment and queue approval.
begin;
select pg_advisory_xact_lock(45320261211);

create function cima_atlas_v2_private.localized_route_release_proof(p_entity uuid,p_sha text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
   'locale_index',(i.evidence#>>'{titleLocalization,source_locale_index}')::integer,
   'language',i.evidence#>>'{titleLocalization,original_language}',
   'prefix_sha256',encode(sha256(convert_to(i.evidence#>>'{titleLocalization,original_title_prefix}','UTF8')),'hex'),
   'original_sha256',encode(sha256(convert_to(i.evidence#>>'{titleLocalization,original_title}','UTF8')),'hex'),
   'localized_sha256',encode(sha256(convert_to(d.payload->>'name','UTF8')),'hex')
 )
 from cima_atlas_v2_private.import_batch_items i
 join cima_atlas_v2_private.import_batches b using(import_batch_id)
 join public.cima_atlas_entities e on e.entity_id=i.canonical_entity_id
 join cima_atlas_v2_private.entity_data d on d.entity_id=e.entity_id and d.origin='external'
 join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id and s.provider='camptocamp' and s.document_kind='route'
 join cima_atlas_v2_private.import_candidates c on c.source_id=s.source_id and c.family=e.kind
 where b.import_batch_id='12474153-5801-4899-bbc5-1a464a5c036a'
 and b.mapping_version='route-localized-crosswalk-v1-20261215' and b.state='sealed'
 and b.manifest_sha256='4d39c4132a8069b00af1d44c2bba9218f9014e074f0ecb427fed5e62ad37a2af'
 and i.decision='create_draft' and i.document_kind='route' and i.canonical_entity_id=p_entity
 and i.content_sha256=p_sha and s.content_sha256=p_sha and i.external_id=s.external_id
 and i.evidence->>'kind'=e.kind and i.evidence->>'source_id'=s.source_id::text and i.evidence->>'source_item_id'=c.item_id::text
 and i.evidence->'publicationAllowed'='false'::jsonb
 and i.evidence#>>'{crosswalk,crosswalk_manifest_sha256}'='c74910d377a34643761036a5cf3381463ee0564dabc1c5847cc36c7bcfeb94b6'
 and i.evidence#>>'{crosswalk,source_sha256}'=p_sha
 and i.evidence#>>'{crosswalk,geometry_gate}'='line_candidate'
 and i.evidence#>>'{crosswalk,crosswalk_status}' in ('no_strong_overlap_review','shared_segment_review')
 and i.evidence#>>'{crosswalk,source_peer_equivalent_count}'='0'
 and i.evidence#>>'{titleLocalization,method}'='localized_editorial_title'
 and i.evidence#>>'{titleLocalization,source_sha256}'=p_sha
 and i.evidence#>>'{titleLocalization,publication_status}'='private_review'
 and i.evidence#>>'{titleLocalization,target_language}'='it'
 and i.evidence#>>'{titleLocalization,original_language}' in ('fr','en','sl')
 and i.evidence#>>'{titleLocalization,source_locale_index}' ~ '^(0|[1-9][0-9]?)$'
 and jsonb_typeof(i.evidence#>'{titleLocalization,original_title_prefix}')='string'
 and jsonb_typeof(i.evidence#>'{titleLocalization,original_title}')='string'
 and length(btrim(i.evidence#>>'{titleLocalization,original_title}'))>0
 and length(d.payload->>'name') between 1 and 280 and btrim(d.payload->>'name')=d.payload->>'name'
 and e.display_name=d.payload->>'name' and d.payload->>'name'=i.evidence#>>'{titleLocalization,localized_title}'
 and c.italian_title is null
 and e.kind in ('ski_tour','alpine_route','itinerary') and e.atlas_id='c2c:route:'||s.external_id
 and d.payload->>'id'=e.atlas_id and d.payload->>'kind'=e.kind and d.payload->>'source'='camptocamp'
 and d.payload->'facts'=c.normalized_facts
 and s.territorial_scope in ('italy_geometry','italy_reference_point') and s.rights_status in ('review','permitted')
 and s.rights->>'id'='CC-BY-SA-3.0' and s.rights->>'url'='https://creativecommons.org/licenses/by-sa/3.0/'
 and c.geometry_summary->>'gate'='line_candidate'
 and d.external_fields#>>'{/geometry,source_id}'=s.source_id::text
 and d.external_fields#>>'{/geometry,content_sha256}'=p_sha
 and d.external_fields#>>'{/geometry,source_pointer}'='/geometry/geom_detail'
 and d.external_fields#>>'{/geometry,crs}'='EPSG:3857'
 and exists(select 1 from cima_atlas_v2_private.entity_source_links l where l.entity_id=e.entity_id and l.source_id=s.source_id and l.relation='identity')
 and (e.kind<>'itinerary' or (d.payload->'activities'='["hiking"]'::jsonb and c.normalized_facts->'activities'='["hiking"]'::jsonb and cima_atlas_v2_private.itinerary_track_ok(e.entity_id)));
$$;
revoke all on function cima_atlas_v2_private.localized_route_release_proof(uuid,text) from public,anon,authenticated;

do $$
declare def text; anchor text; n int;
begin
 if exists(select 1 from cima_atlas_v2_private.release_head where stage_id is not null) then raise exception 'release staged';end if;
 select count(*) into n from cima_atlas_v2_private.import_batch_items i
 where i.import_batch_id='12474153-5801-4899-bbc5-1a464a5c036a' and i.decision='create_draft' and cima_atlas_v2_private.localized_route_release_proof(i.canonical_entity_id,i.content_sha256) is not null;
 if n<>399 then raise exception 'localized route proof changed: %',n;end if;
 select pg_get_viewdef('cima_atlas_v2_private.publication_queue_effective_v1'::regclass,true) into def;
 anchor:='ELSE e.publication_state';
 if position(anchor in def)=0 or position('localized_route_release_proof' in def)>0 or position('itinerary_pilot_release_proof' in def)=0 then raise exception 'unexpected view';end if;
 def:=replace(def,anchor,$case$WHEN d.origin = 'external'::text AND e.kind IN ('ski_tour','alpine_route','itinerary') AND cima_atlas_v2_private.localized_route_release_proof(e.entity_id,d.external_fields#>>'{/geometry,content_sha256}') IS NOT NULL THEN 'draft'::text ELSE e.publication_state$case$);
 execute 'create or replace view cima_atlas_v2_private.publication_queue_effective_v1 as '||def;
 select pg_get_functiondef('cima_atlas_v2_private.assert_alpine_route_release_membership()'::regprocedure) into def;
 anchor:=$a$and exists(select 1 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
  where i.canonical_entity_id=new.entity_id and i.content_sha256=s.content_sha256 and i.decision='create_draft' and b.state='sealed' and b.mapping_version='route-discipline-crosswalk-v1-20261215-'||new.kind)$a$;
 if position(anchor in def)=0 or position('localized_route_release_proof' in def)>0 then raise exception 'unexpected alpine gate';end if;
 def:=replace(def,anchor,'and ('||substring(anchor from 5)||' or cima_atlas_v2_private.localized_route_release_proof(new.entity_id,s.content_sha256) is not null)');
 execute def;
 select pg_get_functiondef('cima_atlas_v2_private.assert_itinerary_release_membership()'::regprocedure) into def;
 anchor:='or cima_atlas_v2_private.itinerary_pilot_release_proof(new.entity_id,s.content_sha256))';
 if position(anchor in def)=0 or position('localized_route_release_proof' in def)>0 then raise exception 'unexpected itinerary gate';end if;
 def:=replace(def,anchor,'or cima_atlas_v2_private.itinerary_pilot_release_proof(new.entity_id,s.content_sha256) or cima_atlas_v2_private.localized_route_release_proof(new.entity_id,s.content_sha256) is not null)');
 execute def;
end $$;
commit;
