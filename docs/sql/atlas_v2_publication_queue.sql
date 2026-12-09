-- Atlas V2 publication preparation: explicitly private until the final cutover.
-- Reuse the canonical entity, immutable revision chain and existing admin guard.
begin;
create table if not exists cima_atlas_v2_private.publication_queue (
 request_id uuid primary key default gen_random_uuid(),
 entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
 revision_id uuid references cima_cms_private.revisions(id) on delete restrict,
 base_content_md5 text not null check(base_content_md5 ~ '^[a-f0-9]{32}$'),
 state text not null check(state in ('ready_for_shadow','cancelled','superseded','exported')),
 requested_at timestamptz not null default now(),
 requested_by uuid references auth.users(id) on delete set null,
 finished_at timestamptz,
 check((state='ready_for_shadow')=(finished_at is null))
);
create unique index if not exists atlas_v2_one_ready_publication on cima_atlas_v2_private.publication_queue(entity_id) where state='ready_for_shadow';
alter table cima_atlas_v2_private.publication_queue enable row level security;
revoke all on cima_atlas_v2_private.publication_queue from public,anon,authenticated;

create or replace function cima_cms_private.atlas_v2_publication_status(p_entity uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('request_id',q.request_id,'revision_id',q.revision_id,'requested_at',q.requested_at,
 'state',case when q.state='ready_for_shadow' and (q.revision_id is distinct from h.revision_id or q.base_content_md5 is distinct from md5(d.content_md5||':'||d.external_fields::text)) then 'stale' else q.state end)
 from cima_atlas_v2_private.publication_queue q join public.cima_atlas_entities e using(entity_id) join cima_atlas_v2_private.entity_data d using(entity_id)
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 where q.entity_id=p_entity order by q.requested_at desc,q.request_id desc limit 1);
end$$;
drop function if exists public.cima_atlas_v2_prepare_publication(uuid,uuid,text);
drop function if exists cima_cms_private.atlas_v2_prepare_publication(uuid,uuid,text);
create or replace function cima_cms_private.atlas_v2_prepare_publication(p_entity uuid,p_expected uuid,p_source_md5 text,p_external_fields jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_entity public.cima_atlas_entities; v_head uuid; v_md5 text; v_snapshot text; v_external jsonb; v_result uuid;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 select * into v_entity from public.cima_atlas_entities where entity_id=p_entity;
 if not found or not cima_cms_private.target_is_active(v_entity.kind,v_entity.atlas_id) then raise exception 'unknown candidate';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_entity.kind||':'||v_entity.atlas_id,5491));
 select d.content_md5,d.external_fields,md5(d.content_md5||':'||d.external_fields::text) into v_md5,v_external,v_snapshot from cima_atlas_v2_private.entity_data d where d.entity_id=p_entity;
 select h.revision_id into v_head from cima_cms_private.entries h where h.kind=v_entity.kind and h.atlas_id=v_entity.atlas_id;
 if v_md5 is null or p_source_md5 is distinct from v_md5 or p_external_fields is distinct from v_external or p_expected is distinct from v_head then raise exception 'stale candidate; reload before queueing' using errcode='PT409';end if;
 if v_entity.publication_state='published' and v_head is null then raise exception 'save a revision before preparing publication' using errcode='22023';end if;
 select q.request_id into v_result from cima_atlas_v2_private.publication_queue q where q.entity_id=p_entity and q.state='ready_for_shadow' and q.revision_id is not distinct from v_head and q.base_content_md5=v_snapshot;
 if found then return cima_cms_private.atlas_v2_publication_status(p_entity);end if;
 update cima_atlas_v2_private.publication_queue set state='superseded',finished_at=now() where entity_id=p_entity and state='ready_for_shadow';
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by) values(p_entity,v_head,v_snapshot,'ready_for_shadow',auth.uid()) returning request_id into v_result;
 return cima_cms_private.atlas_v2_publication_status(p_entity);
end$$;
create or replace function cima_cms_private.atlas_v2_cancel_publication(p_entity uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_entity public.cima_atlas_entities;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 select * into v_entity from public.cima_atlas_entities where entity_id=p_entity;
 if not found then raise exception 'unknown candidate';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_entity.kind||':'||v_entity.atlas_id,5491));
 update cima_atlas_v2_private.publication_queue set state='cancelled',finished_at=now() where entity_id=p_entity and request_id=p_request and state='ready_for_shadow';
 if not found then raise exception 'stale publication request' using errcode='PT409';end if;
 return cima_cms_private.atlas_v2_publication_status(p_entity);
end$$;

create or replace function public.cima_atlas_v2_publication_status(p_entity uuid)
returns jsonb language sql stable set search_path to '' as $$select cima_cms_private.atlas_v2_publication_status(p_entity)$$;
create or replace function public.cima_atlas_v2_prepare_publication(p_entity uuid,p_expected uuid,p_source_md5 text,p_external_fields jsonb)
returns jsonb language sql set search_path to '' as $$select cima_cms_private.atlas_v2_prepare_publication(p_entity,p_expected,p_source_md5,p_external_fields)$$;
create or replace function public.cima_atlas_v2_cancel_publication(p_entity uuid,p_request uuid)
returns jsonb language sql set search_path to '' as $$select cima_cms_private.atlas_v2_cancel_publication(p_entity,p_request)$$;
revoke all on function cima_cms_private.atlas_v2_publication_status(uuid),cima_cms_private.atlas_v2_prepare_publication(uuid,uuid,text,jsonb),cima_cms_private.atlas_v2_cancel_publication(uuid,uuid),public.cima_atlas_v2_publication_status(uuid),public.cima_atlas_v2_prepare_publication(uuid,uuid,text,jsonb),public.cima_atlas_v2_cancel_publication(uuid,uuid) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_publication_status(uuid),cima_cms_private.atlas_v2_prepare_publication(uuid,uuid,text,jsonb),cima_cms_private.atlas_v2_cancel_publication(uuid,uuid),public.cima_atlas_v2_publication_status(uuid),public.cima_atlas_v2_prepare_publication(uuid,uuid,text,jsonb),public.cima_atlas_v2_cancel_publication(uuid,uuid) to authenticated;

-- Private worker input, never a public Data API endpoint.
create or replace view cima_atlas_v2_private.publication_queue_ready_v1 with (security_invoker=true) as
select q.request_id,q.entity_id,q.revision_id,q.base_content_md5,e.kind,e.atlas_id,e.path,e.publication_state,
 d.payload,d.external_fields,coalesce(r.content,'{}'::jsonb) as queued_content,coalesce(f.fields,'{}'::jsonb) as queued_fields
 from cima_atlas_v2_private.publication_queue q join public.cima_atlas_entities e using(entity_id)
 join cima_atlas_v2_private.entity_data d using(entity_id)
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 left join cima_cms_private.revisions r on r.id=q.revision_id and r.kind=e.kind and r.atlas_id=e.atlas_id
 left join cima_atlas_v2_private.revision_fields f on f.revision_id=q.revision_id
 where q.state='ready_for_shadow' and q.revision_id is not distinct from h.revision_id and q.base_content_md5=md5(d.content_md5||':'||d.external_fields::text);
revoke all on cima_atlas_v2_private.publication_queue_ready_v1 from public,anon,authenticated;
commit;
