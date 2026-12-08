-- CANDIDATE. After canonical_favorites_candidate and existing community profiles.
begin;
create schema cima_community_public_read;
revoke all on schema cima_community_public_read from public,anon,authenticated;
grant usage on schema cima_community_public_read to anon,authenticated;
create function cima_community_public_read.canonical_favorites(p_user_id uuid)
returns table(entity_id uuid,kind text,display_name text,path text)
language sql stable security definer set search_path='' as $$
 select e.entity_id,e.kind,e.display_name,e.path from public.saved_items s
 join public.cima_atlas_entities e on e.entity_id=s.canonical_id
 join public.cima_public_profiles p on p.user_id=s.user_id and p.is_public
 where s.user_id=p_user_id and s.kind='entity' and s.is_shared
 order by s.saved_at desc,s.slug limit 200;
$$;
revoke all on function cima_community_public_read.canonical_favorites(uuid) from public,anon,authenticated;
grant execute on function cima_community_public_read.canonical_favorites(uuid) to anon,authenticated;
create function public.cima_public_canonical_favorites(p_user_id uuid)
returns table(entity_id uuid,kind text,display_name text,path text)
language sql stable security invoker set search_path='' as $$select * from cima_community_public_read.canonical_favorites(p_user_id);$$;
revoke all on function public.cima_public_canonical_favorites(uuid) from public,anon,authenticated;
grant execute on function public.cima_public_canonical_favorites(uuid) to anon,authenticated;
commit;
