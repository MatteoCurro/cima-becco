-- Private candidate photo storage; originals never enter entity_data.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('atlas-media-private','atlas-media-private',false,8388608,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy atlas_v2_media_read_admin on storage.objects for select to authenticated
using(bucket_id='atlas-media-private' and (select public.cima_org_is_admin()));
create policy atlas_v2_media_insert_admin on storage.objects for insert to authenticated
with check(bucket_id='atlas-media-private' and (select public.cima_org_is_admin()) and name ~ '^photos/sha256/[a-f0-9]{64}\.(jpg|png|webp)$');
alter table cima_atlas_v2_private.entity_assets add column if not exists editorial_metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(editorial_metadata)='object');
create table if not exists cima_atlas_v2_private.photo_topo_revisions(
 asset_id uuid not null references cima_atlas_v2_private.assets(asset_id) on delete restrict,
 route_entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
 revision integer not null check(revision>0),document jsonb not null check(jsonb_typeof(document)='object'),
 author_id uuid not null,created_at timestamptz not null default now(),
 primary key(asset_id,route_entity_id,revision));
alter table cima_atlas_v2_private.photo_topo_revisions enable row level security;
revoke all on cima_atlas_v2_private.photo_topo_revisions from public,anon,authenticated;
create or replace function cima_cms_private.atlas_v2_photo_register(p_entity uuid,p_hash text,p_mime text,p_size integer,p_name text,p_author text,p_license text,p_caption text,p_role text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_key text;v_id uuid;v_ext text;
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if not exists(select 1 from cima_atlas_v2_private.entity_data where entity_id=p_entity) then raise exception 'unknown entity';end if;
 v_ext:=case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or v_ext is null or p_size is null or p_size not between 1 and 8388608 or p_role is null or p_role not in ('gallery','cover','topo') or p_name is null or length(p_name) not between 1 and 255 or p_author is null or length(btrim(p_author)) not between 1 and 200 or p_license is null or p_license not in ('own-authorized','CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0') or p_caption is null or length(p_caption)>600 then raise exception 'invalid photo metadata';end if;
 v_key:='photos/sha256/'||p_hash||'.'||v_ext;
 if not exists(select 1 from storage.objects where bucket_id='atlas-media-private' and name=v_key and metadata->>'mimetype'=p_mime and (metadata->>'size')::bigint=p_size) then raise exception 'photo object not found or metadata mismatch';end if;
 insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata)
 values(v_key,'photo',p_hash,jsonb_build_object('bucket','atlas-media-private','stored_bytes',p_size,'mime',p_mime,'hash_status','client_verified_pending_server_review'))
 on conflict(storage_key) do nothing;
 select asset_id into v_id from cima_atlas_v2_private.assets where storage_key=v_key and sha256=p_hash and asset_kind='photo';
 if v_id is null then raise exception 'asset identity mismatch';end if;
 insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position,editorial_metadata)
 values(p_entity,v_id,p_role,coalesce((select max(position)+1 from cima_atlas_v2_private.entity_assets where entity_id=p_entity and role=p_role),0),
 jsonb_build_object('original_name',p_name,'author',btrim(p_author),'license',p_license,'caption',p_caption,'uploaded_by',auth.uid(),'created_at',now(),'publication_state','candidate'))
 on conflict do nothing;
 return v_id;
end;$$;
create or replace function cima_cms_private.atlas_v2_photo_list(p_entity uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('asset_id',a.asset_id,'storage_key',a.storage_key,'sha256',a.sha256,'role',l.role,'metadata',l.editorial_metadata) order by l.position,a.asset_id)
 from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id) where l.entity_id=p_entity and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private'),'[]'::jsonb);
end;$$;
create or replace function cima_cms_private.atlas_v2_topo_allowed(p_asset uuid,p_route uuid)
returns boolean language sql stable set search_path='' as $$
with recursive ancestors(id) as (select p_route union select r.to_entity_id from ancestors a join cima_atlas_v2_private.entity_relations r on r.from_entity_id=a.id where r.relation_type='part_of')
select exists(select 1 from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id) where l.asset_id=p_asset and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private' and l.role='topo' and l.entity_id in(select id from ancestors))
and exists(select 1 from public.cima_atlas_entities e where e.entity_id=p_route and e.kind='climbing_route')$$;
create or replace function cima_cms_private.atlas_v2_topo_list(p_asset uuid,p_route text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.revision desc) from (
 select r.revision,r.document,r.created_at from cima_atlas_v2_private.photo_topo_revisions r join public.cima_atlas_entities e on e.entity_id=r.route_entity_id
 where r.asset_id=p_asset and (p_route is null or e.atlas_id=p_route)
 and cima_cms_private.atlas_v2_topo_allowed(p_asset,r.route_entity_id)
 and (p_route is not null or r.revision=(select max(x.revision) from cima_atlas_v2_private.photo_topo_revisions x where x.asset_id=r.asset_id and x.route_entity_id=r.route_entity_id))
 )q),'[]'::jsonb);
end;$$;
create or replace function cima_cms_private.atlas_v2_topo_save(p_asset uuid,p_doc jsonb,p_expected integer)
returns integer language plpgsql security definer set search_path='' as $$
declare v_route uuid;v_hash text;v_rev integer;v_point jsonb;v_crop jsonb;
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_doc is null or p_expected is null or p_expected<0 or octet_length(p_doc::text)>32768 or p_doc->>'schema' is distinct from 'cimabecco.climbing-photo-topo-draft.v2' or p_doc->>'commonsFile' is distinct from 'atlas-'||p_asset::text or jsonb_typeof(p_doc->'points') is distinct from 'array' or jsonb_array_length(p_doc->'points') not between 2 and 160 then raise exception 'invalid topo document';end if;
 select entity_id into v_route from public.cima_atlas_entities where kind='climbing_route' and atlas_id=p_doc->>'routeId';
 select sha256 into v_hash from cima_atlas_v2_private.assets where asset_id=p_asset and asset_kind='photo';
 if v_route is null or v_hash is null or p_doc->>'assetVersion' is distinct from v_hash or not cima_cms_private.atlas_v2_topo_allowed(p_asset,v_route) then raise exception 'invalid topo association';end if;
 v_crop:=p_doc->'crop';
 if jsonb_typeof(v_crop) is distinct from 'object' or jsonb_typeof(v_crop->'x') is distinct from 'number' or jsonb_typeof(v_crop->'y') is distinct from 'number' or jsonb_typeof(v_crop->'width') is distinct from 'number' or jsonb_typeof(v_crop->'height') is distinct from 'number' or (v_crop->>'x')::numeric<0 or (v_crop->>'y')::numeric<0 or (v_crop->>'width')::numeric<=0 or (v_crop->>'height')::numeric<=0 or (v_crop->>'x')::numeric+(v_crop->>'width')::numeric>1.0000001 or (v_crop->>'y')::numeric+(v_crop->>'height')::numeric>1.0000001 then raise exception 'invalid crop';end if;
 if jsonb_typeof(p_doc->'displayOrder') is distinct from 'number' or (p_doc->>'displayOrder')::numeric not between 0 and 999 or trunc((p_doc->>'displayOrder')::numeric)<>(p_doc->>'displayOrder')::numeric then raise exception 'invalid display order';end if;
 for v_point in select value from jsonb_array_elements(p_doc->'points') loop
 if jsonb_typeof(v_point->'x') is distinct from 'number' or jsonb_typeof(v_point->'y') is distinct from 'number' or (v_point->>'x')::numeric not between 0 and 1 or (v_point->>'y')::numeric not between 0 and 1 or jsonb_typeof(v_point->'dottedNext') is distinct from 'boolean' or not(v_point ? 'marker') or (v_point->>'marker' is not null and v_point->>'marker' not in ('A','B','P','S','U')) or (v_point ? 'curveNext' and jsonb_typeof(v_point->'curveNext')<>'boolean') or (v_point ? 'anchorId' and (coalesce(v_point->>'anchorId','') !~ '^[a-zA-Z0-9:_-]{1,120}$' or v_point->>'marker' is distinct from 'A')) or (v_point ? 'segmentId' and coalesce(v_point->>'segmentId','') !~ '^[a-zA-Z0-9:_-]{1,120}$') then raise exception 'invalid point';end if;
 end loop;
 if (select count(distinct (value->'x',value->'y')) from jsonb_array_elements(p_doc->'points'))<2 then raise exception 'distinct points required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_asset::text||v_route::text,0));
 select coalesce(max(revision),0) into v_rev from cima_atlas_v2_private.photo_topo_revisions where asset_id=p_asset and route_entity_id=v_route;
 if v_rev<>p_expected then raise exception 'revision conflict' using errcode='PT409';end if;
 insert into cima_atlas_v2_private.photo_topo_revisions(asset_id,route_entity_id,revision,document,author_id) values(p_asset,v_route,v_rev+1,p_doc,auth.uid());
 return v_rev+1;
end;$$;
create or replace function public.cima_atlas_v2_photo_register(p_entity uuid,p_hash text,p_mime text,p_size integer,p_name text,p_author text,p_license text,p_caption text,p_role text) returns uuid language sql set search_path='' as $$select cima_cms_private.atlas_v2_photo_register(p_entity,p_hash,p_mime,p_size,p_name,p_author,p_license,p_caption,p_role)$$;
create or replace function public.cima_atlas_v2_photo_list(p_entity uuid) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_photo_list(p_entity)$$;
create or replace function public.cima_atlas_v2_topo_list(p_asset uuid,p_route text) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_topo_list(p_asset,p_route)$$;
create or replace function public.cima_atlas_v2_topo_save(p_asset uuid,p_doc jsonb,p_expected integer) returns integer language sql set search_path='' as $$select cima_cms_private.atlas_v2_topo_save(p_asset,p_doc,p_expected)$$;
revoke all on function cima_cms_private.atlas_v2_topo_allowed(uuid,uuid) from public,anon,authenticated;
revoke all on function cima_cms_private.atlas_v2_photo_register(uuid,text,text,integer,text,text,text,text,text),cima_cms_private.atlas_v2_photo_list(uuid),cima_cms_private.atlas_v2_topo_list(uuid,text),cima_cms_private.atlas_v2_topo_save(uuid,jsonb,integer),public.cima_atlas_v2_photo_register(uuid,text,text,integer,text,text,text,text,text),public.cima_atlas_v2_photo_list(uuid),public.cima_atlas_v2_topo_list(uuid,text),public.cima_atlas_v2_topo_save(uuid,jsonb,integer) from public,anon;
grant execute on function cima_cms_private.atlas_v2_photo_register(uuid,text,text,integer,text,text,text,text,text),cima_cms_private.atlas_v2_photo_list(uuid),cima_cms_private.atlas_v2_topo_list(uuid,text),cima_cms_private.atlas_v2_topo_save(uuid,jsonb,integer),public.cima_atlas_v2_photo_register(uuid,text,text,integer,text,text,text,text,text),public.cima_atlas_v2_photo_list(uuid),public.cima_atlas_v2_topo_list(uuid,text),public.cima_atlas_v2_topo_save(uuid,jsonb,integer) to authenticated;
