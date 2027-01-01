-- ISOLATED LOCAL/STAGING DB ONLY, after candidate migration. Never run on production.
-- Transaction always rolls back; test fixture must not have a staged publisher release.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-00000000ea01','canonical-manager@example.test',now(),false),
 ('00000000-0000-4000-8000-00000000ea02','canonical-editor@example.test',now(),false),
 ('00000000-0000-4000-8000-00000000ea03','canonical-unconfirmed@example.test',null,false);
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
 ('gym','it-gym-990001','canonical-description-fixture','Canonical fixture'),
 ('gym','it-gym-990002','canonical-description-other','Other fixture');
insert into public.cima_org_assignments(id,kind,atlas_id,user_id,role) values
 ('00000000-0000-4000-8000-00000000eb01','gym','it-gym-990001','00000000-0000-4000-8000-00000000ea01','manager'),
 ('00000000-0000-4000-8000-00000000eb02','gym','it-gym-990001','00000000-0000-4000-8000-00000000ea02','editor'),
 ('00000000-0000-4000-8000-00000000eb03','gym','it-gym-990002','00000000-0000-4000-8000-00000000ea03','manager');
insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state) values
 ('00000000-0000-4000-8000-00000000ec01','gym','it-gym-990001','Canonical fixture','/palestre/canonical-description-fixture/','published'),
 ('00000000-0000-4000-8000-00000000ec02','gym','it-gym-990002','Other fixture','/palestre/canonical-description-other/','published');
insert into cima_atlas_v2_private.entity_data(entity_id,payload,origin,authored_at,external_fields) values
 ('00000000-0000-4000-8000-00000000ec01','{"description":"Originale","region":"Veneto"}','manual',now(),'{}'),
 ('00000000-0000-4000-8000-00000000ec02','{"description":"Other"}','manual',now(),'{}');
set local role anon;
do $$ begin
 begin perform public.cima_org_canonical_description_get('gym','it-gym-990001');raise exception 'anonymous denied check failed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000ea02',true);
do $$ begin
 begin perform public.cima_org_canonical_description_get('gym','it-gym-990001');raise exception 'editor got manager capability';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000ea03',true);
do $$ begin
 begin perform public.cima_org_canonical_description_get('gym','it-gym-990002');raise exception 'unconfirmed manager got capability';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000ea01',true);
do $$ declare v jsonb;outcome jsonb;begin
 begin perform public.cima_org_canonical_description_get('gym','it-gym-990002');raise exception 'cross-target access';exception when insufficient_privilege then null;end;
 v:=public.cima_org_canonical_description_get('gym','it-gym-990001');
 if v->>'state'<>'ready' or v->>'description'<>'Originale' or v->>'revision_id' is not null then raise exception 'expected initial canonical description';end if;
 begin perform public.cima_org_canonical_description_publish('gym','it-gym-990001',(v->>'assignment')::uuid,null,repeat('0',32),'Stale');
  raise exception 'stale base accepted';exception when sqlstate 'PT409' then null;end;
 begin perform public.cima_org_canonical_description_publish('gym','it-gym-990001','00000000-0000-4000-8000-00000000eb02',null,v->>'base_content_md5','Wrong assignment');
  raise exception 'wrong assignment accepted';exception when sqlstate 'PT409' then null;end;
 outcome:=public.cima_org_canonical_description_publish('gym','it-gym-990001',(v->>'assignment')::uuid,null,v->>'base_content_md5','Descrizione del gestore');
 if outcome->>'state'<>'queued' or outcome->>'description'<>'Descrizione del gestore' then raise exception 'direct queue failed';end if;
 begin perform public.cima_org_canonical_description_publish('gym','it-gym-990001',(v->>'assignment')::uuid,null,v->>'base_content_md5','Overwrite');
  raise exception 'pending revision overwritten';exception when sqlstate 'PT409' then null;end;
 begin perform public.cima_cms_save_revision('gym','it-gym-990001',null,'{"description":"arbitrary admin RPC access"}');
  raise exception 'general admin RPC unexpectedly available';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from cima_cms_private.revisions where kind='gym' and atlas_id='it-gym-990001')<>1 then raise exception 'incorrect revision count';end if;
 if not exists(select 1 from cima_atlas_v2_private.publication_queue_effective_v1 where entity_id='00000000-0000-4000-8000-00000000ec01' and snapshot_valid and queued_content->>'description'='Descrizione del gestore') then raise exception 'canonical queue snapshot invalid';end if;
 if (select payload from cima_atlas_v2_private.entity_data where entity_id='00000000-0000-4000-8000-00000000ec01') is distinct from '{"description":"Originale","region":"Veneto"}'::jsonb then raise exception 'source data changed';end if;
end $$;
-- Overlay publication uses a NULL public_path for an existing public dossier.
-- Simulate only the release membership/activation in this isolated rollback fixture.
insert into cima_atlas_v2_private.publication_exports(sha256,storage_key,baseline_commit,snapshot_digest,request_count,changed_files,stored_bytes)
 values(repeat('a',64),'fixture/overlay',repeat('b',40),repeat('c',32),1,0,1);
update cima_atlas_v2_private.publication_queue set state='exported',finished_at=clock_timestamp(),export_sha256=repeat('a',64)
 where entity_id='00000000-0000-4000-8000-00000000ec01';
insert into cima_atlas_v2_private.release_members(export_sha256,request_id,entity_id,public_path,draft_path)
 select repeat('a',64),request_id,entity_id,null,null from cima_atlas_v2_private.publication_queue
 where entity_id='00000000-0000-4000-8000-00000000ec01';
update cima_atlas_v2_private.release_head set active_sha=repeat('a',64) where singleton;

-- An unpublished administrator draft stays blocked and never leaks.
insert into cima_cms_private.revisions(id,kind,atlas_id,revision_no,parent_revision_id,content)
 select '00000000-0000-4000-8000-00000000ed01','gym','it-gym-990001',2,revision_id,'{"description":"Private admin draft"}'
 from cima_cms_private.entries where kind='gym' and atlas_id='it-gym-990001';
update cima_cms_private.entries set revision_id='00000000-0000-4000-8000-00000000ed01'
 where kind='gym' and atlas_id='it-gym-990001';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000ea01',true);
do $$ declare v jsonb;begin
 v:=public.cima_org_canonical_description_get('gym','it-gym-990001');
 if v->>'state'<>'blocked' or v->>'description'<>'Descrizione del gestore' then raise exception 'unpublished admin draft exposed';end if;
 begin perform public.cima_org_canonical_description_publish('gym','it-gym-990001',(v->>'assignment')::uuid,null,v->>'base_content_md5','Overwrite blocked draft');
  raise exception 'admin draft overwritten';exception when sqlstate 'PT409' then null;end;
end $$;
reset role;
-- Restore the fixture's active head; delete only the synthetic uncommitted draft.
update cima_cms_private.entries h set revision_id=q.revision_id from cima_atlas_v2_private.publication_queue q
 where h.kind='gym' and h.atlas_id='it-gym-990001' and q.entity_id='00000000-0000-4000-8000-00000000ec01';
delete from cima_cms_private.revisions where id='00000000-0000-4000-8000-00000000ed01';

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000ea01',true);
do $$ declare v jsonb;outcome jsonb;begin
 v:=public.cima_org_canonical_description_get('gym','it-gym-990001');
 if v->>'state'<>'ready' or v->>'description'<>'Descrizione del gestore' or v->>'revision_id' is null then raise exception 'active NULL-path overlay not recognized';end if;
 begin perform public.cima_org_canonical_description_publish('gym','it-gym-990001',(v->>'assignment')::uuid,null,v->>'base_content_md5','Stale overlay');
  raise exception 'stale revision accepted';exception when sqlstate 'PT409' then null;end;
 outcome:=public.cima_org_canonical_description_publish('gym','it-gym-990001',(v->>'assignment')::uuid,(v->>'revision_id')::uuid,v->>'base_content_md5','Seconda descrizione');
 if outcome->>'state'<>'queued' then raise exception 'new revision on active overlay not queued';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from cima_cms_private.revisions where kind='gym' and atlas_id='it-gym-990001')<>2 then raise exception 'overlay revision history lost';end if;
 if not exists(select 1 from cima_atlas_v2_private.publication_queue_effective_v1 where entity_id='00000000-0000-4000-8000-00000000ec01' and snapshot_valid and queued_content->>'description'='Seconda descrizione') then raise exception 'overlay queue snapshot invalid';end if;
end $$;
update public.cima_org_assignments set revoked_at=clock_timestamp() where id='00000000-0000-4000-8000-00000000eb01';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000ea01',true);
do $$ begin
 begin perform public.cima_org_canonical_description_get('gym','it-gym-990001');raise exception 'revoked manager got access';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
