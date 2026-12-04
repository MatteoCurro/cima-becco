-- Disposable DB only. Tests the same grants/no-replacement guard as the pilot.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000c1','volunteer@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c2','ordinary@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c3','holder@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c4','admin@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c5','unverified@example.test',null,false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000c4');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
 ('gym','it-gym-900003','fixture-claim-gym','Fixture Claim Gym'),
 ('cai','org:cai:sezione:pilot-900004','fixture-claim-cai','Fixture Claim CAI');
insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values
 ('gym','it-gym-900003','00000000-0000-4000-8000-0000000000c3','manager');
set local role anon;
do $$ begin
  if has_table_privilege('public.cima_org_claims','select')
     or has_table_privilege('public.cima_org_assignments','select') then
    raise exception 'anonymous has private table access';
  end if;
  begin
    perform public.cima_org_request_claim('gym','it-gym-900003','Private fixture evidence');
    raise exception 'anonymous claim accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c5',true);
do $$ begin
  begin
    perform public.cima_org_request_claim('gym','it-gym-900003','Unverified fixture evidence');
    raise exception 'unverified claim accepted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c1',true);
select public.cima_org_request_claim('gym','it-gym-900003','Private fixture evidence Gym');
select public.cima_org_request_claim('cai','org:cai:sezione:pilot-900004','Private fixture evidence CAI');
do $$ begin
  begin
    perform public.cima_org_request_claim('gym','it-gym-900003','Duplicate fixture evidence');
    raise exception 'duplicate claim accepted';
  exception when unique_violation then null; end;
  if (select count(*) from public.cima_org_claims)<>2 then raise exception 'claim scope/duplicate mismatch'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c2',true);
do $$ begin
  if exists(select from public.cima_org_claims) then raise exception 'other claimant evidence visible'; end if;
  begin
    perform public.cima_org_lookup_account('volunteer@example.test');
    raise exception 'ordinary account searched private identity';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c4',true);
do $review$ 
declare gym uuid; cai uuid; grant1 uuid; repeated uuid;
begin
  select id into gym from public.cima_org_claims where kind='gym' and atlas_id='it-gym-900003';
  select id into cai from public.cima_org_claims where kind='cai' and atlas_id='org:cai:sezione:pilot-900004';
  begin
    perform public.cima_org_review_claim(gym,'approved','Synthetic review note','manager');
    raise exception 'replaced an active gym manager';
  exception when invalid_parameter_value then null; end;
  if not exists(select from public.cima_org_claims where id=gym and status='requested' and reviewed_at is null)
     or (select count(*) from public.cima_org_assignments where kind='gym' and atlas_id='it-gym-900003')<>1 then
    raise exception 'failed manager review left partial state';
  end if;
  begin
    perform public.cima_org_assign('cai','org:cai:sezione:pilot-900004','00000000-0000-4000-8000-0000000000c2','manager','Direct manager forbidden');
    raise exception 'direct manager grant accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cima_org_assign('gym','it-gym-900003','00000000-0000-4000-8000-0000000000c3','editor','No implicit downgrade');
    raise exception 'active manager received redundant office role';
  exception when invalid_parameter_value then null; end;
  perform public.cima_org_review_claim(gym,'rejected','Synthetic rejection note','manager');
  perform public.cima_org_review_claim(cai,'approved','Synthetic eligibility independently reviewed','manager');
  select (public.cima_org_assign('gym','it-gym-900003','00000000-0000-4000-8000-0000000000c2','editor','Synthetic office choice')).id into grant1;
  select (public.cima_org_assign('gym','it-gym-900003','00000000-0000-4000-8000-0000000000c2','editor','Synthetic replay')).id into repeated;
  if repeated is distinct from grant1 or (select count(*) from public.cima_org_assignments where role='editor' and atlas_id='it-gym-900003')<>1 then
    raise exception 'editor assignment duplicated';
  end if;
  if not exists(select from public.cima_org_claims where id=gym and status='rejected' and reviewed_at is not null)
    or not exists(select from public.cima_org_claims where id=cai and status='approved' and reviewed_at is not null)
    or not exists(select from public.cima_org_assignments where kind='gym' and role='manager' and revoked_at is null
      and user_id='00000000-0000-4000-8000-0000000000c3')
    or not exists(select from public.cima_org_assignments where kind='cai' and role='manager' and revoked_at is null
      and user_id='00000000-0000-4000-8000-0000000000c1') then
    raise exception 'claim outcome or manager scope inconsistent';
  end if;
end
$review$;
reset role;
do $$ begin
  if (select count(*) from cima_org_private.audit where action='assignment_granted' and actor_id='00000000-0000-4000-8000-0000000000c4')<>2 then
    raise exception 'missing or duplicated grant audit';
  end if;
end $$;
rollback;
