-- Applied to live Supabase project xdzqxliaodmpwnbyjntd (20261130191217).
-- M3 additive owner-only draft versions: v1 data, G1 atlas and existing RLS unchanged.
alter table public.climbing_topo_drafts
  add column if not exists topo_revision integer not null default 0
  check (topo_revision between 0 and 1000000);

create table if not exists public.climbing_topo_draft_revisions (
  user_id uuid not null references auth.users(id) on delete cascade,
  route_id text not null,
  commons_file text not null,
  revision integer not null check (revision between 1 and 1000000),
  path text not null check (char_length(path) between 7 and 16000 and position('|' in path)>0),
  document jsonb not null
    check (jsonb_typeof(document)='object' and
      document->>'schema'='cimabecco.climbing-photo-topo-draft.v2'),
  created_at timestamptz not null default now(),
  primary key(user_id, route_id, commons_file, revision),
  foreign key(user_id,route_id,commons_file)
    references public.climbing_topo_drafts(user_id,route_id,commons_file)
    on delete cascade
);
create index if not exists climbing_topo_draft_revisions_recent
  on public.climbing_topo_draft_revisions(user_id,commons_file,created_at desc);
alter table public.climbing_topo_draft_revisions enable row level security;
revoke all on public.climbing_topo_draft_revisions from public,anon,authenticated;
grant select,insert on public.climbing_topo_draft_revisions to authenticated;
create policy topo_v2_revisions_owner_select on public.climbing_topo_draft_revisions
  for select to authenticated using ((select auth.uid())=user_id);
create policy topo_v2_revisions_owner_insert on public.climbing_topo_draft_revisions
  for insert to authenticated with check ((select auth.uid())=user_id);
comment on table public.climbing_topo_draft_revisions is
 'Immutable owner-only snapshots of M3 photo-space topo suggestions; never published automatically.';

-- SECURITY INVOKER preserves the existing ownership/moderation RLS.
-- A stale revision cannot overwrite a concurrently edited draft.
create or replace function public.save_climbing_topo_v2(
  p_route_id text, p_commons_file text, p_path text,
  p_document jsonb, p_expected_revision integer
) returns integer
language plpgsql security invoker set search_path=''
as $$
declare
  v_user uuid := (select auth.uid());
  v_previous integer;
  v_status text;
  v_next integer;
begin
  if v_user is null or p_expected_revision is null or
     p_expected_revision<0 or p_expected_revision>=1000000 then
    raise exception 'Sign-in or expected revision invalid';
  end if;
  if p_route_id !~ '^cragguide:\S{3,190}$' or
     char_length(p_commons_file)<6 or char_length(p_commons_file)>240 or
     position('/' in p_commons_file)>0 or position(chr(92) in p_commons_file)>0 or
     p_path is null or char_length(p_path)<7 or char_length(p_path)>16000 or
     position('|' in p_path)=0 or
     p_document is null or
     p_document->>'schema'!='cimabecco.climbing-photo-topo-draft.v2' or
     p_document->>'routeId'!=p_route_id or
     p_document->>'commonsFile'!=p_commons_file or
     jsonb_typeof(p_document->'points')!='array' or
     jsonb_array_length(p_document->'points')<2 or
     jsonb_array_length(p_document->'points')>160 or
     octet_length(p_document::text)>32768 then
    raise exception 'Invalid topo document';
  end if;
  select topo_revision,review_status into v_previous,v_status
    from public.climbing_topo_drafts
    where user_id=v_user and route_id=p_route_id and commons_file=p_commons_file
    for update;
  if found then
    if v_status!='pending_review' or v_previous!=p_expected_revision then
      raise exception 'Topo revision conflict or already reviewed';
    end if;
    v_next:=v_previous+1;
    update public.climbing_topo_drafts set
      path=p_path,updated_at=now(),topo_revision=v_next
      where user_id=v_user and route_id=p_route_id and commons_file=p_commons_file;
  else
    if p_expected_revision!=0 then raise exception 'Topo revision conflict'; end if;
    v_next:=1;
    insert into public.climbing_topo_drafts(
      user_id,route_id,commons_file,path,review_status,topo_revision)
      values(v_user,p_route_id,p_commons_file,p_path,'pending_review',v_next);
  end if;
  insert into public.climbing_topo_draft_revisions(
    user_id,route_id,commons_file,revision,path,document)
    values(v_user,p_route_id,p_commons_file,v_next,p_path,p_document);
  return v_next;
end
$$;
revoke all on function public.save_climbing_topo_v2(text,text,text,jsonb,integer)
  from public,anon,authenticated;
grant execute on function public.save_climbing_topo_v2(text,text,text,jsonb,integer)
  to authenticated;
comment on function public.save_climbing_topo_v2(text,text,text,jsonb,integer) is
 'Owner RLS transaction: compare-and-swap private G1 topo draft plus immutable M3 revision; does not publish to the atlas.';
