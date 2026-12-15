-- Authorize exactly the 54 reconciled original pilot itineraries without rewriting their data.
-- Apply after the 99 new itinerary release is active, with no staged release.
begin;
do $$
begin
 perform pg_advisory_xact_lock(45320261211);
 if exists(select 1 from cima_atlas_v2_private.release_head where stage_id is not null) then raise exception 'release staged';end if;
 if (select count(*) from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id) where b.import_batch_id='3f46ba76-46a3-4789-8f7e-838e209ebccb' and b.state='sealed' and i.decision='review' and i.evidence->>'geometry_verified'='true' and i.evidence->>'source_title_verified'='true' and i.evidence->>'source_peer_equivalent_count'='0')<>54 then raise exception 'pilot proof changed';end if;
end $$;
create function cima_atlas_v2_private.itinerary_pilot_release_proof(p_entity uuid,p_sha text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
 join public.cima_atlas_entities e on e.entity_id=i.canonical_entity_id
 join cima_atlas_v2_private.entity_data d on d.entity_id=e.entity_id and d.origin='external'
 join cima_atlas_v2_private.source_documents sd on sd.source_id=d.origin_source_id and sd.provider='camptocamp' and sd.document_kind='route'
 join cima_atlas_v2_private.import_candidates c on c.source_id=sd.source_id and c.family='itinerary'
 where b.import_batch_id='3f46ba76-46a3-4789-8f7e-838e209ebccb' and b.mapping_version='route-itinerary-pilot-evidence-v1-20261215' and b.state='sealed'
 and i.decision='review' and i.canonical_entity_id=p_entity and i.content_sha256=p_sha and sd.content_sha256=p_sha and i.external_id=sd.external_id
 and i.evidence->>'geometry_verified'='true' and i.evidence->>'source_title_verified'='true' and i.evidence->>'source_peer_equivalent_count'='0'
 and e.kind='itinerary' and e.atlas_id='c2c:route:'||sd.external_id and e.display_name=c.italian_title and d.payload->>'name'=c.italian_title
 and d.payload->'activities'='["hiking"]'::jsonb and not(d.payload?'source') and d.payload#>>'{facts,language}'='it'
 and d.payload#>>'{facts,geometry,geometry_gate}'='line_candidate' and jsonb_typeof(d.payload#>'{facts,reported}')='object'
 and d.external_fields#>>'{/geometry,content_sha256}'=p_sha and cima_atlas_v2_private.itinerary_track_ok(e.entity_id));
$$;
revoke all on function cima_atlas_v2_private.itinerary_pilot_release_proof(uuid,text) from public,anon,authenticated;
do $$
declare def text; anchor text:='ELSE e.publication_state';
begin
 select pg_get_viewdef('cima_atlas_v2_private.publication_queue_effective_v1'::regclass,true) into def;
 if position(anchor in def)=0 or position('itinerary_pilot_release_proof' in def)>0 or position('route-itinerary-crosswalk-v1-20261215' in def)=0 then raise exception 'unexpected view';end if;
 def:=replace(def,anchor,$case$WHEN d.origin = 'external'::text AND e.kind = 'itinerary'::text AND cima_atlas_v2_private.itinerary_pilot_release_proof(e.entity_id,d.external_fields#>>'{/geometry,content_sha256}') THEN 'draft'::text ELSE e.publication_state$case$);
 execute 'create or replace view cima_atlas_v2_private.publication_queue_effective_v1 as '||def;
 select pg_get_functiondef('cima_atlas_v2_private.assert_itinerary_release_membership()'::regprocedure) into def;
 anchor:=$a$and exists(select 1 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
  where i.canonical_entity_id=new.entity_id and i.content_sha256=s.content_sha256 and i.decision='create_draft' and b.state='sealed' and b.mapping_version='route-itinerary-crosswalk-v1-20261215')$a$;
 if position(anchor in def)=0 or position('itinerary_pilot_release_proof' in def)>0 then raise exception 'unexpected trigger definition';end if;
 def:=replace(def,anchor,'and ('||substring(anchor from 5)||' or cima_atlas_v2_private.itinerary_pilot_release_proof(new.entity_id,s.content_sha256))');
 execute def;
end $$;
commit;
