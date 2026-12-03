\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
 values('00000000-0000-4000-8000-0000000000a1','seo-author@example.test',now(),false);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select id as a,public_id as public_a from public.cima_gpx_submit(
  '{"title":"Visible A","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1","share_publicly":true}',
  '[[[11.1,46.1],[11.101,46.101],[11.102,46.102]]]' ) where status='approved' and public_id is not null \gset
select id as b,public_id as public_b from public.cima_gpx_submit(
  '{"title":"Visible B","category":"trail","license":"CC-BY-4.0","consent_version":"gpx-v1","share_publicly":true}',
  '[[[11.2,46.2],[11.201,46.201],[11.202,46.202]]]' ) where status='approved' and public_id is not null \gset
select id as c from public.cima_gpx_submit(
  '{"title":"Never public","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1"}',
  '[[[11.3,46.3],[11.301,46.301],[11.302,46.302]]]' ) where status='approved' and public_id is null \gset
select id as d from public.cima_gpx_submit(
  '{"title":"Anomalous pending","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1","share_publicly":true}',
  '[[[11.4,46.4],[11.401,46.401]],[[11.801,46.801],[11.802,46.802]]]' )
  where status='pending' and public_id is null \gset
select set_config('cima.smoke.public_a',:'public_a',true);
select set_config('cima.smoke.public_b',:'public_b',true);
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ declare v_first record; v_second record;
begin
  select * into strict v_first from public.cima_community_sitemap(null,null,1);
  select * into strict v_second from public.cima_community_sitemap(v_first.shared_at,v_first.id,1);
  if v_first.id=v_second.id or (v_first.shared_at,v_first.id)>=(v_second.shared_at,v_second.id) or
    exists(select from public.cima_community_sitemap(v_second.shared_at,v_second.id,1)) then
    raise exception 'keyset lost or repeated data';
  end if;
  if v_first.canonical_path<>'/community/tracce/'||v_first.id::text||'/' or
     (select count(*) from public.cima_community_sitemap())<>2 then
    raise exception 'unexpected public feed path or visibility';
  end if;
  if not exists(select from public.cima_gpx_get_public_track(current_setting('cima.smoke.public_a')::uuid)
    where canonical_path='/community/tracce/'||id::text||'/' and is_indexable and
      label='Traccia community, non itinerario ufficiale') then
    raise exception 'safe track detail missing';
  end if;
  begin
    perform * from public.cima_community_sitemap(null,v_first.id,1);
    raise exception 'partial cursor accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_community_sitemap(null,null,1001);
    raise exception 'unbounded feed page accepted';
  exception when invalid_parameter_value then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select * from public.cima_gpx_set_visibility(:'a',false);
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists(select from public.cima_gpx_get_public_track(current_setting('cima.smoke.public_a')::uuid)) or
    exists(select from public.cima_community_sitemap() where id=current_setting('cima.smoke.public_a')::uuid) or
    not exists(select from public.cima_gpx_get_public_track(current_setting('cima.smoke.public_b')::uuid)) then
      raise exception 'revocation not isolated or immediate';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select public_id as restored_public from public.cima_gpx_set_visibility(:'a',true)
  where public_id=current_setting('cima.smoke.public_a')::uuid \gset
reset role;
delete from auth.users where id='00000000-0000-4000-8000-0000000000a1';
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists(select from public.cima_community_sitemap()) then raise exception 'deleted account tracks remained public'; end if;
end $$;
rollback;
