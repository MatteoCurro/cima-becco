-- Disposable fixture only, after #271, the gallery migration and both registries.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000c1','gallery-user@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c2','gallery-admin@example.test',now(),false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000c2');
insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values
 ('gym','it-gym-0001','00000000-0000-4000-8000-0000000000c1','manager');
set local role anon;
do $$ begin
  if (select count(*) from public.cima_gym_gallery_public()) <> 0 then raise exception 'Unexpected seed revisions'; end if;
  begin
    perform public.cima_gym_gallery_admin_get('it-gym-0001');
    raise exception 'Anonymous has admin read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c1',true);
do $$ begin
  begin
    perform public.cima_gym_gallery_admin_save('it-gym-0001',null,null,'{}','{}');
    raise exception 'Non-admin can save';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cima_gym_gallery_admin_get('it-gym-0001');
    raise exception 'Non-admin can read private history';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c2',true);
do $$
declare first_photo text; second_photo text; rev1 text; rev2 text; row_state record; history jsonb;
begin
  history := public.cima_gym_gallery_admin_get('it-gym-0001');
  first_photo := history->'inventory'->>0;
  second_photo := history->'inventory'->>1;
  if first_photo is null or second_photo is null then raise exception 'Missing seeded photos'; end if;
  rev1 := public.cima_gym_gallery_admin_save('it-gym-0001',null,second_photo,array[second_photo,first_photo],array[first_photo]);
  select * into row_state from public.cima_gym_gallery_public('it-gym-0001');
  if row_state.cover_id is distinct from second_photo or row_state.hidden_ids is distinct from array[first_photo] or
     (to_jsonb(row_state) ? 'actor_id') then raise exception 'Public projection mismatch'; end if;
  begin
   perform public.cima_gym_gallery_admin_save('it-gym-0001',null,null,'{}','{}');
   raise exception 'Stale write accepted';
  exception when sqlstate 'PT409' then null; end;
  history := public.cima_gym_gallery_admin_get('it-gym-0001');
  if jsonb_array_length(history->'history') <> 1
     or history->'history'->0->>'revision' <> rev1
     or history->'history'->0->>'cover_id' <> second_photo then
    raise exception 'Stale submission modified the winner or appended history';
  end if;
  begin
   perform public.cima_gym_gallery_admin_save('it-gym-0001',rev1,'logo.webp','{}','{}');
   raise exception 'Logo accepted';
  exception when invalid_parameter_value then null; end;
  begin
   perform public.cima_gym_gallery_admin_save('it-gym-0001',rev1,first_photo,'{}',array[first_photo]);
   raise exception 'Hidden cover accepted';
  exception when invalid_parameter_value then null; end;
  begin
   perform public.cima_gym_gallery_admin_save('it-gym-0001',rev1,'https://example.test/a.webp','{}','{}');
   raise exception 'Arbitrary link accepted';
  exception when invalid_parameter_value then null; end;
  begin
   perform public.cima_gym_gallery_admin_save('it-gym-0001',rev1,null,array[first_photo,first_photo],'{}');
   raise exception 'Duplicate order accepted';
  exception when invalid_parameter_value then null; end;
  rev2 := public.cima_gym_gallery_admin_save('it-gym-0001',rev1,null,'{}','{}');
  perform public.cima_gym_gallery_admin_save('it-gym-0001',rev2,null,'{}','{}',rev1);
  begin
   perform public.cima_gym_gallery_admin_save('it-gym-0002',null,null,'{}','{}',rev1);
   raise exception 'Cross-venue restore accepted';
  exception when invalid_parameter_value then null; end;
  select * into row_state from public.cima_gym_gallery_public('it-gym-0001');
  if row_state.cover_id is distinct from second_photo or row_state.hidden_ids is distinct from array[first_photo] then
    raise exception 'Restore lost prior presentation';
  end if;
  history := public.cima_gym_gallery_admin_get('it-gym-0001');
  if jsonb_array_length(history->'history') <> 3 then raise exception 'Restore rewrote history'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  if (select count(*) from public.cima_gym_gallery_public())<>1 then raise exception 'Public album list mismatch'; end if;
  if (select count(*) from public.cima_gym_gallery_public('it-gym-nonexistent'))<>0 then raise exception 'Invalid target leaked'; end if;
end $$;
rollback;
