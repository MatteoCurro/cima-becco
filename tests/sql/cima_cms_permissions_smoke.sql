\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000a1','verified@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000a2','pending@example.test',null,false),
 ('00000000-0000-4000-8000-0000000000aa','anonymous-auth@example.test',now(),true),
 ('00000000-0000-4000-8000-0000000000ad','admin@example.test',now(),false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000ad');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','it-gym-9001','smoke-gym','Gym smoke');
insert into cima_cms_private.targets(kind,atlas_id,has_approved_static_principal)
  values ('gym','it-gym-9001',false),('refuge','refuge:smoke-test',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
select revision_id as r1 from public.cima_cms_save_revision('gym','it-gym-9001',null,'{"description":"v1"}') \gset
select revision_id as r2 from public.cima_cms_save_revision('gym','it-gym-9001',:'r1','{"description":"v2"}') \gset
select set_config('cima.smoke.r1',:'r1',true);
select set_config('cima.smoke.r2',:'r2',true);
do $$ begin
  begin
    perform * from public.cima_cms_save_revision('gym','it-gym-9001',current_setting('cima.smoke.r1')::uuid,'{"description":"overwrite"}');
    raise exception 'stale save mutated CMS';
  exception when serialization_failure then null; end;
  begin
    perform * from public.cima_cms_save_revision('gym','unregistered-gym',null,'{"description":"fake"}');
    raise exception 'unregistered target can create content';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_cms_save_revision('gym','it-gym-9001',current_setting('cima.smoke.r2')::uuid,'{"website_url":"javascript:bad"}');
    raise exception 'invalid website accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_cms_restore_revision('refuge','refuge:smoke-test',null,current_setting('cima.smoke.r1')::uuid);
    raise exception 'cross-entity restore accepted';
  exception when invalid_parameter_value then null; end;
end $$;
select * from public.cima_cms_save_revision('refuge','refuge:smoke-test',null,'{"description":"Rifugio"}');
select * from public.cima_cms_restore_revision('gym','it-gym-9001',:'r2',:'r1');
do $$ begin
  if not exists(select from public.cima_cms_get_entry('gym','it-gym-9001') where revision_no=3 and content->>'description'='v1')
    or not exists(select from public.cima_cms_list_revisions('gym','it-gym-9001')
      where revision_no=3 and restored_from_id=current_setting('cima.smoke.r1')::uuid
      and parent_revision_id=current_setting('cima.smoke.r2')::uuid)
    or not exists(select from public.cima_cms_list_revisions('gym','it-gym-9001') where revision_no=2 and content->>'description'='v2') then
    raise exception 'restore failed to preserve immutable history';
  end if;
end $$;
select public.cima_org_assign('gym','it-gym-9001','00000000-0000-4000-8000-0000000000a1','manager','Scoped manager test');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
do $$ begin
  if not exists(select from public.cima_cms_upload_capability() where not eligible and reason='uploads_disabled') then
    raise exception 'first rollout must be disabled';
  end if;
  begin
    perform * from public.cima_cms_get_entry('gym','it-gym-9001');
    raise exception 'scoped manager was promoted to global CMS administrator';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.cima_cms_list_review_queue();
    raise exception 'non-admin can read private moderation';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- CI simulates production worker enablement and proofs. This does not test any binary or Storage behavior.
update cima_cms_private.settings set upload_enabled=true;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a2',true);
do $$ begin
  if exists(select from public.cima_cms_upload_capability() where eligible) then
    raise exception 'unverified email allowed';
  end if;
  begin
    perform * from public.cima_cms_reserve_upload('gym','it-gym-9001','photo','image/jpeg',1,'Photo',null,'Author','CC0-1.0');
    raise exception 'unconfirmed account obtained reservation';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000aa',true);
do $$ begin
  if exists(select from public.cima_cms_upload_capability() where eligible) then
    raise exception 'anonymous Auth session treated as verified';
  end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
do $$ begin
  begin
    perform * from public.cima_cms_reserve_upload('gym','it-gym-9001','photo','image/svg+xml',1,'SVG',null,'Author','CC0-1.0');
    raise exception 'unsupported media MIME accepted';
  exception when check_violation then null; end;
  begin
    perform * from public.cima_cms_reserve_upload('gym','it-gym-9001','gpx','application/gpx+xml',5000001,'Oversize',null,'Author','CC0-1.0');
    raise exception 'oversize GPX accepted';
  exception when check_violation then null; end;
end $$;
select id as a from public.cima_cms_reserve_upload('gym','it-gym-9001','photo','image/jpeg',10,'First',null,'Author','CC0-1.0') \gset
select id as b from public.cima_cms_reserve_upload('gym','it-gym-9001','photo','image/jpeg',10,'Second',null,'Author','CC0-1.0') \gset
select id as c from public.cima_cms_reserve_upload('refuge','refuge:smoke-test','photo','image/webp',10,'Refuge',null,'Author','CC0-1.0') \gset
select set_config('cima.smoke.a',:'a',true);
select set_config('cima.smoke.b',:'b',true);
select set_config('cima.smoke.c',:'c',true);
do $$ begin
  begin
    perform * from public.cima_cms_reserve_upload('gym','it-gym-9001','photo','image/jpeg',10,'Fourth',null,'Author','CC0-1.0');
    raise exception 'pending quota not enforced';
  exception when invalid_parameter_value then null; end;
  begin
    perform id from cima_cms_private.submissions;
    raise exception 'private quarantine metadata exposed';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists(select from public.cima_cms_approved_gallery where atlas_id='it-gym-9001') then
    raise exception 'reserved images visible in public';
  end if;
  begin
    perform * from public.cima_cms_get_entry('gym','it-gym-9001');
    raise exception 'anonymous private CMS read succeeded';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
do $$ begin
  begin
    perform * from public.cima_cms_review_submission(current_setting('cima.smoke.a')::uuid,'approved','Never sanitized');
    raise exception 'unsanitized upload approved';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from public.cima_cms_promote_gallery_photo(current_setting('cima.smoke.a')::uuid,true);
    raise exception 'unapproved image promoted';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
update cima_cms_private.submissions s set status='sanitized',sanitized_asset_path='sanitized/photos/'||s.id::text||'.webp'
  where s.id in (:'a',:'b',:'c');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
select * from public.cima_cms_list_review_queue();
select * from public.cima_cms_review_submission(:'a','approved','Media verified');
select * from public.cima_cms_review_submission(:'b','approved','Media verified');
select * from public.cima_cms_review_submission(:'c','approved','Media verified');
select public.cima_cms_promote_gallery_photo(:'a');
do $$ begin
  begin
    perform public.cima_cms_promote_gallery_photo(current_setting('cima.smoke.b')::uuid);
    raise exception 'gallery principal replaced without explicit action';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cima_cms_promote_gallery_photo(current_setting('cima.smoke.c')::uuid);
    raise exception 'existing static principal ignored';
  exception when invalid_parameter_value then null; end;
end $$;
select public.cima_cms_promote_gallery_photo(:'b',true);

set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if (select count(*) from public.cima_cms_approved_gallery where atlas_id='it-gym-9001')<>2 or
     not exists(select from public.cima_cms_approved_gallery where id=current_setting('cima.smoke.b')::uuid and principal) or
     exists(select from public.cima_cms_approved_gallery where id=current_setting('cima.smoke.a')::uuid and principal) then
   raise exception 'approved visual projection incorrect';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a2',true);
do $$ begin
  if exists(select from public.cima_cms_proposal_capability() where eligible) then
    raise exception 'unverified proposal eligibility';
  end if;
  begin
    perform * from public.cima_cms_submit_proposal('gym','it-gym-9001','{"description":"Denied"}','Reasons for change');
    raise exception 'unverified account submitted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select id as proposal from public.cima_cms_submit_proposal('gym','it-gym-9001','{"description":"Corrected"}','Verified publicly available correction') \gset
select id as stale_proposal from public.cima_cms_submit_proposal('refuge','refuge:smoke-test','{"description":"Proposed newer refuge"}','Proposed independent correction of description') \gset
select set_config('cima.smoke.proposal',:'proposal',true);
select set_config('cima.smoke.stale_proposal',:'stale_proposal',true);
do $$ begin
  if not exists(select from public.cima_cms_list_my_proposals() where id=current_setting('cima.smoke.proposal')::uuid) then
    raise exception 'cannot read own proposal';
  end if;
  begin
    perform * from public.cima_cms_review_proposal(current_setting('cima.smoke.proposal')::uuid,'approved','Self-approve');
    raise exception 'self-approval allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a2',true);
do $$ begin
  if exists(select from public.cima_cms_list_my_proposals() where id=current_setting('cima.smoke.proposal')::uuid) then
    raise exception 'other user proposal visible';
  end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',true);
select * from public.cima_cms_list_proposal_queue();
select * from public.cima_cms_review_proposal(:'proposal','approved','Verified');
select * from public.cima_cms_save_revision('refuge','refuge:smoke-test',
  (select revision_id from public.cima_cms_get_entry('refuge','refuge:smoke-test')),'{"description":"Independent later correction"}');
do $$ begin
  if not exists(select from public.cima_cms_get_entry('gym','it-gym-9001')
      where revision_no=4 and content->>'description'='Corrected') then
    raise exception 'approved edit did not append to CMS';
  end if;
  begin
    perform * from public.cima_cms_review_proposal(current_setting('cima.smoke.stale_proposal')::uuid,'approved','Stale');
    raise exception 'stale proposal overwrote newer revision';
  exception when serialization_failure then null; end;
end $$;
select * from public.cima_cms_review_proposal(:'stale_proposal','rejected','Needs resubmission against current revision');
rollback;
