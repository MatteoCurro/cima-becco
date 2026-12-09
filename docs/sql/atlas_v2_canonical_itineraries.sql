-- P3A: canonical itinerary identity + shared editorial revisions. Private only.
-- The staging record remains source evidence; no original geometry or document is copied.
alter table public.cima_atlas_entities drop constraint cima_atlas_entities_kind_check;
alter table public.cima_atlas_entities add constraint cima_atlas_entities_kind_check check(kind in ('trail','itinerary','summit','ferrata','refuge','bivouac','settlement','municipality','climbing_crag','climbing_sector','climbing_route','gym','cai','lake','pass','trekking','person','first_ascent'));
alter table cima_cms_private.targets drop constraint targets_kind_check;
alter table cima_cms_private.targets add constraint targets_kind_check check(kind in ('cai','gym','trail','route','itinerary','trekking','ferrata','summit','refuge','bivouac','settlement','municipality','lake','pass','person','first_ascent','climbing_crag','climbing_sector','climbing_route','park','waterfall','water_point','viewpoint','valley'));
alter table cima_atlas_v2_private.entity_data add column origin_source_id uuid references cima_atlas_v2_private.source_documents(source_id) on delete restrict;
alter table cima_atlas_v2_private.entity_data drop constraint atlas_v2_origin_provenance;
alter table cima_atlas_v2_private.entity_data add constraint atlas_v2_origin_provenance check(
 (origin='seed' and run_id is not null and source_path is not null and source_blob_sha is not null and source_pointer is not null and authored_at is null and origin_source_id is null)
 or (origin='manual' and run_id is null and source_path is null and source_blob_sha is null and source_pointer is null and authored_at is not null and origin_source_id is null)
 or (origin='external' and run_id is null and source_path is null and source_blob_sha is null and source_pointer is null and authored_at is null and origin_source_id is not null));
-- Prevent legacy ingestion/publisher from treating an unreviewed route as public.
alter table public.cima_atlas_entities add constraint atlas_v2_itinerary_private_rollout check(kind<>'itinerary' or publication_state='draft');
create or replace function cima_atlas_v2_private.itinerary_track_ok(p_entity uuid)
returns boolean language sql stable set search_path='' as $$
select exists(
 select 1 from public.cima_atlas_entities e
 join cima_atlas_v2_private.entity_data d using(entity_id)
 join cima_atlas_v2_private.entity_source_links l on l.entity_id=e.entity_id and l.source_id=d.origin_source_id and l.relation='identity'
 join cima_atlas_v2_private.source_documents s on s.source_id=l.source_id
 join cima_atlas_v2_private.itinerary_intake i on i.source_id=s.source_id
 join cima_atlas_v2_private.entity_assets ea on ea.entity_id=e.entity_id and ea.asset_id=i.track_asset_id and ea.role='track'
 join cima_atlas_v2_private.assets a on a.asset_id=ea.asset_id
 join storage.objects o on o.bucket_id='atlas-tracks-private' and o.name=a.storage_key
 join storage.buckets b on b.id=o.bucket_id and not b.public
 where e.entity_id=p_entity and e.kind='itinerary' and d.origin='external'
 and e.atlas_id='c2c:route:'||s.external_id and s.provider='camptocamp' and s.document_kind='route'
 and s.territorial_scope in ('italy_geometry','italy_reference_point') and i.review_state in ('held','needs_review')
 and a.asset_kind='geometry' and a.sha256=s.content_sha256 and a.metadata->>'verified'='true'
 and a.metadata->>'bucket'='atlas-tracks-private' and a.metadata->>'source_pointer'='/geometry/geom_detail'
 and a.metadata->>'geometry_gate'='line_candidate' and (a.metadata->>'point_count')::integer>=2
 and d.payload->'activities'=to_jsonb(i.activities) and not (i.activities && array['mountain_biking','cycling','bike']::text[])
);
$$;
revoke all on function cima_atlas_v2_private.itinerary_track_ok(uuid) from public,anon,authenticated;
create or replace function cima_atlas_v2_private.assert_itinerary_track() returns trigger language plpgsql set search_path='' as $$
declare v uuid;
begin
 -- Deferred so identity, origin, asset and source links are created atomically.
 if tg_op<>'INSERT' then
 v:=old.entity_id;
 if exists(select 1 from public.cima_atlas_entities where entity_id=v and kind='itinerary') and not cima_atlas_v2_private.itinerary_track_ok(v) then raise exception 'canonical itinerary requires verified source track' using errcode='23514';end if;
 end if;
 if tg_op<>'DELETE' then
 v:=new.entity_id;
 if exists(select 1 from public.cima_atlas_entities where entity_id=v and kind='itinerary') and not cima_atlas_v2_private.itinerary_track_ok(v) then raise exception 'canonical itinerary requires verified source track' using errcode='23514';end if;
 end if;
 return null;
end;$$;
revoke all on function cima_atlas_v2_private.assert_itinerary_track() from public,anon,authenticated;
create constraint trigger atlas_itinerary_track_identity after insert or update on public.cima_atlas_entities deferrable initially deferred for each row when (new.kind='itinerary') execute function cima_atlas_v2_private.assert_itinerary_track();
create constraint trigger atlas_itinerary_track_payload after insert or update or delete on cima_atlas_v2_private.entity_data deferrable initially deferred for each row execute function cima_atlas_v2_private.assert_itinerary_track();
create constraint trigger atlas_itinerary_track_asset after insert or update or delete on cima_atlas_v2_private.entity_assets deferrable initially deferred for each row execute function cima_atlas_v2_private.assert_itinerary_track();
create constraint trigger atlas_itinerary_track_source after insert or update or delete on cima_atlas_v2_private.entity_source_links deferrable initially deferred for each row execute function cima_atlas_v2_private.assert_itinerary_track();
-- Explicit field keys shared by generic registry and pilot UI; long texts stay in revision sidecar.
insert into cima_atlas_v2_private.editable_field_registry(kind,field_key,field_path,label,value_type,max_length,field_group) values
 ('itinerary','title',array['name'],'Titolo','text',280,'Anagrafica'),
 ('itinerary','description',array['description'],'Descrizione','text',16000,'Sezioni testuali'),
 ('itinerary','approach',array['approach'],'Avvicinamento','text',16000,'Sezioni testuali'),
 ('itinerary','descent',array['descent'],'Rientro','text',16000,'Sezioni testuali'),
 ('itinerary','editorial_note',array['editorialNote'],'Nota interna','text',2000,'Provenienza e dati legacy')
 on conflict do nothing;
-- Freeze old writer while converting the pilot. Preserve any revision saved since the audit.
lock table cima_atlas_v2_private.itinerary_intake_revisions in share row exclusive mode;
do $$
declare v_count integer; v record; old_rev record; prev uuid; next_id uuid;
begin
 select count(*) into v_count from cima_atlas_v2_private.itinerary_intake;
 if v_count<>100 then raise exception 'pilot scope changed: expected exactly 100';end if;
 if (select count(distinct s.external_id) from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.source_documents s using(source_id))<>100 then raise exception 'source identity collision';end if;
 for v in select i.*,s.external_id,s.source_url,s.content_sha256,s.rights_status,s.rights,s.reconciliation_status from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.source_documents s using(source_id) order by s.external_id loop
  if v.external_id !~ '^[1-9][0-9]*$' or v.rights_status<>'review' or v.reconciliation_status<>'held' or v.match_evidence->>'status' not in ('no_strong_overlap_review','shared_segment_review') then raise exception 'unexpected pilot candidate';end if;
  insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state)
   values(v.source_id,'itinerary','c2c:route:'||v.external_id,v.display_name,'/itinerari/c2c-'||v.external_id||'/','draft');
  insert into cima_atlas_v2_private.entity_data(entity_id,payload,external_fields,origin,origin_source_id)
   values(v.source_id,jsonb_build_object('id','c2c:route:'||v.external_id,'name',v.display_name,'kind','itinerary','activities',v.activities,'facts',v.facts,'sourceUrl',v.source_url),jsonb_build_object('/geometry',jsonb_build_object('source_id',v.source_id,'source_pointer','/geometry/geom_detail','content_sha256',v.content_sha256,'crs','EPSG:3857')),'external',v.source_id);
  insert into cima_atlas_v2_private.entity_source_links(entity_id,source_id,relation,evidence) values(v.source_id,v.source_id,'identity',jsonb_build_object('method','fixed_verified_pilot','publicationAllowed',false,'match_evidence',v.match_evidence));
  insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position) values(v.source_id,v.track_asset_id,'track',0);
  insert into cima_cms_private.targets(kind,atlas_id) values('itinerary','c2c:route:'||v.external_id);
  prev:=null;
  for old_rev in select * from cima_atlas_v2_private.itinerary_intake_revisions where source_id=v.source_id order by revision_no loop
   insert into cima_cms_private.revisions(kind,atlas_id,revision_no,parent_revision_id,content,created_by,created_at)
    values('itinerary','c2c:route:'||v.external_id,old_rev.revision_no,prev,'{}',old_rev.author_id,old_rev.created_at) returning id into next_id;
   insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(next_id,coalesce((select jsonb_object_agg('fact:'||key,value) from jsonb_each(old_rev.content)),'{}'::jsonb));
   prev:=next_id;
  end loop;
  if prev is not null then insert into cima_cms_private.entries(kind,atlas_id,revision_id) values('itinerary','c2c:route:'||v.external_id,prev);end if;
  if not cima_atlas_v2_private.itinerary_track_ok(v.source_id) then raise exception 'pilot track not verified';end if;
 end loop;
end;$$;
create or replace function cima_atlas_v2_private.freeze_legacy_itinerary_revision() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'itinerary revisions migrated to canonical CMS; reopen the editor' using errcode='PT409';end;$$;
revoke all on function cima_atlas_v2_private.freeze_legacy_itinerary_revision() from public,anon,authenticated;
create trigger freeze_legacy_itinerary_revision before insert or update or delete on cima_atlas_v2_private.itinerary_intake_revisions for each row execute function cima_atlas_v2_private.freeze_legacy_itinerary_revision();
CREATE OR REPLACE FUNCTION cima_cms_private.atlas_v2_fields_save(p_kind text, p_atlas_id text, p_expected uuid, p_content jsonb, p_fields jsonb)
 RETURNS TABLE(kind text, atlas_id text, revision_id uuid, revision_no integer, content jsonb, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_key text;v_value jsonb;v_spec record;v_result record;v_step numeric;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_fields is null or jsonb_typeof(p_fields)<>'object' or octet_length(p_fields::text)>65536 then raise exception 'invalid fields';end if;
 if not exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id) then raise exception 'unknown candidate';end if;
 for v_key,v_value in select key,value from jsonb_each(p_fields) loop
 select * into v_spec from cima_cms_private.atlas_v2_field_specs(p_kind,p_atlas_id) s where s.field_key=v_key;
 if not found then raise exception 'unknown editable field: %',v_key;end if;
 if jsonb_typeof(v_value)='null' then continue;end if;
 select coalesce((select numeric_step from cima_atlas_v2_private.editable_field_registry f where f.kind=p_kind and 'fact:'||f.field_key=v_key and f.field_path=v_spec.path),1) into v_step;
 if v_spec.value_type='text' then
 if jsonb_typeof(v_value)<>'string' or (length(btrim(v_value#>>'{}')) not between 1 and v_spec.max_length and not (p_kind='itinerary' and v_key in ('fact:description','fact:approach','fact:descent','fact:editorial_note') and v_value#>>'{}'='')) then raise exception 'invalid text field: %',v_key;end if;
 if v_key='fact:email' and (v_value#>>'{}') !~ '^[^@[:space:]]+@[^@[:space:]]+$' then raise exception 'invalid email';end if;
 if v_key in ('fact:sitoUfficiale','fact:officialFacebookCandidate','fact:officialInstagramCandidate') and (v_value#>>'{}') !~ '^https://[^[:space:]@]+$' then raise exception 'invalid URL';end if;
 elsif v_spec.value_type='number' then
 if jsonb_typeof(v_value)<>'number' or (v_value::text)::numeric not between v_spec.min_value and v_spec.max_value or mod((v_value::text)::numeric,v_step)<>0 then raise exception 'invalid number field: %',v_key;end if;
 elsif jsonb_typeof(v_value)<>'boolean' then raise exception 'invalid boolean field: %',v_key;end if;
 end loop;
 select * into v_result from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected,p_content,null);
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_result.revision_id,p_fields);
 return query select v_result.kind,v_result.atlas_id,v_result.revision_id,v_result.revision_no,v_result.content,v_result.updated_at;
end;$function$
;
CREATE OR REPLACE FUNCTION cima_cms_private.atlas_v2_read_candidate(p_kind text, p_atlas_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  select jsonb_build_object(
    'entity_id',e.entity_id,'kind',e.kind,'atlas_id',e.atlas_id,'display_name',e.display_name,'path',e.path,'publication_state',e.publication_state,
    'payload',d.payload,'external_fields',d.external_fields,
    'source',jsonb_build_object('origin',d.origin,'source_id',d.origin_source_id,'authored_at',d.authored_at,'path',d.source_path,'blob_sha',d.source_blob_sha,'pointer',d.source_pointer,'commit',r.source_commit,'content_md5',d.content_md5),
    'sections',coalesce((select jsonb_agg(jsonb_build_object('key',s.section_key,'path',s.field_path,'label',s.label,'position',s.position,'value',d.payload#>s.field_path) order by s.position,s.section_key,s.field_path)
      from cima_atlas_v2_private.section_registry s where s.kind=e.kind and d.payload#>s.field_path is not null),'[]'::jsonb),
    'relations',coalesce((select jsonb_agg(to_jsonb(q)) from (
      select x.entity_id,x.kind,x.atlas_id,x.display_name,x.path,l.relation_type,l.direction,l.evidence
      from (select to_entity_id as other_id,relation_type,'out' as direction,evidence from cima_atlas_v2_private.entity_relations where from_entity_id=e.entity_id
        union all select from_entity_id,relation_type,'in',evidence from cima_atlas_v2_private.entity_relations where to_entity_id=e.entity_id) l
      join public.cima_atlas_entities x on x.entity_id=l.other_id order by x.display_name,x.entity_id limit 200) q),'[]'::jsonb),
    'relation_count',(select count(*) from cima_atlas_v2_private.entity_relations l where l.from_entity_id=e.entity_id or l.to_entity_id=e.entity_id),
    'assets',coalesce((select jsonb_agg(jsonb_build_object('asset_id',a.asset_id,'role',l.role,'position',l.position,'kind',a.asset_kind,'sha256',a.sha256,'metadata',a.metadata) order by l.position,a.asset_id)
      from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id) where l.entity_id=e.entity_id),'[]'::jsonb),
    'published_revision',(select jsonb_build_object('id',v.id,'content',v.content) from cima_cms_private.description_publication p join cima_cms_private.revisions v on v.id=p.published_revision_id and v.kind=p.kind and v.atlas_id=p.atlas_id where p.kind=e.kind and p.atlas_id=e.atlas_id),
    'editorial_head',(select jsonb_build_object('id',v.id,'content',v.content) from cima_cms_private.entries p join cima_cms_private.revisions v on v.id=p.revision_id and v.kind=p.kind and v.atlas_id=p.atlas_id where p.kind=e.kind and p.atlas_id=e.atlas_id)
  ) into v_result
  from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) left join cima_atlas_v2_private.seed_runs r using(run_id)
  where e.kind=p_kind and e.atlas_id=p_atlas_id;
  return v_result;
end;
$function$
;
CREATE OR REPLACE FUNCTION cima_cms_private.atlas_v2_relation_add(p_from uuid, p_to uuid, p_type text, p_note text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_from_kind text;v_to_kind text;v_tmp uuid;v_added integer;
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from=p_to or p_type is null or p_type not in ('related_to','access_via','located_in','serves','born_in','ascension_of','participant_in','ascension_via','first_ascended_by','opened_by') or p_note is null or length(btrim(p_note)) not between 10 and 1200 then raise exception 'invalid relationship or evidence';end if;
 select e.kind into v_from_kind from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=p_from;
 select e.kind into v_to_kind from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=p_to;
 if v_from_kind is null or v_to_kind is null then raise exception 'unknown canonical endpoint';end if;
 if p_type='access_via' and v_to_kind not in ('trail','ferrata','trekking','itinerary') then raise exception 'access must reference a route';end if;
 if p_type='located_in' and v_to_kind not in ('municipality','settlement') then raise exception 'location must reference a settlement';end if;
 if p_type='serves' and v_from_kind not in ('refuge','bivouac','gym','cai') then raise exception 'invalid service origin';end if;
 if p_type='born_in' and (v_from_kind<>'person' or v_to_kind not in ('municipality','settlement')) then raise exception 'birthplace requires person and place';end if;
 if p_type='participant_in' and (v_from_kind<>'person' or v_to_kind<>'first_ascent') then raise exception 'participant requires person and ascent event';end if;
 if p_type='ascension_of' and (v_from_kind<>'first_ascent' or v_to_kind<>'summit') then raise exception 'ascent requires event and summit';end if;
 if p_type='ascension_via' and (v_from_kind<>'first_ascent' or v_to_kind not in ('climbing_route','ferrata','trail','trekking','itinerary')) then raise exception 'ascent requires event and documented route';end if;
 if p_type='first_ascended_by' and (v_from_kind not in ('summit','climbing_route','itinerary') or v_to_kind<>'person') then raise exception 'first ascended by requires summit or climbing route and person';end if;
 if p_type='opened_by' and (v_from_kind not in ('climbing_route','ferrata','itinerary') or v_to_kind<>'person') then raise exception 'opened by requires route and person';end if;
 if p_type='related_to' and p_from>p_to then v_tmp:=p_from;p_from:=p_to;p_to:=v_tmp;end if;
 insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence)
 values(p_from,p_to,p_type,jsonb_build_object('method','manual_admin_candidate','actor_id',auth.uid(),'created_at',now(),'note',btrim(p_note),'publication_state','candidate'))
 on conflict do nothing;
 get diagnostics v_added=row_count;return v_added=1;
end;$function$
;
create or replace function cima_cms_private.itinerary_intake_detail(p_source uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if not cima_atlas_v2_private.itinerary_track_ok(p_source) then return null;end if;
 return (select jsonb_build_object('source_id',i.source_id,'entity_id',e.entity_id,'atlas_id',e.atlas_id,'external_id',s.external_id,'display_name',i.display_name,'activities',i.activities,'facts',i.facts,'match_evidence',i.match_evidence,'rights',s.rights,'rights_status',s.rights_status,'source_url',s.source_url,'source_sha256',s.content_sha256,'storage_key',a.storage_key,'stored_sha256',a.metadata->>'stored_sha256','review_state',i.review_state,'head',coalesce(h.revision_no,0),'patch',coalesce((select jsonb_object_agg(substring(key from 6),value) from jsonb_each(cima_cms_private.atlas_v2_revision_fields(h.id)) where key in ('fact:title','fact:description','fact:approach','fact:descent','fact:editorial_note') and jsonb_typeof(value)='string'),'{}'::jsonb),'history',coalesce((select jsonb_agg(jsonb_build_object('revision_no',r.revision_no,'created_at',r.created_at) order by r.revision_no desc) from (select revision_no,created_at from cima_cms_private.revisions where kind='itinerary' and atlas_id=e.atlas_id order by revision_no desc limit 50) r),'[]'::jsonb))
 from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.source_documents s using(source_id) join cima_atlas_v2_private.assets a on a.asset_id=i.track_asset_id join public.cima_atlas_entities e on e.entity_id=i.source_id and e.kind='itinerary'
 left join cima_cms_private.entries en on en.kind=e.kind and en.atlas_id=e.atlas_id left join cima_cms_private.revisions h on h.id=en.revision_id where i.source_id=p_source);
end;$$;
create or replace function cima_cms_private.itinerary_intake_save(p_source uuid,p_expected integer,p_patch jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v_atlas text;v_head uuid;v_no integer;v_fields jsonb;v_legacy jsonb;v_result record;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_patch is null or jsonb_typeof(p_patch)<>'object' or octet_length(p_patch::text)>65536 then raise exception 'invalid revision';end if;
 if exists(select 1 from jsonb_each(p_patch) x where x.key not in ('title','description','approach','descent','editorial_note') or jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>case when x.key='title' then 280 when x.key='editorial_note' then 2000 else 16000 end or (x.key='title' and length(btrim(x.value#>>'{}'))=0)) then raise exception 'invalid field';end if;
 select atlas_id into v_atlas from public.cima_atlas_entities where entity_id=p_source and kind='itinerary' and publication_state='draft';
 if v_atlas is null or not cima_atlas_v2_private.itinerary_track_ok(p_source) then raise exception 'verified private itinerary required';end if;
 perform pg_advisory_xact_lock(hashtextextended('itinerary:'||v_atlas,5491));
 select r.id,r.revision_no,r.content into v_head,v_no,v_legacy from cima_cms_private.entries en join cima_cms_private.revisions r on r.id=en.revision_id where en.kind='itinerary' and en.atlas_id=v_atlas;
 if coalesce(v_no,0)<>p_expected then raise exception 'revision conflict' using errcode='40001';end if;
 v_fields:= (cima_cms_private.atlas_v2_revision_fields(v_head)-array['fact:title','fact:description','fact:approach','fact:descent','fact:editorial_note'])||coalesce((select jsonb_object_agg('fact:'||key,value) from jsonb_each(p_patch)),'{}'::jsonb);
 select * into v_result from cima_cms_private.atlas_v2_fields_save('itinerary',v_atlas,v_head,coalesce(v_legacy,'{}'::jsonb),v_fields);
 return v_result.revision_no;
end;$$;
