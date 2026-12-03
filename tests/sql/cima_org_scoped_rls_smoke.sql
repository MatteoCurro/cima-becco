\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000a1','manager-a@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000b2','manager-b@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000ad','admin@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c3','guest@example.test',null,false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000ad');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
 ('gym','it-gym-9001','smoke-gym','Gym smoke'),('cai','org:cai:sezione:9001','smoke-cai','CAI smoke');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c3',true);
do $$ begin
  perform public.cima_org_request_claim('gym','it-gym-9001','Richiesta da utente non verificato');
  raise exception 'unverified claimant allowed';
exception when insufficient_privilege then null;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select (public.cima_org_request_claim('gym','it-gym-9001','Referente dimostrabile della palestra')).id as claim_id \gset
select (public.cima_org_request_claim('cai','org:cai:sezione:9001','Referente proposta per la sezione')).id as reject_id \gset
do $$ begin
  if public.cima_org_is_admin() then raise exception 'claimant promoted to admin'; end if;
  begin
    perform public.cima_org_assign('gym','it-gym-9001',auth.uid(),'manager','Self-assignment');
    raise exception 'self-assignment allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.cima_org_lookup_account('manager-b@example.test');
    raise exception 'non-admin account lookup allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.cima_org_profiles(kind,atlas_id,description) values ('gym','it-gym-9001','Unauthorized');
    raise exception 'pending claimant can edit';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.cima_org_assignments(kind,atlas_id,user_id,role)
      values ('gym','it-gym-9001',auth.uid(),'manager');
    raise exception 'direct assignment allowed';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',true);
do $$ begin
  if exists(select from public.cima_org_claims where atlas_id='it-gym-9001') then
    raise exception 'claim evidence visible cross-account';
  end if;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
do $$ begin
  if not public.cima_org_is_admin() then raise exception 'real admin not recognized'; end if;
  if (select count(*) from public.cima_org_lookup_account('MANAGER-B@example.test'))<>1 then
    raise exception 'admin exact lookup broken';
  end if;
  if exists(select from public.cima_org_lookup_account('not-manager-b@example.test')) then
    raise exception 'non-exact lookup unexpectedly matched';
  end if;
end $$;
select public.cima_org_review_claim(:'claim_id','approved','Delega verificata','manager');
select public.cima_org_review_claim(:'reject_id','rejected','Delega non verificata','manager');
select (public.cima_org_assign('cai','org:cai:sezione:9001','00000000-0000-4000-8000-0000000000b2','manager','Nomina verificata')).id as cai_grant \gset

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
insert into public.cima_org_profiles(kind,atlas_id,description)
  values ('gym','it-gym-9001','Scheda del gestore') on conflict(kind,atlas_id)
  do update set description=excluded.description;
insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body)
  values ('gym','it-gym-9001','news','apertura','Nuova apertura','Dettagli verificati')
  returning id as news_id \gset
insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body,hero_url)
  values ('gym','it-gym-9001','news','foto','Una foto','Testo','https://fixture.example/img.jpg')
  returning id as photo_id \gset
insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body,location_kind,location_name,
   meeting_point,discipline,level,capacity,fee_minor,fee_currency,course_status)
  values ('gym','it-gym-9001','course','corso','Corso base','Tre ore in parete','outdoors','Palestra di roccia',
    'Parcheggio ufficiale','lead','base',12,0,'EUR','scheduled') returning id as course_id \gset
do $$ declare v_news uuid; v_course uuid; v_photo uuid;
begin
  select id into strict v_news from public.cima_org_posts where slug='apertura' and atlas_id='it-gym-9001';
  select id into strict v_course from public.cima_org_posts where slug='corso' and atlas_id='it-gym-9001';
  select id into strict v_photo from public.cima_org_posts where slug='foto' and atlas_id='it-gym-9001';
  begin
    update public.cima_org_posts set status='published' where id=v_news;
    raise exception 'direct publish allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.cima_org_course_sessions(post_id,starts_at,ends_at) values (v_news,now(),now()+interval '1 hour');
    raise exception 'allowed session under news';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cima_org_set_post_status(v_course,'published');
    raise exception 'allowed course without sessions';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cima_org_set_post_status(v_photo,'published');
    raise exception 'allowed photo without rights';
  exception when check_violation then null; end;
  begin
    insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title)
      values ('cai','org:cai:sezione:9001','news','cross','Unauthorized');
    raise exception 'cross-target draft insert allowed';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.cima_org_course_sessions(post_id,starts_at,ends_at)
  values (:'course_id',now()+interval '7 days',now()+interval '7 days 3 hours') returning id as session_id \gset
select set_config('cima.smoke.session_id',:'session_id',true);

set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists(select from public.cima_org_posts where atlas_id='it-gym-9001') or
     exists(select from public.cima_org_course_sessions s where s.id=current_setting('cima.smoke.session_id')::uuid) then raise exception 'anon read drafts'; end if;
  begin
    perform public.cima_org_request_claim('gym','it-gym-9001','Unauthorized claim');
    raise exception 'anon claim user opened';
  exception when insufficient_privilege then null; end;
end $$;
select count(*) as anon_can_query_empty_session_table from public.cima_org_course_sessions;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',true);
do $$ begin
  if exists(select from public.cima_org_posts where atlas_id='it-gym-9001') or
     exists(select from public.cima_org_course_sessions s where s.id=current_setting('cima.smoke.session_id')::uuid) then raise exception 'other target saw drafts'; end if;
end $$;
insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body)
 values ('cai','org:cai:sezione:9001','news','cai-news','Bacheca CAI','Testo della sezione')
 returning id as cai_news_id \gset
select public.cima_org_set_post_status(:'cai_news_id','published');

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select public.cima_org_set_post_status(:'news_id','published');
select public.cima_org_set_post_status(:'course_id','published');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if (select count(*) from public.cima_org_posts where atlas_id in ('it-gym-9001','org:cai:sezione:9001'))<>3 or
     (select count(*) from public.cima_org_course_sessions s join public.cima_org_posts p on s.post_id=p.id
       where p.atlas_id='it-gym-9001')<>1 then raise exception 'public feed visibility wrong'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
select public.cima_org_assign('gym','it-gym-9001','00000000-0000-4000-8000-0000000000b2','manager','Cambio gestore esplicito');
select public.cima_org_revoke(:'cai_grant','Nomina scaduta');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
do $$ declare v_changed integer; v_id uuid;
begin
  update public.cima_org_profiles set description='Revoked was allowed' where atlas_id='it-gym-9001';
  get diagnostics v_changed = row_count;
  if v_changed<>0 then raise exception 'revoked manager can update overlay'; end if;
  select id into strict v_id from public.cima_org_posts where atlas_id='it-gym-9001' and slug='apertura';
  begin
    perform public.cima_org_set_post_status(v_id,'archived');
    raise exception 'revoked manager can archive post';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',true);
select public.cima_org_set_post_status(:'news_id','archived');
do $$ declare v_cai_id uuid;
begin
  select id into strict v_cai_id from public.cima_org_posts where atlas_id='org:cai:sezione:9001' and slug='cai-news';
  begin
    perform public.cima_org_set_post_status(v_cai_id,'archived');
    raise exception 'revoked CAI appointment remained active';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if not exists (select from cima_org_private.audit where action='assignment_replaced' and atlas_id='it-gym-9001') or
     not exists (select from cima_org_private.audit where action='assignment_revoked' and atlas_id='org:cai:sezione:9001') or
     not exists (select from cima_org_private.audit where action='post_archived' and atlas_id='it-gym-9001') then
    raise exception 'audit missing';
  end if;
end $$;
rollback;
