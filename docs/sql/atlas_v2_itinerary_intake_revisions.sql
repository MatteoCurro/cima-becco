create table if not exists cima_atlas_v2_private.itinerary_intake_revisions(
 source_id uuid not null references cima_atlas_v2_private.itinerary_intake(source_id) on delete restrict,
 revision_no integer not null check(revision_no>0),content jsonb not null check(jsonb_typeof(content)='object' and octet_length(content::text)<=65536),
 author_id uuid not null references auth.users(id) on delete restrict,created_at timestamptz not null default now(),primary key(source_id,revision_no));
alter table cima_atlas_v2_private.itinerary_intake_revisions enable row level security;
revoke all on cima_atlas_v2_private.itinerary_intake_revisions from public,anon,authenticated;
create or replace function cima_cms_private.itinerary_intake_detail(p_source uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('source_id',i.source_id,'external_id',s.external_id,'display_name',i.display_name,'activities',i.activities,'facts',i.facts,'match_evidence',i.match_evidence,'rights',s.rights,'rights_status',s.rights_status,'source_url',s.source_url,'source_sha256',s.content_sha256,'storage_key',a.storage_key,'stored_sha256',a.metadata->>'stored_sha256','review_state',i.review_state,'head',coalesce(h.revision_no,0),'patch',coalesce(h.content,'{}'::jsonb),'history',coalesce((select jsonb_agg(jsonb_build_object('revision_no',r.revision_no,'created_at',r.created_at) order by r.revision_no desc) from (select revision_no,created_at from cima_atlas_v2_private.itinerary_intake_revisions where source_id=i.source_id order by revision_no desc limit 50) r),'[]'::jsonb))
 from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.source_documents s using(source_id) join cima_atlas_v2_private.assets a on a.asset_id=i.track_asset_id
 join storage.objects o on o.bucket_id='atlas-tracks-private' and o.name=a.storage_key join storage.buckets b on b.id=o.bucket_id and not b.public
 left join lateral (select revision_no,content from cima_atlas_v2_private.itinerary_intake_revisions r where r.source_id=i.source_id order by revision_no desc limit 1) h on true where i.source_id=p_source and a.metadata->>'verified'='true' and a.sha256=s.content_sha256);
end;$$;
create or replace function cima_cms_private.itinerary_intake_save(p_source uuid,p_expected integer,p_patch jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare head integer; item record; max_len integer;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_patch is null or jsonb_typeof(p_patch)<>'object' or octet_length(p_patch::text)>65536 then raise exception 'invalid revision';end if;
 for item in select key,value from jsonb_each(p_patch) loop
  max_len:=case when item.key='title' then 280 when item.key='editorial_note' then 2000 else 16000 end;
  if item.key not in ('title','description','approach','descent','editorial_note') or jsonb_typeof(item.value)<>'string' or length(item.value#>>'{}')>max_len or (item.key='title' and length(btrim(item.value#>>'{}'))=0) then raise exception 'invalid field';end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(p_source::text,0));
 if cima_cms_private.itinerary_intake_detail(p_source) is null then raise exception 'verified private itinerary required';end if;
 select coalesce(max(revision_no),0) into head from cima_atlas_v2_private.itinerary_intake_revisions where source_id=p_source;
 if head<>p_expected then raise exception 'revision conflict' using errcode='40001';end if;
 insert into cima_atlas_v2_private.itinerary_intake_revisions(source_id,revision_no,content,author_id) values(p_source,head+1,p_patch,auth.uid());
 return head+1;
end;$$;
create or replace function public.cima_atlas_v2_itinerary_intake_detail(p_source uuid) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.itinerary_intake_detail(p_source)$$;
create or replace function public.cima_atlas_v2_itinerary_intake_save(p_source uuid,p_expected integer,p_patch jsonb) returns integer language sql set search_path='' as $$select cima_cms_private.itinerary_intake_save(p_source,p_expected,p_patch)$$;
revoke all on function cima_cms_private.itinerary_intake_detail(uuid),cima_cms_private.itinerary_intake_save(uuid,integer,jsonb),public.cima_atlas_v2_itinerary_intake_detail(uuid),public.cima_atlas_v2_itinerary_intake_save(uuid,integer,jsonb) from public,anon;
grant execute on function cima_cms_private.itinerary_intake_detail(uuid),cima_cms_private.itinerary_intake_save(uuid,integer,jsonb),public.cima_atlas_v2_itinerary_intake_detail(uuid),public.cima_atlas_v2_itinerary_intake_save(uuid,integer,jsonb) to authenticated;
