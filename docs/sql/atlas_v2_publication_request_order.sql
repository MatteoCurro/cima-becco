create or replace function cima_cms_private.atlas_v2_publication_status(p_entity uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('request_id',q.request_id,'revision_id',q.revision_id,'requested_at',q.requested_at,
 'state',case when q.state='ready_for_shadow' and (q.revision_id is distinct from h.revision_id or q.base_content_md5 is distinct from md5(d.content_md5||':'||d.external_fields::text) or q.editorial_snapshot is distinct from cima_atlas_v2_private.editorial_snapshot(q.entity_id)) then 'stale' else q.state end)
 from cima_atlas_v2_private.publication_queue q join public.cima_atlas_entities e using(entity_id) join cima_atlas_v2_private.entity_data d using(entity_id)
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 where q.entity_id=p_entity order by (q.state='ready_for_shadow') desc,q.requested_at desc,q.request_id desc limit 1);
end$$;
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
 -- A photo or relation-only publication may have no text revision.
 select q.request_id into v_result from cima_atlas_v2_private.publication_queue q where q.entity_id=p_entity and q.state='ready_for_shadow' and q.revision_id is not distinct from v_head and q.base_content_md5=v_snapshot and q.editorial_snapshot=cima_atlas_v2_private.editorial_snapshot(p_entity);
 if found then return cima_cms_private.atlas_v2_publication_status(p_entity);end if;
 update cima_atlas_v2_private.publication_queue set state='superseded',finished_at=now() where entity_id=p_entity and state='ready_for_shadow';
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by,requested_at) values(p_entity,v_head,v_snapshot,'ready_for_shadow',auth.uid(),clock_timestamp()) returning request_id into v_result;
 return cima_cms_private.atlas_v2_publication_status(p_entity);
end$$;
