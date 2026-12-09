-- Freeze registry mappings at request time and keep the latest successfully
-- exported revision of every entity in every subsequent shadow publication.
-- Existing canonical content and identities are not changed.
begin;
alter table cima_atlas_v2_private.publication_queue
 add column if not exists projection_specs jsonb check(jsonb_typeof(projection_specs)='array');
create or replace function cima_atlas_v2_private.freeze_publication_specs()
returns trigger language plpgsql set search_path to '' as $$
begin
 select coalesce(jsonb_agg(to_jsonb(s) order by s.field_key),'[]'::jsonb)
 into new.projection_specs
 from public.cima_atlas_entities e
 cross join lateral cima_cms_private.atlas_v2_field_specs(e.kind,e.atlas_id) s
 where e.entity_id=new.entity_id;
 return new;
end$$;
revoke all on function cima_atlas_v2_private.freeze_publication_specs() from public,anon,authenticated;
drop trigger if exists atlas_v2_freeze_publication_specs on cima_atlas_v2_private.publication_queue;
create trigger atlas_v2_freeze_publication_specs before insert on cima_atlas_v2_private.publication_queue
 for each row execute function cima_atlas_v2_private.freeze_publication_specs();

create or replace view cima_atlas_v2_private.publication_queue_effective_v1 with (security_invoker=true) as
with choices as (
 select q.*,row_number() over(partition by q.entity_id order by
  (q.state='ready_for_shadow') desc,q.requested_at desc,q.request_id desc) as priority
 from cima_atlas_v2_private.publication_queue q
 where q.state in ('ready_for_shadow','exported')
)
select q.request_id,q.entity_id,q.revision_id,q.base_content_md5,q.state as queue_state,
 e.kind,e.atlas_id,e.path,e.publication_state,d.payload,d.external_fields,d.content_md5,
 d.source_path,d.source_pointer,d.source_blob_sha,
 coalesce(r.content,'{}'::jsonb) as queued_content,coalesce(f.fields,'{}'::jsonb) as queued_fields,
 q.projection_specs as specs,
 (q.base_content_md5=md5(d.content_md5||':'||d.external_fields::text)
  and (q.state='exported' or q.revision_id is not distinct from h.revision_id)
  and (q.revision_id is null or r.id is not null)
  and q.projection_specs is not null) as snapshot_valid
from choices q join public.cima_atlas_entities e using(entity_id)
 join cima_atlas_v2_private.entity_data d using(entity_id)
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 left join cima_cms_private.revisions r on r.id=q.revision_id and r.kind=e.kind and r.atlas_id=e.atlas_id
 left join cima_atlas_v2_private.revision_fields f on f.revision_id=q.revision_id
where q.priority=1;
revoke all on cima_atlas_v2_private.publication_queue_effective_v1 from public,anon,authenticated;
create index if not exists atlas_v2_queue_effective_idx on cima_atlas_v2_private.publication_queue(entity_id,requested_at desc,request_id desc) where state in ('ready_for_shadow','exported');
commit;
