-- Draft migration; promote with 'supabase migration new assigned_canonical_description'
-- No DDL or data changes are applied by the draft PR.
begin;
create or replace function cima_cms_private.canonical_description_assignment(p_kind text,p_atlas_id text)
returns uuid language sql set search_path='' as $$
 select a.id from public.cima_org_assignments a
 join public.cima_org_targets t on (t.kind,t.atlas_id)=(a.kind,a.atlas_id)
 join auth.users u on u.id=a.user_id
 where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and a.kind in ('gym','cai','refuge')
 and t.active and a.user_id=auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and a.role='manager' and a.revoked_at is null and a.valid_from<=clock_timestamp()
 and (a.valid_until is null or clock_timestamp()<a.valid_until)
 order by a.id limit 1
$$;
revoke all on function cima_cms_private.canonical_description_assignment(text,text) from public,anon,authenticated,service_role;

-- Only the public description (or own submitted description) is returned to the
-- scoped manager. Never reveal another editor's draft or other content fields.
create or replace function cima_cms_private.canonical_description_state(p_kind text,p_atlas_id text)
returns jsonb language plpgsql set search_path='' as $$
declare v_a uuid;v_e record;v_active record;v_legacy record;v_head uuid;v_current jsonb;v_fields jsonb;
 v_description text;v_pending record;v_state text:='ready';v_base text;v_snapshot jsonb;v_stage uuid;
begin
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 select e.entity_id,e.path,d.payload,d.content_md5,md5(d.content_md5||':'||d.external_fields::text) as base_md5 into v_e
 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where (e.kind,e.atlas_id)=(p_kind,p_atlas_id) and e.publication_state='published';
 if not found or v_e.base_md5 is null or v_e.path !~ (case p_kind when 'gym' then '^/palestre/[A-Za-z0-9_-]+/(p_kind,p_atlas_id)
  or (p_kind='refuge' and not cima_cms_private.shelter_registered(p_kind,p_atlas_id)) then
  raise exception 'active canonical record required' using errcode='42501';end if;
 v_base:=v_e.base_md5;
 -- An active existing dossier overlay intentionally has NULL public_path.
 select m.request_id as member_request_id,m.public_path,q.request_id,q.revision_id,q.base_content_md5,q.editorial_snapshot,r.content into v_active
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 left join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id and q.entity_id=m.entity_id and q.state='exported' and q.export_sha256=m.export_sha256
 left join cima_cms_private.revisions r on r.id=q.revision_id
 where h.singleton and m.entity_id=v_e.entity_id;
 select p.published_revision_id,r.content into v_legacy
 from cima_cms_private.description_publication p join cima_cms_private.revisions r on r.id=p.published_revision_id
 where (p.kind,p.atlas_id)=(p_kind,p_atlas_id);
 select h.revision_id,r.content into v_head,v_current from cima_cms_private.entries h
 join cima_cms_private.revisions r on r.id=h.revision_id where (h.kind,h.atlas_id)=(p_kind,p_atlas_id);
 v_fields:=cima_cms_private.atlas_v2_revision_fields(v_head);
 v_description:=coalesce(nullif(v_active.content->>'description',''),nullif(v_legacy.content->>'description',''),v_e.payload->>'description','');
 select q.request_id,q.revision_id,q.requested_by into v_pending from cima_atlas_v2_private.publication_queue q
 where q.entity_id=v_e.entity_id and q.state='ready_for_shadow' order by q.requested_at desc limit 1;
 select h.stage_id into v_stage from cima_atlas_v2_private.release_head h where h.singleton;
 v_snapshot:=cima_atlas_v2_private.editorial_snapshot(v_e.entity_id);
 if v_pending.request_id is not null then
  v_state:='queued';
  if v_pending.requested_by=auth.uid() and v_pending.revision_id=v_head then
    v_description:=coalesce(v_current->>'description',v_description);
  end if;
 elsif v_stage is not null then v_state:='busy';
 elsif v_active.member_request_id is not null and (v_active.request_id is null or (v_active.public_path is not null and v_active.public_path<>v_e.path)) then v_state:='blocked';
 elsif v_head is distinct from v_active.revision_id and not (
  v_active.revision_id is null and v_head is not null and v_head is not distinct from v_legacy.published_revision_id
  and v_fields='{}'::jsonb and coalesce(v_current,'{}'::jsonb)-'description'-'description_v1'='{}'::jsonb
 ) then v_state:='blocked';
 elsif v_active.base_content_md5 is not null and v_active.base_content_md5<>v_base then v_state:='blocked';
 elsif v_snapshot is distinct from coalesce(v_active.editorial_snapshot,'{"track":null,"photos":[],"relations":[]}'::jsonb)
   or v_fields ? 'section:description' or v_fields ? 'fact:description' then v_state:='blocked';
 end if;
 return jsonb_build_object('assignment',v_a,'revision_id',case when v_state='ready' then v_head else null end,
 'base_content_md5',v_base,'description',v_description,'state',v_state);
end $$;
revoke all on function cima_cms_private.canonical_description_state(text,text) from public,anon,authenticated,service_role;

create or replace function public.cima_org_canonical_description_get(p_kind text,p_atlas_id text)
returns jsonb language sql security definer set search_path='' as $$
 select cima_cms_private.canonical_description_state(p_kind,p_atlas_id)
$$;
revoke all on function public.cima_org_canonical_description_get(text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_get(text,text) to authenticated;

create or replace function public.cima_org_canonical_description_publish(
 p_kind text,p_atlas_id text,p_assignment uuid,p_expected_revision uuid,p_expected_base text,p_description text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_a uuid;v_state jsonb;v_e uuid;v_number integer;v_content jsonb;v_id uuid;v_request uuid;v_fields jsonb;
 v_description text:=btrim(p_description,E' \r\t\n');
begin
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_description is null or length(v_description) not between 1 and 2000 or v_description ~* '<[/]?[a-z][^>]*>' then
  raise exception 'invalid description' using errcode='22023';end if;
 -- Follow the private publisher's lock order. Never wait on a manager/admin
 -- target lock while holding a CMS lock: a conflicting older operation wins.
 if not pg_try_advisory_xact_lock(45320261211)
  or not pg_try_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491)) then
   raise exception 'publication busy; reload' using errcode='PT409';end if;
 begin
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update nowait;
 exception when lock_not_available then raise exception 'assignment changed; reload' using errcode='PT409';end;
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_a is distinct from p_assignment then raise exception 'stale assignment' using errcode='PT409';end if;
 -- Prevent a source refresh from changing the base between CAS and insertion.
 perform 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where (e.kind,e.atlas_id)=(p_kind,p_atlas_id) for update of e,d;
 v_state:=cima_cms_private.canonical_description_state(p_kind,p_atlas_id);
 if v_state->>'state'<>'ready' or v_state->>'revision_id' is distinct from p_expected_revision::text
  or v_state->>'base_content_md5' is distinct from p_expected_base then
  raise exception 'stale or pending editorial revision; reload before publishing' using errcode='PT409';end if;
 if v_description=btrim(v_state->>'description',E' \r\t\n') then return v_state;end if;
 select e.entity_id into v_e from public.cima_atlas_entities e where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
 select r.revision_no,r.content into v_number,v_content from cima_cms_private.revisions r where r.id=p_expected_revision;
 v_fields:=cima_cms_private.atlas_v2_revision_fields(p_expected_revision);
 -- The canonical text is the single editable description; a changed plain text
 -- intentionally drops only its now-stale rich projection. The old revision stays intact.
 v_content:=jsonb_set(coalesce(v_content,'{}'::jsonb)-'description_v1','{description}',to_jsonb(v_description),true);
 perform cima_cms_private.validate_content(p_kind,v_content);
 insert into cima_cms_private.revisions(kind,atlas_id,revision_no,parent_revision_id,restored_from_id,content,created_by)
 values(p_kind,p_atlas_id,coalesce(v_number,0)+1,p_expected_revision,null,v_content,auth.uid()) returning id into v_id;
 insert into cima_cms_private.entries(kind,atlas_id,revision_id) values(p_kind,p_atlas_id,v_id)
 on conflict(kind,atlas_id) do update set revision_id=excluded.revision_id;
 -- The publication view reads the exact revision fields, not just inherited fields.
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_id,v_fields);
 -- Existing triggers freeze specs and snapshot. Do not supersede any pending or exported request.
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by)
 values(v_e,v_id,p_expected_base,'ready_for_shadow',auth.uid()) returning request_id into v_request;
 return jsonb_build_object('assignment',v_a,'revision_id',null,'base_content_md5',p_expected_base,
  'description',v_description,'state','queued','request_id',v_request);
end $$;
revoke all on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) to authenticated;
commit;
 when 'cai' then '^/sezioni-cai/[A-Za-z0-9_-]+/(p_kind,p_atlas_id)
  or (p_kind='refuge' and not cima_cms_private.shelter_registered(p_kind,p_atlas_id)) then
  raise exception 'active canonical record required' using errcode='42501';end if;
 v_base:=v_e.base_md5;
 select q.revision_id,q.base_content_md5,q.editorial_snapshot,r.content into v_active
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id
 left join cima_cms_private.revisions r on r.id=q.revision_id
 where h.singleton and m.entity_id=v_e.entity_id and m.public_path is not null;
 select p.published_revision_id,r.content into v_legacy
 from cima_cms_private.description_publication p join cima_cms_private.revisions r on r.id=p.published_revision_id
 where (p.kind,p.atlas_id)=(p_kind,p_atlas_id);
 select h.revision_id,r.content into v_head,v_current from cima_cms_private.entries h
 join cima_cms_private.revisions r on r.id=h.revision_id where (h.kind,h.atlas_id)=(p_kind,p_atlas_id);
 v_fields:=cima_cms_private.atlas_v2_revision_fields(v_head);
 v_description:=coalesce(nullif(v_active.content->>'description',''),nullif(v_legacy.content->>'description',''),v_e.payload->>'description','');
 select q.request_id,q.revision_id,q.requested_by into v_pending from cima_atlas_v2_private.publication_queue q
 where q.entity_id=v_e.entity_id and q.state='ready_for_shadow' order by q.requested_at desc limit 1;
 select h.stage_id into v_stage from cima_atlas_v2_private.release_head h where h.singleton;
 v_snapshot:=cima_atlas_v2_private.editorial_snapshot(v_e.entity_id);
 if v_pending.request_id is not null then
  v_state:='queued';
  if v_pending.requested_by=auth.uid() and v_pending.revision_id=v_head then
    v_description:=coalesce(v_current->>'description',v_description);
  end if;
 elsif v_stage is not null then v_state:='busy';
 elsif v_head is distinct from v_active.revision_id and not (
  v_active.revision_id is null and v_head is not null and v_head is not distinct from v_legacy.published_revision_id
  and v_fields='{}'::jsonb and coalesce(v_current,'{}'::jsonb)-'description'-'description_v1'='{}'::jsonb
 ) then v_state:='blocked';
 elsif v_active.base_content_md5 is not null and v_active.base_content_md5<>v_base then v_state:='blocked';
 elsif v_snapshot is distinct from coalesce(v_active.editorial_snapshot,'{"track":null,"photos":[],"relations":[]}'::jsonb)
   or v_fields ? 'section:description' or v_fields ? 'fact:description' then v_state:='blocked';
 end if;
 return jsonb_build_object('assignment',v_a,'revision_id',case when v_state='ready' then v_head else null end,
 'base_content_md5',v_base,'description',v_description,'state',v_state);
end $$;
revoke all on function cima_cms_private.canonical_description_state(text,text) from public,anon,authenticated,service_role;

create or replace function public.cima_org_canonical_description_get(p_kind text,p_atlas_id text)
returns jsonb language sql security definer set search_path='' as $$
 select cima_cms_private.canonical_description_state(p_kind,p_atlas_id)
$$;
revoke all on function public.cima_org_canonical_description_get(text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_get(text,text) to authenticated;

create or replace function public.cima_org_canonical_description_publish(
 p_kind text,p_atlas_id text,p_assignment uuid,p_expected_revision uuid,p_expected_base text,p_description text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_a uuid;v_state jsonb;v_e uuid;v_number integer;v_content jsonb;v_id uuid;v_request uuid;v_fields jsonb;
 v_description text:=btrim(p_description,E' \r\t\n');
begin
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_description is null or length(v_description) not between 1 and 2000 or v_description ~* '<[/]?[a-z][^>]*>' then
  raise exception 'invalid description' using errcode='22023';end if;
 -- Follow the private publisher's lock order. Never wait on a manager/admin
 -- target lock while holding a CMS lock: a conflicting older operation wins.
 if not pg_try_advisory_xact_lock(45320261211)
  or not pg_try_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491)) then
   raise exception 'publication busy; reload' using errcode='PT409';end if;
 begin
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update nowait;
 exception when lock_not_available then raise exception 'assignment changed; reload' using errcode='PT409';end;
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_a is distinct from p_assignment then raise exception 'stale assignment' using errcode='PT409';end if;
 -- Prevent a source refresh from changing the base between CAS and insertion.
 perform 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where (e.kind,e.atlas_id)=(p_kind,p_atlas_id) for update of e,d;
 v_state:=cima_cms_private.canonical_description_state(p_kind,p_atlas_id);
 if v_state->>'state'<>'ready' or v_state->>'revision_id' is distinct from p_expected_revision::text
  or v_state->>'base_content_md5' is distinct from p_expected_base then
  raise exception 'stale or pending editorial revision; reload before publishing' using errcode='PT409';end if;
 if v_description=btrim(v_state->>'description',E' \r\t\n') then return v_state;end if;
 select e.entity_id into v_e from public.cima_atlas_entities e where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
 select r.revision_no,r.content into v_number,v_content from cima_cms_private.revisions r where r.id=p_expected_revision;
 v_fields:=cima_cms_private.atlas_v2_revision_fields(p_expected_revision);
 -- The canonical text is the single editable description; a changed plain text
 -- intentionally drops only its now-stale rich projection. The old revision stays intact.
 v_content:=jsonb_set(coalesce(v_content,'{}'::jsonb)-'description_v1','{description}',to_jsonb(v_description),true);
 perform cima_cms_private.validate_content(p_kind,v_content);
 insert into cima_cms_private.revisions(kind,atlas_id,revision_no,parent_revision_id,restored_from_id,content,created_by)
 values(p_kind,p_atlas_id,coalesce(v_number,0)+1,p_expected_revision,null,v_content,auth.uid()) returning id into v_id;
 insert into cima_cms_private.entries(kind,atlas_id,revision_id) values(p_kind,p_atlas_id,v_id)
 on conflict(kind,atlas_id) do update set revision_id=excluded.revision_id;
 -- The publication view reads the exact revision fields, not just inherited fields.
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_id,v_fields);
 -- Existing triggers freeze specs and snapshot. Do not supersede any pending or exported request.
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by)
 values(v_e,v_id,p_expected_base,'ready_for_shadow',auth.uid()) returning request_id into v_request;
 return jsonb_build_object('assignment',v_a,'revision_id',null,'base_content_md5',p_expected_base,
  'description',v_description,'state','queued','request_id',v_request);
end $$;
revoke all on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) to authenticated;
commit;
 when 'refuge' then '^/rifugi/[A-Za-z0-9_-]+/(p_kind,p_atlas_id)
  or (p_kind='refuge' and not cima_cms_private.shelter_registered(p_kind,p_atlas_id)) then
  raise exception 'active canonical record required' using errcode='42501';end if;
 v_base:=v_e.base_md5;
 select q.revision_id,q.base_content_md5,q.editorial_snapshot,r.content into v_active
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id
 left join cima_cms_private.revisions r on r.id=q.revision_id
 where h.singleton and m.entity_id=v_e.entity_id and m.public_path is not null;
 select p.published_revision_id,r.content into v_legacy
 from cima_cms_private.description_publication p join cima_cms_private.revisions r on r.id=p.published_revision_id
 where (p.kind,p.atlas_id)=(p_kind,p_atlas_id);
 select h.revision_id,r.content into v_head,v_current from cima_cms_private.entries h
 join cima_cms_private.revisions r on r.id=h.revision_id where (h.kind,h.atlas_id)=(p_kind,p_atlas_id);
 v_fields:=cima_cms_private.atlas_v2_revision_fields(v_head);
 v_description:=coalesce(nullif(v_active.content->>'description',''),nullif(v_legacy.content->>'description',''),v_e.payload->>'description','');
 select q.request_id,q.revision_id,q.requested_by into v_pending from cima_atlas_v2_private.publication_queue q
 where q.entity_id=v_e.entity_id and q.state='ready_for_shadow' order by q.requested_at desc limit 1;
 select h.stage_id into v_stage from cima_atlas_v2_private.release_head h where h.singleton;
 v_snapshot:=cima_atlas_v2_private.editorial_snapshot(v_e.entity_id);
 if v_pending.request_id is not null then
  v_state:='queued';
  if v_pending.requested_by=auth.uid() and v_pending.revision_id=v_head then
    v_description:=coalesce(v_current->>'description',v_description);
  end if;
 elsif v_stage is not null then v_state:='busy';
 elsif v_head is distinct from v_active.revision_id and not (
  v_active.revision_id is null and v_head is not null and v_head is not distinct from v_legacy.published_revision_id
  and v_fields='{}'::jsonb and coalesce(v_current,'{}'::jsonb)-'description'-'description_v1'='{}'::jsonb
 ) then v_state:='blocked';
 elsif v_active.base_content_md5 is not null and v_active.base_content_md5<>v_base then v_state:='blocked';
 elsif v_snapshot is distinct from coalesce(v_active.editorial_snapshot,'{"track":null,"photos":[],"relations":[]}'::jsonb)
   or v_fields ? 'section:description' or v_fields ? 'fact:description' then v_state:='blocked';
 end if;
 return jsonb_build_object('assignment',v_a,'revision_id',case when v_state='ready' then v_head else null end,
 'base_content_md5',v_base,'description',v_description,'state',v_state);
end $$;
revoke all on function cima_cms_private.canonical_description_state(text,text) from public,anon,authenticated,service_role;

create or replace function public.cima_org_canonical_description_get(p_kind text,p_atlas_id text)
returns jsonb language sql security definer set search_path='' as $$
 select cima_cms_private.canonical_description_state(p_kind,p_atlas_id)
$$;
revoke all on function public.cima_org_canonical_description_get(text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_get(text,text) to authenticated;

create or replace function public.cima_org_canonical_description_publish(
 p_kind text,p_atlas_id text,p_assignment uuid,p_expected_revision uuid,p_expected_base text,p_description text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_a uuid;v_state jsonb;v_e uuid;v_number integer;v_content jsonb;v_id uuid;v_request uuid;v_fields jsonb;
 v_description text:=btrim(p_description,E' \r\t\n');
begin
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_description is null or length(v_description) not between 1 and 2000 or v_description ~* '<[/]?[a-z][^>]*>' then
  raise exception 'invalid description' using errcode='22023';end if;
 -- Follow the private publisher's lock order. Never wait on a manager/admin
 -- target lock while holding a CMS lock: a conflicting older operation wins.
 if not pg_try_advisory_xact_lock(45320261211)
  or not pg_try_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491)) then
   raise exception 'publication busy; reload' using errcode='PT409';end if;
 begin
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update nowait;
 exception when lock_not_available then raise exception 'assignment changed; reload' using errcode='PT409';end;
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_a is distinct from p_assignment then raise exception 'stale assignment' using errcode='PT409';end if;
 -- Prevent a source refresh from changing the base between CAS and insertion.
 perform 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where (e.kind,e.atlas_id)=(p_kind,p_atlas_id) for update of e,d;
 v_state:=cima_cms_private.canonical_description_state(p_kind,p_atlas_id);
 if v_state->>'state'<>'ready' or v_state->>'revision_id' is distinct from p_expected_revision::text
  or v_state->>'base_content_md5' is distinct from p_expected_base then
  raise exception 'stale or pending editorial revision; reload before publishing' using errcode='PT409';end if;
 if v_description=btrim(v_state->>'description',E' \r\t\n') then return v_state;end if;
 select e.entity_id into v_e from public.cima_atlas_entities e where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
 select r.revision_no,r.content into v_number,v_content from cima_cms_private.revisions r where r.id=p_expected_revision;
 v_fields:=cima_cms_private.atlas_v2_revision_fields(p_expected_revision);
 -- The canonical text is the single editable description; a changed plain text
 -- intentionally drops only its now-stale rich projection. The old revision stays intact.
 v_content:=jsonb_set(coalesce(v_content,'{}'::jsonb)-'description_v1','{description}',to_jsonb(v_description),true);
 perform cima_cms_private.validate_content(p_kind,v_content);
 insert into cima_cms_private.revisions(kind,atlas_id,revision_no,parent_revision_id,restored_from_id,content,created_by)
 values(p_kind,p_atlas_id,coalesce(v_number,0)+1,p_expected_revision,null,v_content,auth.uid()) returning id into v_id;
 insert into cima_cms_private.entries(kind,atlas_id,revision_id) values(p_kind,p_atlas_id,v_id)
 on conflict(kind,atlas_id) do update set revision_id=excluded.revision_id;
 -- The publication view reads the exact revision fields, not just inherited fields.
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_id,v_fields);
 -- Existing triggers freeze specs and snapshot. Do not supersede any pending or exported request.
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by)
 values(v_e,v_id,p_expected_base,'ready_for_shadow',auth.uid()) returning request_id into v_request;
 return jsonb_build_object('assignment',v_a,'revision_id',null,'base_content_md5',p_expected_base,
  'description',v_description,'state','queued','request_id',v_request);
end $$;
revoke all on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) to authenticated;
commit;
 end) or not cima_cms_private.target_is_active(p_kind,p_atlas_id)
  or (p_kind='refuge' and not cima_cms_private.shelter_registered(p_kind,p_atlas_id)) then
  raise exception 'active canonical record required' using errcode='42501';end if;
 v_base:=v_e.base_md5;
 select q.revision_id,q.base_content_md5,q.editorial_snapshot,r.content into v_active
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id
 left join cima_cms_private.revisions r on r.id=q.revision_id
 where h.singleton and m.entity_id=v_e.entity_id and m.public_path is not null;
 select p.published_revision_id,r.content into v_legacy
 from cima_cms_private.description_publication p join cima_cms_private.revisions r on r.id=p.published_revision_id
 where (p.kind,p.atlas_id)=(p_kind,p_atlas_id);
 select h.revision_id,r.content into v_head,v_current from cima_cms_private.entries h
 join cima_cms_private.revisions r on r.id=h.revision_id where (h.kind,h.atlas_id)=(p_kind,p_atlas_id);
 v_fields:=cima_cms_private.atlas_v2_revision_fields(v_head);
 v_description:=coalesce(nullif(v_active.content->>'description',''),nullif(v_legacy.content->>'description',''),v_e.payload->>'description','');
 select q.request_id,q.revision_id,q.requested_by into v_pending from cima_atlas_v2_private.publication_queue q
 where q.entity_id=v_e.entity_id and q.state='ready_for_shadow' order by q.requested_at desc limit 1;
 select h.stage_id into v_stage from cima_atlas_v2_private.release_head h where h.singleton;
 v_snapshot:=cima_atlas_v2_private.editorial_snapshot(v_e.entity_id);
 if v_pending.request_id is not null then
  v_state:='queued';
  if v_pending.requested_by=auth.uid() and v_pending.revision_id=v_head then
    v_description:=coalesce(v_current->>'description',v_description);
  end if;
 elsif v_stage is not null then v_state:='busy';
 elsif v_head is distinct from v_active.revision_id and not (
  v_active.revision_id is null and v_head is not null and v_head is not distinct from v_legacy.published_revision_id
  and v_fields='{}'::jsonb and coalesce(v_current,'{}'::jsonb)-'description'-'description_v1'='{}'::jsonb
 ) then v_state:='blocked';
 elsif v_active.base_content_md5 is not null and v_active.base_content_md5<>v_base then v_state:='blocked';
 elsif v_snapshot is distinct from coalesce(v_active.editorial_snapshot,'{"track":null,"photos":[],"relations":[]}'::jsonb)
   or v_fields ? 'section:description' or v_fields ? 'fact:description' then v_state:='blocked';
 end if;
 return jsonb_build_object('assignment',v_a,'revision_id',case when v_state='ready' then v_head else null end,
 'base_content_md5',v_base,'description',v_description,'state',v_state);
end $$;
revoke all on function cima_cms_private.canonical_description_state(text,text) from public,anon,authenticated,service_role;

create or replace function public.cima_org_canonical_description_get(p_kind text,p_atlas_id text)
returns jsonb language sql security definer set search_path='' as $$
 select cima_cms_private.canonical_description_state(p_kind,p_atlas_id)
$$;
revoke all on function public.cima_org_canonical_description_get(text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_get(text,text) to authenticated;

create or replace function public.cima_org_canonical_description_publish(
 p_kind text,p_atlas_id text,p_assignment uuid,p_expected_revision uuid,p_expected_base text,p_description text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_a uuid;v_state jsonb;v_e uuid;v_number integer;v_content jsonb;v_id uuid;v_request uuid;v_fields jsonb;
 v_description text:=btrim(p_description,E' \r\t\n');
begin
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_description is null or length(v_description) not between 1 and 2000 or v_description ~* '<[/]?[a-z][^>]*>' then
  raise exception 'invalid description' using errcode='22023';end if;
 -- Follow the private publisher's lock order. Never wait on a manager/admin
 -- target lock while holding a CMS lock: a conflicting older operation wins.
 if not pg_try_advisory_xact_lock(45320261211)
  or not pg_try_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491)) then
   raise exception 'publication busy; reload' using errcode='PT409';end if;
 begin
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update nowait;
 exception when lock_not_available then raise exception 'assignment changed; reload' using errcode='PT409';end;
 v_a:=cima_cms_private.canonical_description_assignment(p_kind,p_atlas_id);
 if v_a is null then raise exception 'active verified manager assignment required' using errcode='42501';end if;
 if v_a is distinct from p_assignment then raise exception 'stale assignment' using errcode='PT409';end if;
 -- Prevent a source refresh from changing the base between CAS and insertion.
 perform 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where (e.kind,e.atlas_id)=(p_kind,p_atlas_id) for update of e,d;
 v_state:=cima_cms_private.canonical_description_state(p_kind,p_atlas_id);
 if v_state->>'state'<>'ready' or v_state->>'revision_id' is distinct from p_expected_revision::text
  or v_state->>'base_content_md5' is distinct from p_expected_base then
  raise exception 'stale or pending editorial revision; reload before publishing' using errcode='PT409';end if;
 if v_description=btrim(v_state->>'description',E' \r\t\n') then return v_state;end if;
 select e.entity_id into v_e from public.cima_atlas_entities e where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
 select r.revision_no,r.content into v_number,v_content from cima_cms_private.revisions r where r.id=p_expected_revision;
 v_fields:=cima_cms_private.atlas_v2_revision_fields(p_expected_revision);
 -- The canonical text is the single editable description; a changed plain text
 -- intentionally drops only its now-stale rich projection. The old revision stays intact.
 v_content:=jsonb_set(coalesce(v_content,'{}'::jsonb)-'description_v1','{description}',to_jsonb(v_description),true);
 perform cima_cms_private.validate_content(p_kind,v_content);
 insert into cima_cms_private.revisions(kind,atlas_id,revision_no,parent_revision_id,restored_from_id,content,created_by)
 values(p_kind,p_atlas_id,coalesce(v_number,0)+1,p_expected_revision,null,v_content,auth.uid()) returning id into v_id;
 insert into cima_cms_private.entries(kind,atlas_id,revision_id) values(p_kind,p_atlas_id,v_id)
 on conflict(kind,atlas_id) do update set revision_id=excluded.revision_id;
 -- The publication view reads the exact revision fields, not just inherited fields.
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_id,v_fields);
 -- Existing triggers freeze specs and snapshot. Do not supersede any pending or exported request.
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by)
 values(v_e,v_id,p_expected_base,'ready_for_shadow',auth.uid()) returning request_id into v_request;
 return jsonb_build_object('assignment',v_a,'revision_id',null,'base_content_md5',p_expected_base,
  'description',v_description,'state','queued','request_id',v_request);
end $$;
revoke all on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cima_org_canonical_description_publish(text,text,uuid,uuid,text,text) to authenticated;
commit;
