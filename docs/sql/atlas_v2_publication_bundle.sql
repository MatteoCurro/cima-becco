-- Restore the complete immutable editorial snapshot and expose prepared requests
-- only to the same administrator who can prepare/cancel them.
begin;
create or replace function cima_atlas_v2_private.copy_restored_revision_fields()
returns trigger language plpgsql set search_path to '' as $$
begin
 if new.restored_from_id is not null then
  insert into cima_atlas_v2_private.revision_fields(revision_id,fields)
  select new.id,f.fields from cima_atlas_v2_private.revision_fields f
  join cima_cms_private.revisions r on r.id=f.revision_id
  where r.id=new.restored_from_id and r.kind=new.kind and r.atlas_id=new.atlas_id;
 end if;
 return new;
end$$;
revoke all on function cima_atlas_v2_private.copy_restored_revision_fields() from public,anon,authenticated;
drop trigger if exists atlas_v2_restore_fields on cima_cms_private.revisions;
create trigger atlas_v2_restore_fields after insert on cima_cms_private.revisions
for each row when (new.restored_from_id is not null)
execute function cima_atlas_v2_private.copy_restored_revision_fields();

create or replace function cima_cms_private.atlas_v2_publication_bundle(p_entity uuid,p_request uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_result jsonb;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then
  raise exception 'administrator required' using errcode='42501';
 end if;
 select jsonb_build_object('schema','cimabecco.atlas-publication-request.v1',
   'request_id',q.request_id,'entity_id',q.entity_id,'revision_id',q.revision_id,
   'base_content_md5',q.base_content_md5,'kind',q.kind,'atlas_id',q.atlas_id,'path',q.path,
   'publication_state',q.publication_state,'payload',q.payload,'external_fields',q.external_fields,
   'content_md5',d.content_md5,'source_path',d.source_path,'source_pointer',d.source_pointer,
   'source_blob_sha',d.source_blob_sha,'queued_content',q.queued_content,'queued_fields',q.queued_fields,
   'specs',coalesce((select jsonb_agg(to_jsonb(s) order by s.field_key)
       from cima_cms_private.atlas_v2_field_specs(q.kind,q.atlas_id) s),'[]'::jsonb))
 into v_result
 from cima_atlas_v2_private.publication_queue_ready_v1 q
 join cima_atlas_v2_private.entity_data d using(entity_id)
 where q.entity_id=p_entity and q.request_id=p_request;
 if v_result is null then raise exception 'stale publication request' using errcode='PT409';end if;
 return v_result;
end$$;
create or replace function public.cima_atlas_v2_publication_bundle(p_entity uuid,p_request uuid)
returns jsonb language sql stable set search_path to '' as $$
 select cima_cms_private.atlas_v2_publication_bundle(p_entity,p_request)
$$;
revoke all on function cima_cms_private.atlas_v2_publication_bundle(uuid,uuid),public.cima_atlas_v2_publication_bundle(uuid,uuid) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_publication_bundle(uuid,uuid),public.cima_atlas_v2_publication_bundle(uuid,uuid) to authenticated;
commit;
