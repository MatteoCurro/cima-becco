\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000a1','gpx-a@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000b2','gpx-b@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c3','gpx-unconfirmed@example.test',null,false),
 ('00000000-0000-4000-8000-0000000000ad','gpx-admin@example.test',now(),false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000ad');
insert into cima_cms_private.targets(kind,atlas_id) values ('trail','osm:way:99999');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c3',true);
do $$ begin
  if exists(select from public.cima_gpx_contribution_capability() where eligible) then
    raise exception 'unconfirmed GPX capability true';
  end if;
  begin
    perform * from public.cima_gpx_submit('{"title":"Test","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1"}',
      '[[[11.1,46.1],[11.101,46.101]]]');
    raise exception 'unconfirmed upload accepted';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
do $$ begin
  if not exists(select from public.cima_gpx_contribution_capability() where eligible and not photo_enabled
    and max_points=20000 and max_segments=100 and max_payload_bytes=1500000) then
    raise exception 'verified GPX capability incorrect';
  end if;
  begin
    perform * from public.cima_gpx_submit('{"title":"No consent","category":"hike"}','[[[11.1,46.1],[11.101,46.101]]]');
    raise exception 'GPX without consent accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_gpx_submit('{"title":"Bad point","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1"}',
      '[[[311.1,46.1],[11.101,46.101]]]');
    raise exception 'out-of-bounds track accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_gpx_submit('{"title":"Original data","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1"}',
      '[[[11.1,46.1,null,"2026-03-01T10:00:00Z"],[11.101,46.101]]]');
    raise exception 'timestamp injection accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_gpx_submit('{"title":"Bad relation","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1","relation_candidates":[{"kind":"trail","atlas_id":"bogus"}]}',
      '[[[11.1,46.1],[11.101,46.101]]]');
    raise exception 'unknown candidate accepted';
  exception when invalid_parameter_value then null; end;
end $$;

select id as private_id from public.cima_gpx_submit('{"title":"Safe private","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1","relation_candidates":[{"kind":"trail","atlas_id":"osm:way:99999"}]}',
  '[[[11.1,46.1],[11.101,46.101],[11.102,46.102]]]')
  where status='approved' and public_id is null and cardinality(review_reasons)=0 \gset
select id as shared_id, public_id as visible_id from public.cima_gpx_submit('{"title":"Safe shared","category":"trail","license":"CC-BY-4.0","consent_version":"gpx-v1","share_publicly":true}',
  '[[[11.2,46.2,90],[11.201,46.201,95],[11.202,46.202,94]]]')
  where status='approved' and public_id is not null \gset
select id as review_id from public.cima_gpx_submit('{"title":"Material gap","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1","share_publicly":true}',
  '[[[11.3,46.3],[11.301,46.301]],[[11.801,46.801],[11.802,46.802]]]')
  where status='pending' and review_reasons=array['large_segment_gap'] and public_id is null \gset
select set_config('cima.smoke.private_id',:'private_id',true);
select set_config('cima.smoke.shared_id',:'shared_id',true);
select set_config('cima.smoke.visible_id',:'visible_id',true);
select set_config('cima.smoke.review_id',:'review_id',true);

do $$ begin
  if (select count(*) from public.cima_gpx_list_my_submissions())<>3 then
    raise exception 'own GPX list incorrect'; end if;
  begin
    perform * from public.cima_gpx_submit('{"title":"Duplicate same user","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1"}',
      '[[[11.1,46.1],[11.101,46.101],[11.102,46.102]]]');
    raise exception 'same user duplicate accepted';
  exception when unique_violation then null; end;
  begin
    perform * from public.cima_gpx_review_detail(current_setting('cima.smoke.review_id')::uuid);
    raise exception 'private review data visible to normal submitter';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',true);
select * from public.cima_gpx_submit('{"title":"Second owner valid","category":"hike","license":"CC-BY-4.0","consent_version":"gpx-v1"}',
  '[[[11.1,46.1],[11.101,46.101],[11.102,46.102]]]');
do $$ begin
  if (select count(*) from public.cima_gpx_list_my_submissions())<>1 then
    raise exception 'cross-account private GPX leak or dedup';
  end if;
  begin
    perform * from public.cima_gpx_withdraw(current_setting('cima.smoke.shared_id')::uuid);
    raise exception 'other author could withdraw GPX';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if (select count(*) from public.cima_community_tracks)<>1 or
     not exists(select from public.cima_community_tracks where id=current_setting('cima.smoke.visible_id')::uuid
       and label='Traccia community, non itinerario ufficiale' and not is_indexable and gain_m=5 and loss_m=1) then
    raise exception 'incorrect public approval/publicity split';
  end if;
  begin
    perform id from cima_cms_private.gpx_contributions;
    raise exception 'private GPX data exposed';
  exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
do $$ begin
  if not exists(select from public.cima_gpx_review_detail(current_setting('cima.smoke.review_id')::uuid)
    where segment_count=2 and distance_m between 200 and 400 and gain_m is null) then
    raise exception 'segmentation stats bridge gaps or invent gain';
  end if;
end $$;
select * from public.cima_gpx_review(:'review_id','rejected','Gap reflects transport; resubmit final crop');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select * from public.cima_gpx_set_visibility(:'shared_id',false);
select public_id as new_visible_id from public.cima_gpx_set_visibility(:'private_id',true) where public_id is not null \gset
select * from public.cima_gpx_withdraw(:'private_id');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists(select from public.cima_community_tracks) then
    raise exception 'revoked track remains in public projection';
  end if;
end $$;
reset role;
do $$ begin
  if not exists(select from cima_cms_private.gpx_atlas_links where submission_id=current_setting('cima.smoke.private_id')::uuid
     and atlas_id='osm:way:99999' and stage='candidate' and evidence_method='user_suggestion') then
    raise exception 'candidate linkage missing or promoted improperly';
  end if;
end $$;
rollback;
