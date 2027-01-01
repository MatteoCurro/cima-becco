-- The active release may carry members forward unchanged. Verify the originating
-- export membership instead of requiring a new export of the same request.
-- Keep the existing invoker function, caller authorization and grants unchanged.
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
 if not found or v_e.base_md5 is null or v_e.path !~ (case p_kind when 'gym' then '^/palestre/[A-Za-z0-9_-]+/$' when 'cai' then '^/sezioni-cai/[A-Za-z0-9_-]+/$' when 'refuge' then '^/rifugi/[A-Za-z0-9_-]+/$' end) or not cima_cms_private.target_is_active(p_kind,p_atlas_id)
  or (p_kind='refuge' and not cima_cms_private.shelter_registered(p_kind,p_atlas_id)) then
  raise exception 'active canonical record required' using errcode='42501';end if;
 v_base:=v_e.base_md5;
 -- An active existing dossier overlay intentionally has NULL public_path.
 select m.request_id as member_request_id,m.public_path,q.request_id,q.revision_id,q.base_content_md5,q.editorial_snapshot,r.content into v_active
 from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=h.active_sha
 left join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id and q.entity_id=m.entity_id and q.state='exported'
  and exists(
   select 1 from cima_atlas_v2_private.release_members original
   where original.export_sha256=q.export_sha256
     and original.request_id=q.request_id
     and original.entity_id=q.entity_id
     and original.public_path is not distinct from m.public_path
  )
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

