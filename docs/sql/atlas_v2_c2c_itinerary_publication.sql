-- Enable only sealed, crosswalk-approved hiking itineraries. The 100 older pilot drafts remain gated.
-- Apply after the existing alpine release is active, full CI is green and worker matches the release code.
begin;
do $$
declare def text; anchor text:='ELSE e.publication_state';
begin
 perform pg_advisory_xact_lock(45320261211);
 if exists(select 1 from cima_atlas_v2_private.release_head where stage_id is not null) then raise exception 'release currently staged';end if;
 if exists(select 1 from public.cima_atlas_entities where kind='itinerary' and publication_state<>'draft') then raise exception 'unexpected public itinerary';end if;
 select pg_get_viewdef('cima_atlas_v2_private.publication_queue_effective_v1'::regclass,true) into def;
 if position(anchor in def)=0 or position('route-itinerary-crosswalk-v1-20261215' in def)>0 or position('route-discipline-crosswalk-v1-20261215-' in def)=0 then raise exception 'unexpected publisher view';end if;
 def:=replace(def,anchor,
 $case$WHEN d.origin = 'external'::text AND e.kind = 'itinerary'::text AND e.atlas_id ~ '^c2c:route:[1-9][0-9]*$' AND EXISTS (SELECT 1 FROM cima_atlas_v2_private.import_batch_items i JOIN cima_atlas_v2_private.import_batches b USING (import_batch_id) WHERE i.canonical_entity_id=e.entity_id AND i.decision='create_draft' AND b.state='sealed' AND b.mapping_version='route-itinerary-crosswalk-v1-20261215') THEN 'draft'::text ELSE e.publication_state$case$);
 execute 'create or replace view cima_atlas_v2_private.publication_queue_effective_v1 as '||def;
end $$;

create or replace function cima_atlas_v2_private.assert_itinerary_release_membership()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind<>'itinerary' or new.publication_state<>'published' then return new;end if;
 if tg_op='UPDATE' then
  if old.kind=new.kind and old.atlas_id=new.atlas_id and old.publication_state='published' and old.path=new.path then return new;end if;
 end if;
 if new.atlas_id !~ '^c2c:route:[1-9][0-9]*$' or not exists(
  select 1 from cima_atlas_v2_private.release_head h
  join cima_atlas_v2_private.release_members m on m.export_sha256=h.staged_sha and m.entity_id=new.entity_id and m.public_path=new.path
  join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id and q.entity_id=new.entity_id and q.state='exported'
  join cima_atlas_v2_private.entity_data d on d.entity_id=new.entity_id and d.origin='external'
  join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id and s.provider='camptocamp' and s.document_kind='route'
  join cima_atlas_v2_private.import_candidates c on c.source_id=s.source_id and c.family=new.kind
  join cima_atlas_v2_private.entity_assets l on l.entity_id=new.entity_id and l.role='track'
  join cima_atlas_v2_private.assets a on a.asset_id=l.asset_id and a.asset_kind='geometry' and a.sha256=s.content_sha256
  join storage.objects o on o.bucket_id='atlas-tracks-private' and o.name=a.storage_key
  join storage.buckets bk on bk.id=o.bucket_id and not bk.public
  where h.singleton and h.stage_id is not null and h.stage_kind in ('publish','rollback')
  and new.atlas_id='c2c:route:'||s.external_id and d.external_fields#>>'{/geometry,content_sha256}'=s.content_sha256
  and d.external_fields#>>'{/geometry,source_id}'=s.source_id::text and c.geometry_summary->>'gate'='line_candidate' and c.normalized_facts->'activities'='["hiking"]'::jsonb and cima_atlas_v2_private.itinerary_track_ok(new.entity_id)
  and a.metadata->>'verified'='true' and a.metadata->>'geometry_gate'='line_candidate'
  and s.territorial_scope in ('italy_geometry','italy_reference_point') and s.rights_status in ('review','permitted') and s.rights->>'id'='CC-BY-SA-3.0'
  and exists(select 1 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
  where i.canonical_entity_id=new.entity_id and i.content_sha256=s.content_sha256 and i.decision='create_draft' and b.state='sealed' and b.mapping_version='route-itinerary-crosswalk-v1-20261215')
 ) then raise exception 'verified staged itinerary membership required' using errcode='23514';end if;
 return new;
end $$;
revoke all on function cima_atlas_v2_private.assert_itinerary_release_membership() from public,anon,authenticated;
create trigger atlas_v2_itinerary_release_gate before insert or update of kind,atlas_id,publication_state,path on public.cima_atlas_entities
for each row execute function cima_atlas_v2_private.assert_itinerary_release_membership();
alter table public.cima_atlas_entities drop constraint atlas_v2_itinerary_private_rollout;


do $$
declare def text; anchor text:='''ski_tour'',''alpine_route''';
begin
 select pg_get_functiondef('cima_cms_private.atlas_active_targets(jsonb)'::regprocedure) into def;
 if position(anchor in def)=0 or position('''itinerary''' in def)>0 then raise exception 'unexpected active target function';end if;
 def:=replace(def,anchor,anchor||',''itinerary''');
 execute def;
end $$;
-- Existing deferred itinerary-track constraints remain installed.
commit;
