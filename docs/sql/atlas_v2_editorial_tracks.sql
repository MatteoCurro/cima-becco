begin;
create table if not exists cima_atlas_v2_private.editorial_track_revisions(
 entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
 revision integer not null check(revision>0),asset_id uuid references cima_atlas_v2_private.assets(asset_id) on delete restrict,
 author text,license text,caption text,created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default clock_timestamp(),restored_from integer,
 primary key(entity_id,revision),
 foreign key(entity_id,restored_from) references cima_atlas_v2_private.editorial_track_revisions(entity_id,revision),
 check((asset_id is null)=(author is null)),check((asset_id is null)=(license is null))
);
alter table cima_atlas_v2_private.editorial_track_revisions enable row level security;
revoke all on cima_atlas_v2_private.editorial_track_revisions from public,anon,authenticated;
create policy atlas_v2_editorial_track_upload on storage.objects for insert to authenticated with check(
 bucket_id='atlas-tracks-private' and name ~ '^editorial-gpx/sha256/[a-f0-9]{64}\.gpx$' and (select public.cima_org_is_admin()));
create or replace function cima_cms_private.atlas_v2_track_history(p_entity uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.revision desc) from (select r.revision,r.author,r.license,r.caption,r.created_at,r.restored_from,a.storage_key,a.sha256,a.metadata->'stored_bytes' as bytes from cima_atlas_v2_private.editorial_track_revisions r left join cima_atlas_v2_private.assets a using(asset_id) where r.entity_id=p_entity order by r.revision desc limit 100) x),'[]'::jsonb);
end$$;
create or replace function public.cima_atlas_v2_track_history(p_entity uuid) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_track_history(p_entity)$$;
create or replace function cima_cms_private.atlas_v2_track_register(p_entity uuid,p_expected integer,p_hash text,p_bytes integer,p_author text,p_license text,p_caption text)
returns integer language plpgsql security definer set search_path='' as $$
declare v_entity public.cima_atlas_entities; v_key text;v_asset uuid;v_head int;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 select * into v_entity from public.cima_atlas_entities where entity_id=p_entity and kind in ('trail','ferrata','trekking','itinerary');
 if not found or p_expected is null or p_expected<0 or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or p_bytes is null or p_bytes not between 100 and 8388608 or length(btrim(coalesce(p_author,''))) not between 1 and 200 or p_license is null or p_license not in ('own-authorized','CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0','ODbL-1.0') or length(coalesce(p_caption,''))>600 then raise exception 'invalid GPX metadata';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_entity.kind||':'||v_entity.atlas_id,5491));
 select coalesce(max(revision),0) into v_head from cima_atlas_v2_private.editorial_track_revisions where entity_id=p_entity;
 if v_head<>p_expected then raise exception 'concurrent track revision' using errcode='PT409';end if;
 v_key:='editorial-gpx/sha256/'||p_hash||'.gpx';
 if not exists(select 1 from storage.objects where bucket_id='atlas-tracks-private' and name=v_key and (metadata->>'size')::bigint=p_bytes) then raise exception 'GPX archive unavailable';end if;
 insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata) values(v_key,'gpx',p_hash,jsonb_build_object('bucket','atlas-tracks-private','stored_bytes',p_bytes,'mime','application/gpx+xml','hash_status','pending_server_verification')) on conflict(storage_key) do nothing;
 select asset_id into v_asset from cima_atlas_v2_private.assets where storage_key=v_key and sha256=p_hash and asset_kind='gpx';
 if v_asset is null then raise exception 'asset mismatch';end if;
 insert into cima_atlas_v2_private.editorial_track_revisions(entity_id,revision,asset_id,author,license,caption,created_by) values(p_entity,v_head+1,v_asset,btrim(p_author),p_license,coalesce(p_caption,''),auth.uid());
 return v_head+1;
end$$;
create or replace function public.cima_atlas_v2_track_register(p_entity uuid,p_expected integer,p_hash text,p_bytes integer,p_author text,p_license text,p_caption text) returns integer language sql set search_path='' as $$select cima_cms_private.atlas_v2_track_register(p_entity,p_expected,p_hash,p_bytes,p_author,p_license,p_caption)$$;
create or replace function cima_cms_private.atlas_v2_track_restore(p_entity uuid,p_expected integer,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare v_entity public.cima_atlas_entities;v_head int;old_row cima_atlas_v2_private.editorial_track_revisions;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 select * into v_entity from public.cima_atlas_entities where entity_id=p_entity and kind in ('trail','ferrata','trekking','itinerary');
 if not found or p_revision is null or p_revision<0 then raise exception 'invalid entity';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_entity.kind||':'||v_entity.atlas_id,5491));
 select coalesce(max(revision),0) into v_head from cima_atlas_v2_private.editorial_track_revisions where entity_id=p_entity;
 if p_expected is distinct from v_head then raise exception 'concurrent track revision' using errcode='PT409';end if;
 if p_revision>0 then select * into old_row from cima_atlas_v2_private.editorial_track_revisions where entity_id=p_entity and revision=p_revision;if not found then raise exception 'unknown track revision';end if;end if;
 insert into cima_atlas_v2_private.editorial_track_revisions(entity_id,revision,asset_id,author,license,caption,created_by,restored_from) values(p_entity,v_head+1,old_row.asset_id,old_row.author,old_row.license,old_row.caption,auth.uid(),case when p_revision>0 then p_revision else null end);
 return v_head+1;
end$$;
create or replace function public.cima_atlas_v2_track_restore(p_entity uuid,p_expected integer,p_revision integer) returns integer language sql set search_path='' as $$select cima_cms_private.atlas_v2_track_restore(p_entity,p_expected,p_revision)$$;
revoke all on function cima_cms_private.atlas_v2_track_history(uuid),public.cima_atlas_v2_track_history(uuid),cima_cms_private.atlas_v2_track_register(uuid,integer,text,integer,text,text,text),public.cima_atlas_v2_track_register(uuid,integer,text,integer,text,text,text),cima_cms_private.atlas_v2_track_restore(uuid,integer,integer),public.cima_atlas_v2_track_restore(uuid,integer,integer) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_v2_track_history(uuid),public.cima_atlas_v2_track_history(uuid),cima_cms_private.atlas_v2_track_register(uuid,integer,text,integer,text,text,text),public.cima_atlas_v2_track_register(uuid,integer,text,integer,text,text,text),cima_cms_private.atlas_v2_track_restore(uuid,integer,integer),public.cima_atlas_v2_track_restore(uuid,integer,integer) to authenticated;
create or replace function cima_cms_private.atlas_v2_create_draft(p_kind text,p_name text,p_parent uuid,p_note text,p_lat numeric,p_lon numeric,p_grade text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid:=gen_random_uuid();v_atlas text;v_path text;v_parent record;v_payload jsonb;v_name text:=btrim(p_name);v_root_path text;v_child_kind text;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('climbing_crag','climbing_sector','climbing_route','person','first_ascent','summit','lake','pass','settlement','municipality','refuge','bivouac','trail','ferrata','trekking') or v_name is null or length(v_name) not between 1 and 280 or p_note is null or length(btrim(p_note)) not between 10 and 1200 then raise exception 'invalid draft metadata';end if;
 if (p_lat is null)<>(p_lon is null) or (p_lat is not null and (p_lat not between 35 and 49 or p_lon not between 5 and 19)) then raise exception 'invalid point';end if;
 if p_kind in ('person','first_ascent') and p_lat is not null then raise exception 'link people and events to geographical entities';end if;
 if p_grade is not null and (p_kind<>'climbing_route' or length(btrim(p_grade)) not between 1 and 30) then raise exception 'invalid grade';end if;
 if p_kind in ('climbing_sector','climbing_route') then
 select e.entity_id,e.kind,e.atlas_id,e.path into v_parent from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=p_parent and e.kind in ('climbing_crag','climbing_sector');
 if not found then raise exception 'select a crag or sector parent';end if;
 v_root_path:=regexp_replace(v_parent.path,'^(/falesie/[^/]+/).*$','\1');
 if v_root_path !~ '^/falesie/[^/]+/$' then raise exception 'invalid climbing parent path';end if;
 elsif p_parent is not null then raise exception 'unexpected parent';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||coalesce(p_parent::text,'root')||':'||lower(v_name),453));
 if exists(select 1 from public.cima_atlas_entities e where e.kind=p_kind and lower(btrim(e.display_name))=lower(v_name) and (p_parent is null or exists(select 1 from cima_atlas_v2_private.entity_relations r where r.from_entity_id=e.entity_id and r.to_entity_id=p_parent and r.relation_type='part_of'))) then raise exception 'matching name already exists; review before creating duplicate';end if;
 v_atlas:='cimabecco:'||v_id::text;
 v_path:=case p_kind when 'climbing_crag' then '/falesie/draft-'||v_id||'/' when 'climbing_sector' then v_root_path||'settori/draft-'||v_id||'/' when 'climbing_route' then v_root_path||'vie/draft-'||v_id||'/' when 'person' then '/alpinisti/draft-'||v_id||'/' when 'first_ascent' then '/ascensioni/draft-'||v_id||'/' when 'summit' then '/cime/draft-'||v_id||'/' when 'lake' then '/laghi/draft-'||v_id||'/' when 'pass' then '/passi/draft-'||v_id||'/' when 'settlement' then '/paesi/draft-'||v_id||'/' when 'refuge' then '/rifugi/draft-'||v_id||'/' when 'bivouac' then '/bivacchi/draft-'||v_id||'/' when 'gym' then '/palestre/draft-'||v_id||'/' when 'cai' then '/sezioni-cai/draft-'||v_id||'/' when 'trail' then '/route/draft-'||v_id||'/' when 'ferrata' then '/ferrate/draft-'||v_id||'/' when 'trekking' then '/trekking/draft-'||v_id||'/' else '/comuni/draft-'||v_id||'/' end;
 v_child_kind:=case p_kind when 'climbing_crag' then 'site' when 'climbing_sector' then 'sector' when 'climbing_route' then 'route' else p_kind end;
 v_payload:=jsonb_build_object('id',v_atlas,'name',v_name,'kind',v_child_kind,'editorialEvidence',btrim(p_note),'source','manual');
 if p_parent is not null then v_payload:=v_payload||jsonb_build_object('parentId',v_parent.atlas_id);end if;
 if p_lat is not null then v_payload:=v_payload||jsonb_build_object('lat',p_lat,'lon',p_lon,'point',jsonb_build_object('lat',p_lat,'lon',p_lon));end if;
 if p_grade is not null then v_payload:=v_payload||jsonb_build_object('gradeReported',btrim(p_grade));end if;
 insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state) values(v_id,p_kind,v_atlas,v_name,v_path,'draft');
 insert into cima_atlas_v2_private.entity_data(entity_id,payload,origin,authored_by,authored_at) values(v_id,v_payload,'manual',auth.uid(),now());
 insert into cima_cms_private.targets(kind,atlas_id) values(p_kind,v_atlas);
 if p_parent is not null then insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(v_id,p_parent,'part_of',jsonb_build_object('method','manual_admin_candidate','actor_id',auth.uid(),'created_at',now(),'note',btrim(p_note),'publication_state','candidate'));end if;
 return jsonb_build_object('entity_id',v_id,'kind',p_kind,'atlas_id',v_atlas,'display_name',v_name,'path',v_path,'publication_state','draft');
end;$$;

create or replace function cima_atlas_v2_private.editorial_snapshot(p_entity uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
 'track',(select jsonb_build_object('revision',r.revision,'asset_id',a.asset_id,'sha256',a.sha256,'key',a.storage_key,'bytes',a.metadata->'stored_bytes','author',r.author,'license',r.license,'caption',r.caption) from cima_atlas_v2_private.editorial_track_revisions r left join cima_atlas_v2_private.assets a using(asset_id) where r.entity_id=p_entity order by r.revision desc limit 1),
 'relations',coalesce((select jsonb_agg(jsonb_build_object('from',r.from_entity_id,'to',r.to_entity_id,'type',r.relation_type,'active',coalesce(r.evidence->>'publication_state','candidate')<>'withdrawn') order by r.from_entity_id,r.to_entity_id,r.relation_type)
 from cima_atlas_v2_private.entity_relations r where (r.from_entity_id=p_entity or r.to_entity_id=p_entity) and r.evidence->>'method'='manual_admin_candidate'),'[]'::jsonb),
 'photos',coalesce((select jsonb_agg(jsonb_build_object('asset_id',a.asset_id,'sha256',a.sha256,'key',a.storage_key,'mime',a.metadata->>'mime','bytes',a.metadata->'stored_bytes','role',l.role,'author',l.editorial_metadata->>'author','license',l.editorial_metadata->>'license','caption',l.editorial_metadata->>'caption','position',l.position,
 'topos',coalesce((select jsonb_agg(jsonb_build_object('route_entity_id',t.route_entity_id,'revision',t.revision,'document',t.document) order by t.route_entity_id) from (select distinct on (route_entity_id) route_entity_id,revision,document from cima_atlas_v2_private.photo_topo_revisions where asset_id=a.asset_id order by route_entity_id,revision desc) t),'[]'::jsonb)) order by l.position,a.asset_id,l.role)
 from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id)
 where l.entity_id=p_entity and a.asset_kind='photo' and a.metadata->>'bucket'='atlas-media-private' and coalesce(l.editorial_metadata->>'publication_state','candidate')<>'withdrawn'),'[]'::jsonb))
$$;
commit;
