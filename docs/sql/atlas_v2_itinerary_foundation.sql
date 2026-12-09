-- Explicit, source-version-bound human decisions, private and separate from heuristic classes.
create table if not exists cima_atlas_v2_private.trail_review_decisions(
 entity_id uuid primary key references public.cima_atlas_entities(entity_id) on delete restrict,
 publication_status text not null check(publication_status in ('network_only','itinerary_candidate','needs_review','rejected')),
 source_content_md5 text not null,
 evidence jsonb not null check(jsonb_typeof(evidence)='object'),
 reviewed_at timestamptz not null default now(), reviewed_by uuid references auth.users(id) on delete set null
);
alter table cima_atlas_v2_private.trail_review_decisions enable row level security;
revoke all on cima_atlas_v2_private.trail_review_decisions from public,anon,authenticated;
-- P0: a read-only, reproducible trail review queue; no public records or original payloads changed.
create or replace view cima_atlas_v2_private.trail_review_v1 with (security_invoker=true) as
with t as (
 select e.entity_id,e.kind,e.atlas_id,e.display_name,e.path,d.content_md5,d.payload p,
 (e.display_name ~* '(^|[^[:alpha:]])(anello|giro|periplo|circuito|rundweg|rundwanderung|circular|loop|boucle|tour)([^[:alpha:]]|$)') named_loop,
 (e.display_name ~* '(^|[^[:alpha:]])(alta via|alte vie|cammino|trekking|traversata|via degli dei|grande traversata)([^[:alpha:]]|$)') named_long
 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind='trail'
)
select t.entity_id,t.kind,t.atlas_id,t.display_name,t.path,t.content_md5,
case when named_loop and p->>'loop'='true' then 'named_closed'
 when named_long then 'named_long'
 when named_loop then 'named_not_closed'
 when p->>'loop'='true' then 'other_closed'
 when p->>'description' like '%→%' then 'documented_endpoints'
 when jsonb_typeof(p->'stops')='array' and jsonb_array_length(p->'stops')>0 then 'near_poi'
 else 'network_review' end as review_class,
case when d.source_content_md5 is distinct from t.content_md5 and d.entity_id is not null then 'stale_review' else coalesce(d.publication_status,'unreviewed') end as editorial_status,
p->>'trailRef' as trail_ref,p->>'network' as network,p->>'officialDescriptionUrl' as source_url,
p->>'sourceUrl' as origin_url, p->>'caiDifficulty' as reported_difficulty,
(p->>'distanceM')::numeric as distance_m,
case when p->>'elevationAvailable'='false' then 'missing'
 when p->>'gainM'='0' then 'zero_needs_review'
 when p->>'elevationAvailable'='true' and (p->>'gainM')::numeric>0 then 'reported'
 else 'unknown' end as elevation_status,
case when p->>'elevationAvailable'='true' and (p->>'gainM')::numeric>0 then (p->>'gainM')::numeric end as gain_m,
p->>'loop'='true' as source_loop,
coalesce(nullif(p->>'region',''),nullif(p->>'country','')) as territory,
p->>'description' like '%→%' as endpoint_hint,
coalesce(jsonb_array_length(case when jsonb_typeof(p->'stops')='array' then p->'stops' else '[]'::jsonb end),0) as poi_count
from t left join cima_atlas_v2_private.trail_review_decisions d using(entity_id);
revoke all on cima_atlas_v2_private.trail_review_v1 from public,anon,authenticated;
create or replace function cima_cms_private.atlas_v2_trail_review(p_class text,p_term text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_class is null or p_class not in ('all','priority','named_closed','named_long','named_not_closed','other_closed','documented_endpoints','near_poi','network_review') or p_offset is null or p_offset<0 or p_offset>1000000 or length(coalesce(p_term,''))>100 then raise exception 'invalid trail review filter';end if;
 return (with matching as (
 select * from cima_atlas_v2_private.trail_review_v1 v where coalesce(btrim(p_term),'')='' or strpos(lower(concat_ws(' ',v.display_name,v.atlas_id,v.trail_ref,v.territory)),lower(btrim(p_term)))>0
 ), counts as (select review_class,count(*) n from matching group by 1), selected as (
 select * from matching where p_class='all' or (p_class='priority' and review_class<>'network_review') or review_class=p_class
 ), paged as (select * from selected order by case review_class when 'named_closed' then 1 when 'named_long' then 2 when 'named_not_closed' then 3 when 'other_closed' then 4 when 'documented_endpoints' then 5 when 'near_poi' then 6 else 7 end,(elevation_status='reported') desc,(source_url is not null) desc,display_name,entity_id limit 30 offset p_offset)
 select jsonb_build_object('total',(select count(*) from selected),'counts',coalesce((select jsonb_object_agg(review_class,n) from counts),'{}'::jsonb),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)));
end;$$;
create or replace function public.cima_atlas_v2_trail_review(p_class text,p_term text,p_offset integer) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_trail_review(p_class,p_term,p_offset)$$;
revoke all on function cima_cms_private.atlas_v2_trail_review(text,text,integer),public.cima_atlas_v2_trail_review(text,text,integer) from public,anon;
grant execute on function cima_cms_private.atlas_v2_trail_review(text,text,integer),public.cima_atlas_v2_trail_review(text,text,integer) to authenticated;
-- Multi-source provenance, independent of the raw archive. No payloads, GPX, images or credentials.
create table if not exists cima_atlas_v2_private.source_documents(
 source_id uuid primary key default gen_random_uuid(),
 provider text not null check(provider ~ '^[a-z][a-z0-9_-]{1,39}$'),
 document_kind text not null check(document_kind ~ '^[a-z][a-z0-9_-]{1,59}$'),
 external_id text not null check(length(btrim(external_id)) between 1 and 200),
 source_version text,
 content_sha256 text not null check(content_sha256 ~ '^[a-f0-9]{64}$'),
 source_url text not null check(source_url ~ '^https://[^[:space:]@]+$'),
 archive_locator text not null check(length(btrim(archive_locator)) between 1 and 1000),
 retrieved_at timestamptz not null,
 territorial_scope text not null,
 rights_status text not null default 'unknown' check(rights_status in ('unknown','review','permitted','restricted')),
 rights jsonb not null default '{}'::jsonb check(jsonb_typeof(rights)='object'),
 reconciliation_status text not null default 'held' check(reconciliation_status in ('held','unmatched','review','matched','rejected')),
 unique(provider,document_kind,external_id,content_sha256)
);
create table if not exists cima_atlas_v2_private.entity_source_links(
 entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
 source_id uuid not null references cima_atlas_v2_private.source_documents(source_id) on delete restrict,
 relation text not null check(relation in ('identity','describes','evidence')),
 evidence jsonb not null check(jsonb_typeof(evidence)='object'),
 primary key(entity_id,source_id,relation)
);
create index if not exists atlas_v2_source_links_by_source on cima_atlas_v2_private.entity_source_links(source_id);
create unique index if not exists atlas_v2_source_single_identity on cima_atlas_v2_private.entity_source_links(source_id) where relation='identity';
alter table cima_atlas_v2_private.source_documents enable row level security;
alter table cima_atlas_v2_private.entity_source_links enable row level security;
revoke all on cima_atlas_v2_private.source_documents,cima_atlas_v2_private.entity_source_links from public,anon,authenticated;
