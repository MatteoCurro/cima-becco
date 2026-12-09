-- Request-time snapshots of manually curated links, photo attachments and topo heads.
-- No copies of original bytes or imported relations, no mutation of baseline.
begin;
alter table cima_atlas_v2_private.publication_queue add column if not exists editorial_snapshot jsonb
 check(jsonb_typeof(editorial_snapshot)='object');
create or replace function cima_atlas_v2_private.editorial_snapshot(p_entity uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
 'relations',coalesce((select jsonb_agg(jsonb_build_object('from',r.from_entity_id,'to',r.to_entity_id,'type',r.relation_type,'active',coalesce(r.evidence->>'publication_state','candidate')<>'withdrawn') order by r.from_entity_id,r.to_entity_id,r.relation_type)
 from cima_atlas_v2_private.entity_relations r where (r.from_entity_id=p_entity or r.to_entity_id=p_entity) and r.evidence->>'method'='manual_admin_candidate'),'[]'::jsonb),
 'photos',coalesce((select jsonb_agg(jsonb_build_object('asset_id',a.asset_id,'sha256',a.sha256,'key',a.storage_key,'mime',a.metadata->>'mime','bytes',a.metadata->'stored_bytes','role',l.role,'author',l.editorial_metadata->>'author','license',l.editorial_metadata->>'license','caption',l.editorial_metadata->>'caption','position',l.position,
 'topos',coalesce((select jsonb_agg(jsonb_build_object('route_entity_id',t.route_entity_id,'revision',t.revision,'document',t.document) order by t.route_entity_id) from (select distinct on (route_entity_id) route_entity_id,revision,document from cima_atlas_v2_private.photo_topo_revisions where asset_id=a.asset_id order by route_entity_id,revision desc) t),'[]'::jsonb)) order by l.position,a.asset_id,l.role)
 from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id)
 where l.entity_id=p_entity and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private' and coalesce(l.editorial_metadata->>'publication_state','candidate')<>'withdrawn'),'[]'::jsonb))
$$;
revoke all on function cima_atlas_v2_private.editorial_snapshot(uuid) from public,anon,authenticated;
create or replace function cima_atlas_v2_private.freeze_editorial_snapshot()
returns trigger language plpgsql set search_path='' as $$
begin new.editorial_snapshot:=cima_atlas_v2_private.editorial_snapshot(new.entity_id);return new;end$$;
revoke all on function cima_atlas_v2_private.freeze_editorial_snapshot() from public,anon,authenticated;
drop trigger if exists atlas_v2_freeze_editorial_snapshot on cima_atlas_v2_private.publication_queue;
create trigger atlas_v2_freeze_editorial_snapshot before insert on cima_atlas_v2_private.publication_queue
for each row execute function cima_atlas_v2_private.freeze_editorial_snapshot();
create or replace function cima_cms_private.atlas_v2_publication_status(p_entity uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('request_id',q.request_id,'revision_id',q.revision_id,'requested_at',q.requested_at,
 'state',case when q.state='ready_for_shadow' and (q.revision_id is distinct from h.revision_id or q.base_content_md5 is distinct from md5(d.content_md5||':'||d.external_fields::text) or q.editorial_snapshot is distinct from cima_atlas_v2_private.editorial_snapshot(q.entity_id)) then 'stale' else q.state end)
 from cima_atlas_v2_private.publication_queue q join public.cima_atlas_entities e using(entity_id) join cima_atlas_v2_private.entity_data d using(entity_id)
 left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id
 where q.entity_id=p_entity order by q.requested_at desc,q.request_id desc limit 1);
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
 insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by) values(p_entity,v_head,v_snapshot,'ready_for_shadow',auth.uid()) returning request_id into v_result;
 return cima_cms_private.atlas_v2_publication_status(p_entity);
end$$;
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
-- Non-destructive withdrawal: imported/source links are never removed here.
create or replace function cima_cms_private.atlas_v2_withdraw_relation(p_from uuid,p_to uuid,p_type text)
returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_type='part_of' then raise exception 'structural parent cannot be withdrawn here';end if;
 update cima_atlas_v2_private.entity_relations set evidence=evidence||jsonb_build_object('publication_state','withdrawn','withdrawn_at',now(),'withdrawn_by',auth.uid())
 where from_entity_id=p_from and to_entity_id=p_to and relation_type=p_type and evidence->>'method'='manual_admin_candidate' and coalesce(evidence->>'publication_state','candidate')<>'withdrawn';
 get diagnostics n=row_count;return n=1;
end$$;
create or replace function public.cima_atlas_v2_withdraw_relation(p_from uuid,p_to uuid,p_type text)
returns boolean language sql set search_path='' as $$select cima_cms_private.atlas_v2_withdraw_relation(p_from,p_to,p_type)$$;
create or replace function cima_cms_private.atlas_v2_withdraw_photo(p_entity uuid,p_asset uuid,p_role text)
returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 update cima_atlas_v2_private.entity_assets l set editorial_metadata=l.editorial_metadata||jsonb_build_object('publication_state','withdrawn','withdrawn_at',now(),'withdrawn_by',auth.uid()) from cima_atlas_v2_private.assets a
 where l.entity_id=p_entity and l.asset_id=p_asset and l.role=p_role and a.asset_id=l.asset_id and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private' and coalesce(l.editorial_metadata->>'publication_state','candidate')<>'withdrawn';
 get diagnostics n=row_count;return n=1;
end$$;
create or replace function public.cima_atlas_v2_withdraw_photo(p_entity uuid,p_asset uuid,p_role text)
returns boolean language sql set search_path='' as $$select cima_cms_private.atlas_v2_withdraw_photo(p_entity,p_asset,p_role)$$;
revoke all on function cima_cms_private.atlas_v2_withdraw_relation(uuid,uuid,text),public.cima_atlas_v2_withdraw_relation(uuid,uuid,text),cima_cms_private.atlas_v2_withdraw_photo(uuid,uuid,text),public.cima_atlas_v2_withdraw_photo(uuid,uuid,text) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_withdraw_relation(uuid,uuid,text),public.cima_atlas_v2_withdraw_relation(uuid,uuid,text),cima_cms_private.atlas_v2_withdraw_photo(uuid,uuid,text),public.cima_atlas_v2_withdraw_photo(uuid,uuid,text) to authenticated;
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
   'specs',q.specs,'editorial_snapshot',q.editorial_snapshot,'requested_at',q.requested_at)
 into v_result
 from cima_atlas_v2_private.publication_queue_effective_v1 q
 join cima_atlas_v2_private.entity_data d using(entity_id)
 where q.entity_id=p_entity and q.request_id=p_request and q.queue_state='ready_for_shadow' and q.snapshot_valid;
 if v_result is null then raise exception 'stale publication request' using errcode='PT409';end if;
 return v_result;
end$$;
commit;
