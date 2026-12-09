-- P1 private intake: accepted source document + actual verified archived track are mandatory.
-- This is staging, not a second canonical catalog; promotion requires the future canonical writer.
create table if not exists cima_atlas_v2_private.itinerary_intake(
 source_id uuid primary key references cima_atlas_v2_private.source_documents(source_id) on delete restrict,
 track_asset_id uuid not null references cima_atlas_v2_private.assets(asset_id) on delete restrict,
 display_name text not null check(length(btrim(display_name)) between 1 and 280),
 activities text[] not null check(cardinality(activities) between 1 and 12 and array_position(activities,null) is null),
 facts jsonb not null check(jsonb_typeof(facts)='object' and octet_length(facts::text)<=32768),
 match_evidence jsonb not null default '{}'::jsonb check(jsonb_typeof(match_evidence)='object' and octet_length(match_evidence::text)<=32768),
 review_state text not null default 'held' check(review_state in ('held','needs_review','rejected')),
 created_at timestamptz not null default now()
);
alter table cima_atlas_v2_private.itinerary_intake enable row level security;
revoke all on cima_atlas_v2_private.itinerary_intake from public,anon,authenticated;
create or replace function cima_atlas_v2_private.check_itinerary_intake_track() returns trigger language plpgsql set search_path='' as $$
begin
 if new.activities && array['mountain_biking','cycling','bike']::text[] then raise exception 'cycling outside portal scope';end if;
 if not exists(
   select 1 from cima_atlas_v2_private.assets a
   join cima_atlas_v2_private.source_documents s on s.source_id=new.source_id
   join storage.objects o on o.bucket_id='atlas-tracks-private' and o.name=a.storage_key
   join storage.buckets b on b.id=o.bucket_id and not b.public
   where a.asset_id=new.track_asset_id and a.asset_kind='geometry'
   and a.sha256=s.content_sha256
   and a.metadata->>'verified'='true'
   and a.metadata->>'bucket'='atlas-tracks-private'
   and a.metadata->>'source_pointer'='/geometry/geom_detail'
   and a.metadata->>'geometry_gate'='line_candidate'
   and jsonb_typeof(a.metadata->'point_count')='number'
   and (a.metadata->>'point_count')::integer>=2
   and s.provider='camptocamp' and s.document_kind='route'
   and s.territorial_scope in ('italy_geometry','italy_reference_point')
 ) then raise exception 'verified private source track required' using errcode='23514';end if;
 return new;
end;$$;
revoke all on function cima_atlas_v2_private.check_itinerary_intake_track() from public,anon,authenticated;
drop trigger if exists require_source_track on cima_atlas_v2_private.itinerary_intake;
create trigger require_source_track before insert or update on cima_atlas_v2_private.itinerary_intake for each row execute function cima_atlas_v2_private.check_itinerary_intake_track();
create or replace function cima_cms_private.itinerary_intake_page(p_term text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_offset is null or p_offset<0 or p_offset>1000000 or length(coalesce(p_term,''))>100 then raise exception 'invalid filter';end if;
 return (with matching as (
 select i.source_id,s.external_id,i.display_name,i.activities,i.facts,i.review_state,s.source_url,s.rights_status,a.metadata->'point_count' as point_count
 from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.source_documents s using(source_id)
 join cima_atlas_v2_private.assets a on a.asset_id=i.track_asset_id
 where coalesce(btrim(p_term),'')='' or strpos(lower(concat_ws(' ',i.display_name,s.external_id)),lower(btrim(p_term)))>0
 ), page as (select * from matching order by display_name,source_id limit 30 offset p_offset)
 select jsonb_build_object('total',(select count(*) from matching),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)));
end;$$;
create or replace function public.cima_atlas_v2_itinerary_intake_page(p_term text default '',p_offset integer default 0)
returns jsonb language sql stable set search_path='' as $$select cima_cms_private.itinerary_intake_page(p_term,p_offset)$$;
revoke all on function cima_cms_private.itinerary_intake_page(text,integer),public.cima_atlas_v2_itinerary_intake_page(text,integer) from public,anon;
grant execute on function cima_cms_private.itinerary_intake_page(text,integer),public.cima_atlas_v2_itinerary_intake_page(text,integer) to authenticated;
