-- Durable two-phase release register. Staging never changes public identities.
begin;
create table if not exists cima_atlas_v2_private.release_members(
 export_sha256 text not null references cima_atlas_v2_private.publication_exports(sha256) on delete restrict,
 request_id uuid not null references cima_atlas_v2_private.publication_queue(request_id) on delete restrict,
 entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
 public_path text, draft_path text,
 primary key(export_sha256,request_id),unique(export_sha256,entity_id),
 check((public_path is null)=(draft_path is null)),
 check(public_path is null or public_path ~ '^/falesie/[a-z0-9-]+(/(vie|settori)/[a-z0-9-]+)?/$')
);
create index if not exists release_members_entity_idx on cima_atlas_v2_private.release_members(entity_id) where public_path is not null;
create table if not exists cima_atlas_v2_private.release_head(
 singleton boolean primary key default true check(singleton),
 active_sha text references cima_atlas_v2_private.publication_exports(sha256),
 staged_sha text references cima_atlas_v2_private.publication_exports(sha256),
 stage_id uuid,
 stage_kind text check(stage_kind in ('publish','rollback')),
 staged_at timestamptz,
 check((stage_id is null)=(stage_kind is null)),
 check((stage_id is null)=(staged_at is null)),
 check(stage_id is not null or staged_sha is null),
 check(stage_kind is distinct from 'publish' or staged_sha is not null)
);
insert into cima_atlas_v2_private.release_head(singleton) values(true) on conflict do nothing;
create table if not exists cima_atlas_v2_private.release_events(
 event_id uuid primary key default gen_random_uuid(),
 stage_id uuid not null unique,
 from_sha text references cima_atlas_v2_private.publication_exports(sha256),
 to_sha text references cima_atlas_v2_private.publication_exports(sha256),
 kind text not null check(kind in ('publish','rollback')),
 github_run_id text not null check(github_run_id ~ '^[0-9]+$'),
 activated_at timestamptz not null default clock_timestamp()
);
alter table cima_atlas_v2_private.release_members enable row level security;
alter table cima_atlas_v2_private.release_head enable row level security;
alter table cima_atlas_v2_private.release_events enable row level security;
revoke all on cima_atlas_v2_private.release_members,cima_atlas_v2_private.release_head,cima_atlas_v2_private.release_events from public,anon,authenticated;
create or replace view cima_atlas_v2_private.publication_queue_effective_v1 with (security_invoker=true) as
with choices as (
 select q.*,row_number() over(partition by q.entity_id order by
  (q.state='ready_for_shadow') desc,q.requested_at desc,q.request_id desc) as priority
 from cima_atlas_v2_private.publication_queue q
 where q.state='ready_for_shadow' or (q.state='exported' and exists(
  select 1 from cima_atlas_v2_private.release_members m join cima_atlas_v2_private.release_head h on h.active_sha=m.export_sha256
  where m.request_id=q.request_id))
)
select q.request_id,q.entity_id,q.revision_id,q.base_content_md5,q.state as queue_state,
 e.kind,e.atlas_id,e.path,case when d.origin='manual' and e.kind in ('climbing_crag','climbing_sector','climbing_route') then 'draft' else e.publication_state end as publication_state,d.payload,d.external_fields,d.content_md5,
 d.source_path,d.source_pointer,d.source_blob_sha,
 coalesce(r.content,'{}'::jsonb) as queued_content,coalesce(f.fields,'{}'::jsonb) as queued_fields,
 q.projection_specs as specs,
 (q.base_content_md5=md5(d.content_md5||':'||d.external_fields::text)
  and (q.state='exported' or q.revision_id is not distinct from h.revision_id)
  and (q.revision_id is null or r.id is not null)
  and q.projection_specs is not null and q.editorial_snapshot is not null
  and (q.state='exported' or q.editorial_snapshot=cima_atlas_v2_private.editorial_snapshot(q.entity_id))) as snapshot_valid,
 q.editorial_snapshot,q.requested_at
from choices q join public.cima_atlas_entities e using(entity_id)
 join cima_atlas_v2_private.entity_data d using(entity_id)
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 left join cima_cms_private.revisions r on r.id=q.revision_id and r.kind=e.kind and r.atlas_id=e.atlas_id
 left join cima_atlas_v2_private.revision_fields f on f.revision_id=q.revision_id
where q.priority=1;
revoke all on cima_atlas_v2_private.publication_queue_effective_v1 from public,anon,authenticated;

-- Finalization is callable only by the trusted private worker AFTER Pages success.
create or replace function cima_atlas_v2_private.activate_release(p_stage uuid,p_sha text,p_run text)
returns jsonb language plpgsql set search_path='' as $$
declare h cima_atlas_v2_private.release_head; prior cima_atlas_v2_private.release_events;
begin
 perform pg_advisory_xact_lock(45320261211);
 select * into prior from cima_atlas_v2_private.release_events where stage_id=p_stage;
 if found then
  if prior.to_sha is distinct from p_sha then raise exception 'stage already activated with another digest';end if;
  return jsonb_build_object('active',prior.to_sha,'stage_id',p_stage,'idempotent',true);
 end if;
 select * into h from cima_atlas_v2_private.release_head where singleton for update;
 if h.stage_id is distinct from p_stage or h.staged_sha is distinct from p_sha or p_stage is null then raise exception 'stale stage';end if;
 -- Preserve all identities/history. Only previously released manual climbing additions change visibility.
 update public.cima_atlas_entities e set publication_state='draft',path=m.draft_path
 from cima_atlas_v2_private.release_members m
 where m.export_sha256=h.active_sha and m.entity_id=e.entity_id and m.public_path is not null
 and not exists(select 1 from cima_atlas_v2_private.release_members n where n.export_sha256=p_sha and n.entity_id=e.entity_id and n.public_path is not null);
 update public.cima_atlas_entities e set publication_state='published',path=m.public_path
 from cima_atlas_v2_private.release_members m
 where m.export_sha256=p_sha and m.entity_id=e.entity_id and m.public_path is not null;
 insert into cima_atlas_v2_private.release_events(stage_id,from_sha,to_sha,kind,github_run_id) values(p_stage,h.active_sha,p_sha,h.stage_kind,p_run);
 update cima_atlas_v2_private.release_head set active_sha=p_sha,staged_sha=null,stage_id=null,stage_kind=null,staged_at=null where singleton;
 return jsonb_build_object('active',p_sha,'stage_id',p_stage,'idempotent',false);
end$$;
revoke all on function cima_atlas_v2_private.activate_release(uuid,text,text) from public,anon,authenticated;

create or replace function cima_cms_private.atlas_v2_release_history()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('active',h.active_sha,'staged',h.staged_sha,'stage_id',h.stage_id,'stage_kind',h.stage_kind,
 'pending',(select count(*) from cima_atlas_v2_private.publication_queue where state='ready_for_shadow'),
 'history',coalesce((select jsonb_agg(to_jsonb(x) order by x.activated_at desc) from (select e.to_sha as sha256,e.kind,e.activated_at,p.request_count,p.changed_files from cima_atlas_v2_private.release_events e left join cima_atlas_v2_private.publication_exports p on p.sha256=e.to_sha order by e.activated_at desc limit 30) x),'[]'::jsonb)) from cima_atlas_v2_private.release_head h where h.singleton);
end$$;
create or replace function public.cima_atlas_v2_release_history() returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_release_history()$$;
create or replace function cima_cms_private.atlas_v2_request_rollback(p_expected text,p_target text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h cima_atlas_v2_private.release_head;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(45320261211);
 select * into h from cima_atlas_v2_private.release_head where singleton for update;
 if h.active_sha is distinct from p_expected or h.stage_id is not null or h.active_sha is not distinct from p_target then raise exception 'release changed' using errcode='PT409';end if;
 if exists(select 1 from cima_atlas_v2_private.publication_queue where state='ready_for_shadow') then raise exception 'finish or cancel pending requests first' using errcode='PT409';end if;
 if p_target is not null and not exists(select 1 from cima_atlas_v2_private.release_events where to_sha=p_target) then raise exception 'unknown released version';end if;
 update cima_atlas_v2_private.release_head set staged_sha=p_target,stage_id=gen_random_uuid(),stage_kind='rollback',staged_at=clock_timestamp() where singleton;
 return cima_cms_private.atlas_v2_release_history();
end$$;
create or replace function public.cima_atlas_v2_request_rollback(p_expected text,p_target text) returns jsonb language sql set search_path='' as $$select cima_cms_private.atlas_v2_request_rollback(p_expected,p_target)$$;
revoke all on function cima_cms_private.atlas_v2_release_history(),public.cima_atlas_v2_release_history(),cima_cms_private.atlas_v2_request_rollback(text,text),public.cima_atlas_v2_request_rollback(text,text) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_release_history(),public.cima_atlas_v2_release_history(),cima_cms_private.atlas_v2_request_rollback(text,text),public.cima_atlas_v2_request_rollback(text,text) to authenticated;
commit;
