-- Independent publication lane for existing shelter service facts.
-- Only a frozen, admin-approved canonical revision may enter the lane.
begin;
alter table cima_atlas_v2_private.publication_queue drop constraint publication_queue_state_check;
alter table cima_atlas_v2_private.publication_queue add constraint publication_queue_state_check
 check(state in ('ready_for_shadow','cancelled','superseded','exported','fast_published'));
create table if not exists cima_atlas_v2_private.service_publications(
 request_id uuid primary key references cima_atlas_v2_private.publication_queue(request_id) on delete restrict,
 entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
 base_request_id uuid references cima_atlas_v2_private.publication_queue(request_id) on delete restrict,
 facts jsonb not null check(jsonb_typeof(facts)='object'),
 activated_at timestamptz not null default clock_timestamp()
);
alter table cima_atlas_v2_private.service_publications enable row level security;
revoke all on cima_atlas_v2_private.service_publications from public,anon,authenticated;
create index if not exists atlas_fast_services_entity_idx on cima_atlas_v2_private.service_publications(entity_id,activated_at desc);
-- Compare complete immutable snapshots. Only allow explicitly mapped boolean services.
-- Deleting a static override, non-service edits, or changed specifications require structural publication.
create or replace function cima_atlas_v2_private.service_patch(p_before jsonb,p_after jsonb,p_specs jsonb)
returns jsonb language plpgsql immutable set search_path to '' as $$
declare k text; v jsonb; spec jsonb; matches int; result jsonb:='{}';
 keys text[]:=array['fact:wifi','fact:cardPayments','fact:meals','fact:showers','fact:hotWater','fact:electricity','fact:kitchen','fact:pets','fact:solarPower','fact:hydropower','fact:generatorPower'];
begin
 if jsonb_typeof(p_before) is distinct from 'object' or jsonb_typeof(p_after) is distinct from 'object'
    or jsonb_typeof(p_specs) is distinct from 'array' or p_before-keys is distinct from p_after-keys then return null;end if;
 for k in select key from jsonb_object_keys(p_before||p_after) as a(key) loop
  if p_before->k is not distinct from p_after->k then continue;end if;
  if not(k=any(keys)) or not(p_after?k) or jsonb_typeof(p_after->k) not in ('boolean','null') then return null;end if;
  select count(*),coalesce(jsonb_agg(x)->0,'{}'::jsonb) into matches,spec
  from jsonb_array_elements(p_specs) x where x->>'field_key'=k;
  if matches<>1 or spec->>'value_type' is distinct from 'boolean'
    or spec->'path' is distinct from jsonb_build_array('facts',substring(k from 6),'value')
    or coalesce(length(spec->>'label'),0) not between 1 and 200 then return null;end if;
  v:=jsonb_build_object('value',p_after->k,'label',spec->>'label');
  result:=result||jsonb_build_object(substring(k from 6),v);
 end loop;
 return result;
end$$;
revoke all on function cima_atlas_v2_private.service_patch(jsonb,jsonb,jsonb) from public,anon,authenticated;
-- Complete, bounded snapshot instead of a delta against a browser's cached static build.
-- Source facts are read only from the registered canonical payload approved by the
-- existing source-MD5 CAS. No arbitrary source fields are returned.
create or replace function cima_atlas_v2_private.service_projection(p_payload jsonb,p_fields jsonb,p_specs jsonb)
returns jsonb language plpgsql immutable set search_path to '' as $
declare k text; v jsonb; spec jsonb; matches int; source jsonb; fact jsonb; result jsonb:='{}';
 keys text[]:=array['wifi','cardPayments','meals','showers','hotWater','electricity','kitchen','pets','solarPower','hydropower','generatorPower'];
begin
 if jsonb_typeof(p_payload) is distinct from 'object' or jsonb_typeof(p_fields) is distinct from 'object'
    or jsonb_typeof(p_specs) is distinct from 'array' then return null;end if;
 foreach k in array keys loop
  source:=p_payload#>array['facts',k];
  fact:='null'::jsonb;
  -- Preserve only public, bounded attribution from an explicitly sourced boolean.
  if jsonb_typeof(source->'value')='boolean' and coalesce(nullif(source->>'sourceId',''),nullif(source->>'sourceUrl','')) is not null then
   fact:=jsonb_strip_nulls(jsonb_build_object('value',source->'value',
    'label',left(source->>'label',200),'sourceId',left(source->>'sourceId',500),
    'sourceUrl',case when source->>'sourceUrl' ~ '^https://[^[:space:]@]+(p_entity uuid,p_expected uuid,p_source_md5 text,p_external_fields jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_status jsonb; v_entity public.cima_atlas_entities; v_req record;
 v_base uuid; v_base_fields jsonb:='{}';v_base_content jsonb:='{}';
 v_base_snapshot jsonb:='{"track":null,"photos":[],"relations":[]}';v_patch jsonb;v_complete jsonb; v_base_md5 text;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(45320261211);
 -- Use the existing CAS, active-target, revision and snapshot freeze checks.
 v_status:=cima_cms_private.atlas_v2_prepare_publication(p_entity,p_expected,p_source_md5,p_external_fields);
 select * into v_entity from public.cima_atlas_entities where entity_id=p_entity;
 if v_entity.kind not in ('refuge','bivouac') or v_entity.publication_state<>'published' or p_expected is null
    or exists(select 1 from cima_atlas_v2_private.release_head where stage_id is not null) then return v_status;end if;
 select * into v_req from cima_atlas_v2_private.publication_queue_effective_v1
 where entity_id=p_entity and request_id=(v_status->>'request_id')::uuid and queue_state='ready_for_shadow' and snapshot_valid;
 if not found then return v_status;end if;
 select q.request_id,coalesce(f.fields,'{}'),coalesce(r.content,'{}'),q.editorial_snapshot,q.base_content_md5
 into v_base,v_base_fields,v_base_content,v_base_snapshot,v_base_md5
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id
 left join cima_atlas_v2_private.revision_fields f on f.revision_id=q.revision_id
 left join cima_cms_private.revisions r on r.id=q.revision_id
 where m.entity_id=p_entity;
 if not found then
  v_base_fields:='{}';v_base_content:='{}';v_base_snapshot:='{"track":null,"photos":[],"relations":[]}';
 elsif v_base_md5 is distinct from v_req.base_content_md5 then return v_status;end if;
 if v_req.queued_content is distinct from v_base_content or v_req.editorial_snapshot is distinct from v_base_snapshot then return v_status;end if;
 v_patch:=cima_atlas_v2_private.service_patch(v_base_fields,v_req.queued_fields,v_req.specs);
 if v_patch is null then return v_status;end if;
 if v_patch='{}'::jsonb and not exists(select 1 from cima_atlas_v2_private.service_publications p where p.entity_id=p_entity and p.base_request_id is not distinct from v_base) then return v_status;end if;
 v_complete:=cima_atlas_v2_private.service_projection(v_req.payload,v_req.queued_fields,v_req.specs);
 if v_complete is null then return v_status;end if;
 insert into cima_atlas_v2_private.service_publications(request_id,entity_id,base_request_id,facts)
 values(v_req.request_id,p_entity,v_base,v_complete);
 update cima_atlas_v2_private.publication_queue set state='fast_published',finished_at=clock_timestamp()
 where request_id=v_req.request_id and state='ready_for_shadow';
 if not found then raise exception 'publication changed' using errcode='PT409';end if;
 return cima_cms_private.atlas_v2_publication_status(p_entity);
end$$;
create or replace function public.cima_atlas_v2_publish_services(p_entity uuid,p_expected uuid,p_source_md5 text,p_external_fields jsonb)
returns jsonb language sql set search_path to '' as $$
 select cima_cms_private.atlas_v2_publish_services(p_entity,p_expected,p_source_md5,p_external_fields)
$$;
revoke all on function cima_cms_private.atlas_v2_publish_services(uuid,uuid,text,jsonb),public.cima_atlas_v2_publish_services(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_publish_services(uuid,uuid,text,jsonb),public.cima_atlas_v2_publish_services(uuid,uuid,text,jsonb) to authenticated;
-- Public read returns only the approved service values, never revision IDs,
-- original payload, user identifiers, drafts or arbitrary field specifications.
create or replace function cima_cms_public_read.atlas_services(p_kind text,p_atlas_id text)
returns jsonb language sql stable security definer set search_path to '' as $$
 with entity as (
  select e.entity_id,d.payload,md5(d.content_md5||':'||d.external_fields::text) as source_md5
  from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
  where e.kind=p_kind and e.atlas_id=p_atlas_id and e.kind in ('refuge','bivouac') and e.publication_state='published'
 ), active as (
  select q.request_id,q.base_content_md5,q.projection_specs,coalesce(f.fields,'{}') fields
  from entity e join cima_atlas_v2_private.release_members m using(entity_id)
  join cima_atlas_v2_private.release_head h on h.active_sha=m.export_sha256
  join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id
  left join cima_atlas_v2_private.revision_fields f on f.revision_id=q.revision_id
 ), fast as (
  select p.facts from entity e join cima_atlas_v2_private.service_publications p using(entity_id)
  join cima_atlas_v2_private.publication_queue q on q.request_id=p.request_id and q.state='fast_published'
  where p.base_request_id is not distinct from (select request_id from active)
  order by p.activated_at desc,p.request_id desc limit 1
 ), projected as (
  select facts from fast
  union all
  select cima_atlas_v2_private.service_projection(e.payload,a.fields,a.projection_specs)
  from entity e cross join active a
  where not exists(select 1 from fast) and a.base_content_md5=e.source_md5
  and exists(select 1 from cima_atlas_v2_private.service_publications p where p.entity_id=e.entity_id)
 )
 select jsonb_build_object('schema',2,'facts',facts) from projected where facts is not null limit 1
$$;
create or replace function public.cima_atlas_v2_services(p_kind text,p_atlas_id text)
returns jsonb language sql stable set search_path to '' as $$
 select cima_cms_public_read.atlas_services(p_kind,p_atlas_id)
$$;
revoke all on function cima_cms_public_read.atlas_services(text,text),public.cima_atlas_v2_services(text,text) from public,anon,authenticated;
grant execute on function cima_cms_public_read.atlas_services(text,text),public.cima_atlas_v2_services(text,text) to anon,authenticated;
commit;
 then left(source->>'sourceUrl',1000) end,
    'licence',left(source->>'licence',500),'sourceUpdatedAt',left(source->>'sourceUpdatedAt',100),
    'method',case when source->>'method' in ('reported','measured','derived','estimated','verified') then source->>'method' else 'reported' end));
   if coalesce(nullif(fact->>'sourceId',''),nullif(fact->>'sourceUrl','')) is null then fact:='null'::jsonb;end if;
  end if;
  if p_fields?('fact:'||k) then
   v:=p_fields->('fact:'||k);
   select count(*),coalesce(jsonb_agg(x)->0,'{}'::jsonb) into matches,spec
   from jsonb_array_elements(p_specs) x where x->>'field_key'='fact:'||k;
   if matches<>1 or spec->>'value_type' is distinct from 'boolean'
    or spec->'path' is distinct from jsonb_build_array('facts',k,'value')
    or coalesce(length(spec->>'label'),0) not between 1 and 200
    or jsonb_typeof(v) not in ('boolean','null') then return null;end if;
   if v='null'::jsonb then fact:='null'::jsonb;
   elsif fact='null'::jsonb or fact->'value' is distinct from v then
    fact:=jsonb_build_object('value',v,'label',spec->>'label','sourceId','cimabecco:editorial','method','reported');
   end if;
  end if;
  result:=result||jsonb_build_object(k,fact);
 end loop;
 return result;
end$;
revoke all on function cima_atlas_v2_private.service_projection(jsonb,jsonb,jsonb) from public,anon,authenticated;
create or replace function cima_cms_private.atlas_v2_publish_services(p_entity uuid,p_expected uuid,p_source_md5 text,p_external_fields jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_status jsonb; v_entity public.cima_atlas_entities; v_req record;
 v_base uuid; v_base_fields jsonb:='{}';v_base_content jsonb:='{}';
 v_base_snapshot jsonb:='{"track":null,"photos":[],"relations":[]}';v_patch jsonb; v_base_md5 text;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(45320261211);
 -- Use the existing CAS, active-target, revision and snapshot freeze checks.
 v_status:=cima_cms_private.atlas_v2_prepare_publication(p_entity,p_expected,p_source_md5,p_external_fields);
 select * into v_entity from public.cima_atlas_entities where entity_id=p_entity;
 if v_entity.kind not in ('refuge','bivouac') or v_entity.publication_state<>'published' or p_expected is null
    or exists(select 1 from cima_atlas_v2_private.release_head where stage_id is not null) then return v_status;end if;
 select * into v_req from cima_atlas_v2_private.publication_queue_effective_v1
 where entity_id=p_entity and request_id=(v_status->>'request_id')::uuid and queue_state='ready_for_shadow' and snapshot_valid;
 if not found then return v_status;end if;
 select q.request_id,coalesce(f.fields,'{}'),coalesce(r.content,'{}'),q.editorial_snapshot,q.base_content_md5
 into v_base,v_base_fields,v_base_content,v_base_snapshot,v_base_md5
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id
 left join cima_atlas_v2_private.revision_fields f on f.revision_id=q.revision_id
 left join cima_cms_private.revisions r on r.id=q.revision_id
 where m.entity_id=p_entity;
 if not found then
  v_base_fields:='{}';v_base_content:='{}';v_base_snapshot:='{"track":null,"photos":[],"relations":[]}';
 elsif v_base_md5 is distinct from v_req.base_content_md5 then return v_status;end if;
 if v_req.queued_content is distinct from v_base_content or v_req.editorial_snapshot is distinct from v_base_snapshot then return v_status;end if;
 v_patch:=cima_atlas_v2_private.service_patch(v_base_fields,v_req.queued_fields,v_req.specs);
 if v_patch is null then return v_status;end if;
 if v_patch='{}'::jsonb and not exists(select 1 from cima_atlas_v2_private.service_publications p where p.entity_id=p_entity and p.base_request_id is not distinct from v_base) then return v_status;end if;
 insert into cima_atlas_v2_private.service_publications(request_id,entity_id,base_request_id,facts)
 values(v_req.request_id,p_entity,v_base,v_patch);
 update cima_atlas_v2_private.publication_queue set state='fast_published',finished_at=clock_timestamp()
 where request_id=v_req.request_id and state='ready_for_shadow';
 if not found then raise exception 'publication changed' using errcode='PT409';end if;
 return cima_cms_private.atlas_v2_publication_status(p_entity);
end$$;
create or replace function public.cima_atlas_v2_publish_services(p_entity uuid,p_expected uuid,p_source_md5 text,p_external_fields jsonb)
returns jsonb language sql set search_path to '' as $$
 select cima_cms_private.atlas_v2_publish_services(p_entity,p_expected,p_source_md5,p_external_fields)
$$;
revoke all on function cima_cms_private.atlas_v2_publish_services(uuid,uuid,text,jsonb),public.cima_atlas_v2_publish_services(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_publish_services(uuid,uuid,text,jsonb),public.cima_atlas_v2_publish_services(uuid,uuid,text,jsonb) to authenticated;
-- Public read returns only the approved service values, never revision IDs,
-- original payload, user identifiers, drafts or arbitrary field specifications.
create or replace function cima_cms_public_read.atlas_services(p_kind text,p_atlas_id text)
returns jsonb language sql stable security definer set search_path to '' as $$
 select jsonb_build_object('schema',1,'facts',p.facts)
 from public.cima_atlas_entities e
 join cima_atlas_v2_private.service_publications p using(entity_id)
 join cima_atlas_v2_private.publication_queue q on q.request_id=p.request_id and q.state='fast_published'
 where e.kind=p_kind and e.atlas_id=p_atlas_id and e.kind in ('refuge','bivouac') and e.publication_state='published'
 and p.base_request_id is not distinct from (
  select m.request_id from cima_atlas_v2_private.release_head h
  join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha where m.entity_id=e.entity_id
 )
 order by p.activated_at desc,p.request_id desc limit 1
$$;
create or replace function public.cima_atlas_v2_services(p_kind text,p_atlas_id text)
returns jsonb language sql stable set search_path to '' as $$
 select cima_cms_public_read.atlas_services(p_kind,p_atlas_id)
$$;
revoke all on function cima_cms_public_read.atlas_services(text,text),public.cima_atlas_v2_services(text,text) from public,anon,authenticated;
grant execute on function cima_cms_public_read.atlas_services(text,text),public.cima_atlas_v2_services(text,text) to anon,authenticated;
commit;
