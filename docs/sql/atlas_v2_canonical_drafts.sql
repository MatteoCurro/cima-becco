-- Canonical identities shared by imported and editorial data; no second CMS or fake seed.
alter table public.cima_atlas_entities add column if not exists publication_state text not null default 'published' check(publication_state in ('draft','published'));
drop policy cima_atlas_entities_read on public.cima_atlas_entities;
create policy cima_atlas_entities_read on public.cima_atlas_entities for select to anon,authenticated using(publication_state='published');
alter table cima_atlas_v2_private.entity_data
 add column if not exists origin text not null default 'seed',
 add column if not exists authored_by uuid references auth.users(id) on delete set null,
 add column if not exists authored_at timestamptz;
alter table cima_atlas_v2_private.entity_data alter column run_id drop not null, alter column source_path drop not null,alter column source_blob_sha drop not null,alter column source_pointer drop not null;
alter table cima_atlas_v2_private.entity_data add constraint atlas_v2_origin_provenance check(
 (origin='seed' and run_id is not null and source_path is not null and source_blob_sha is not null and source_pointer is not null and authored_at is null)
 or (origin='manual' and run_id is null and source_path is null and source_blob_sha is null and source_pointer is null and authored_at is not null));
alter table cima_cms_private.targets drop constraint targets_kind_check;
alter table cima_cms_private.targets add constraint targets_kind_check check(kind in ('cai','gym','trail','route','trekking','ferrata','summit','refuge','bivouac','settlement','municipality','lake','pass','person','first_ascent','climbing_crag','climbing_sector','climbing_route','park','waterfall','water_point','viewpoint','valley'));
create or replace function cima_cms_private.block_draft_publication() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.cima_atlas_entities e where e.kind=new.kind and e.atlas_id=new.atlas_id and e.publication_state='draft') then raise exception 'draft entity cannot be published by legacy description publisher' using errcode='23514';end if;
 return new;
end;$$;
revoke all on function cima_cms_private.block_draft_publication() from public,anon,authenticated;
create trigger block_draft_publication before insert or update on cima_cms_private.description_publication for each row execute function cima_cms_private.block_draft_publication();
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
    'source',jsonb_build_object('origin',d.origin,'authored_at',d.authored_at,'path',d.source_path,'blob_sha',d.source_blob_sha,'pointer',d.source_pointer,'commit',r.source_commit,'content_md5',d.content_md5),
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
CREATE OR REPLACE FUNCTION cima_cms_private.atlas_v2_catalog_page(p_kinds text[], p_term text, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_kinds is null or cardinality(p_kinds) not between 1 and 16 or p_offset is null or p_offset<0 or p_offset>1000000 or length(coalesce(p_term,''))>100 then raise exception 'invalid filter';end if;
 return (with matching as (
 select e.entity_id,e.kind,e.atlas_id,e.display_name,e.path,e.publication_state,
 coalesce(d.payload->>'region',d.payload#>>'{administrativeHierarchy,region}',d.payload#>>'{facts,regionReported,value}') as territory,
 (select count(*) from cima_atlas_v2_private.entity_relations r where r.to_entity_id=e.entity_id and r.relation_type='part_of') as children
 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where e.kind=any(p_kinds) and (coalesce(btrim(p_term),'')='' or strpos(lower(concat_ws(' ',e.display_name,e.atlas_id,d.payload->>'city',d.payload->>'region',d.payload#>>'{facts,regionReported,value}',d.payload#>>'{administrativeHierarchy,region}')),lower(btrim(p_term)))>0)
 ), paged as (select * from matching order by display_name,entity_id limit 30 offset p_offset)
 select jsonb_build_object('total',(select count(*) from matching),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)));
end;$function$
;
CREATE OR REPLACE FUNCTION cima_cms_private.seed_generic_editorial_targets()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n bigint;
begin
 insert into cima_cms_private.targets(kind,atlas_id)
 select kind,atlas_id from public.cima_atlas_entities where publication_state='published' and kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
 on conflict(kind,atlas_id) do nothing;
 get diagnostics n=row_count;return n;
end $function$
;
CREATE OR REPLACE FUNCTION cima_cms_public_read.atlas_published_note(p_path text)
 RETURNS TABLE(description text, description_v1 jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select r.content->>'description',r.content->'description_v1'
 from public.cima_atlas_entities e
 join cima_cms_private.targets t using(kind,atlas_id)
 join cima_cms_private.description_publication p using(kind,atlas_id)
 join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id)
 where e.publication_state='published' and e.path=p_path and t.active and e.kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
 and jsonb_typeof(r.content->'description')='string'
 and length(btrim(r.content->>'description')) between 1 and 2000;
$function$
;
CREATE OR REPLACE FUNCTION cima_cms_private.validate_content(p_kind text, p_content jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare v_key text; v_value jsonb; v_text text; v_max int;
begin
  if p_content is null or jsonb_typeof(p_content)<>'object' or pg_column_size(p_content)>16384 then
    raise exception 'expected bounded content object' using errcode='22023';
  end if;
  for v_key,v_value in select * from jsonb_each(p_content) loop
    if v_key='description_v1' then
      if p_kind not in ('gym','cai','refuge','bivouac','trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking','person','first_ascent')
        or jsonb_typeof(v_value) is distinct from 'object'
        or jsonb_typeof(p_content->'description') is distinct from 'string'
        or cima_cms_private.validate_board_body_v1(v_value) is distinct from btrim(p_content->>'description',E' \r\t\n')
        or length(btrim(p_content->>'description',E' \r\t\n')) not between 1 and 2000 then
        raise exception 'invalid CMS rich description' using errcode='22023';
      end if;
      continue;
    end if;
    v_max:=case when v_key='description' then 2000
      when v_key='opening_hours_note' and p_kind='gym' then 1500
      when v_key='website_url' and p_kind in ('gym','cai','refuge','bivouac') then 1000
      when v_key='contact_email' and p_kind in ('gym','cai') then 254
      when v_key='contact_phone' and p_kind in ('gym','cai') then 40 else 0 end;
    if v_max=0 or jsonb_typeof(v_value) not in ('string','null') then
      raise exception 'unsupported CMS field/value: %',v_key using errcode='22023';
    end if;
    if jsonb_typeof(v_value)='null' then continue; end if;
    v_text:=v_value #>> '{}';
    if length(btrim(v_text)) not between 1 and v_max
      or (v_key='website_url' and v_text !~ '^https://[^[:space:]@]+$')
      or (v_key='website_url' and p_kind in ('refuge','bivouac') and
          (v_text !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?([/?#][^[:space:]@]*)?$' or position(chr(92) in v_text)>0))
      or (v_key='contact_email' and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+$')
      or (v_key='contact_phone' and v_text !~ '^[+0-9(). -]{5,40}$') then
      raise exception 'invalid CMS field: %',v_key using errcode='22023';
    end if;
  end loop;
end;
$function$
;
create or replace function cima_cms_private.atlas_v2_create_draft(p_kind text,p_name text,p_parent uuid,p_note text,p_lat numeric,p_lon numeric,p_grade text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid:=gen_random_uuid();v_atlas text;v_path text;v_parent record;v_payload jsonb;v_name text:=btrim(p_name);v_root_path text;v_child_kind text;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('climbing_crag','climbing_sector','climbing_route','person','first_ascent','summit','lake','pass','settlement','municipality') or v_name is null or length(v_name) not between 1 and 280 or p_note is null or length(btrim(p_note)) not between 10 and 1200 then raise exception 'invalid draft metadata';end if;
 if (p_lat is null)<>(p_lon is null) or (p_lat is not null and (p_lat not between 35 and 49 or p_lon not between 5 and 19)) then raise exception 'invalid point';end if;
 if p_kind in ('person','first_ascent') and p_lat is not null then raise exception 'link people and events to geographical entities';end if;
 if p_grade is not null and (p_kind<>'climbing_route' or length(btrim(p_grade)) not between 1 and 30) then raise exception 'invalid grade';end if;
 if p_kind in ('climbing_sector','climbing_route') then
 select e.entity_id,e.kind,e.atlas_id,e.path into v_parent from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=p_parent and e.kind in ('climbing_crag','climbing_sector');
 if not found then raise exception 'select a crag or sector parent';end if;
 v_root_path:=regexp_replace(v_parent.path,'^(/falesie/[^/]+/).*$','\1');
 if v_root_path !~ '^/falesie/[^/]+/$' then raise exception 'invalid climbing parent path';end if;
 elsif p_parent is not null then raise exception 'unexpected parent';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||coalesce(p_parent::text,'root')||':'||lower(v_name),453));
 if exists(select 1 from public.cima_atlas_entities e where e.kind=p_kind and lower(btrim(e.display_name))=lower(v_name) and (p_parent is null or exists(select 1 from cima_atlas_v2_private.entity_relations r where r.from_entity_id=e.entity_id and r.to_entity_id=p_parent and r.relation_type='part_of'))) then raise exception 'matching name already exists; review before creating duplicate';end if;
 v_atlas:='cimabecco:'||v_id::text;
 v_path:=case p_kind when 'climbing_crag' then '/falesie/draft-'||v_id||'/' when 'climbing_sector' then v_root_path||'settori/draft-'||v_id||'/' when 'climbing_route' then v_root_path||'vie/draft-'||v_id||'/' when 'person' then '/alpinisti/draft-'||v_id||'/' when 'first_ascent' then '/ascensioni/draft-'||v_id||'/' when 'summit' then '/cime/draft-'||v_id||'/' when 'lake' then '/laghi/draft-'||v_id||'/' when 'pass' then '/passi/draft-'||v_id||'/' when 'settlement' then '/paesi/draft-'||v_id||'/' else '/comuni/draft-'||v_id||'/' end;
 v_child_kind:=case p_kind when 'climbing_crag' then 'site' when 'climbing_sector' then 'sector' when 'climbing_route' then 'route' else p_kind end;
 v_payload:=jsonb_build_object('id',v_atlas,'name',v_name,'kind',v_child_kind,'editorialEvidence',btrim(p_note),'source','manual');
 if p_parent is not null then v_payload:=v_payload||jsonb_build_object('parentId',v_parent.atlas_id);end if;
 if p_lat is not null then v_payload:=v_payload||jsonb_build_object('lat',p_lat,'lon',p_lon,'point',jsonb_build_object('lat',p_lat,'lon',p_lon));end if;
 if p_grade is not null then v_payload:=v_payload||jsonb_build_object('gradeReported',btrim(p_grade));end if;
 insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state) values(v_id,p_kind,v_atlas,v_name,v_path,'draft');
 insert into cima_atlas_v2_private.entity_data(entity_id,payload,content_md5,origin,authored_by,authored_at) values(v_id,v_payload,md5(v_payload::text),'manual',auth.uid(),now());
 insert into cima_cms_private.targets(kind,atlas_id) values(p_kind,v_atlas);
 if p_parent is not null then insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(v_id,p_parent,'part_of',jsonb_build_object('method','manual_admin_candidate','actor_id',auth.uid(),'created_at',now(),'note',btrim(p_note),'publication_state','candidate'));end if;
 return jsonb_build_object('entity_id',v_id,'kind',p_kind,'atlas_id',v_atlas,'display_name',v_name,'path',v_path,'publication_state','draft');
end;$$;
create or replace function cima_cms_private.atlas_v2_draft_page(p_term text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_offset is null or p_offset<0 or p_offset>1000000 or length(coalesce(p_term,''))>100 then raise exception 'invalid filter';end if;
 return (with matching as (select entity_id,kind,atlas_id,display_name,path,publication_state from public.cima_atlas_entities where publication_state='draft' and (coalesce(btrim(p_term),'')='' or strpos(lower(concat_ws(' ',display_name,atlas_id,kind)),lower(btrim(p_term)))>0)), paged as(select * from matching order by display_name,entity_id limit 30 offset p_offset) select jsonb_build_object('total',(select count(*) from matching),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)));
end;$$;
create or replace function cima_cms_private.atlas_v2_draft_target(p_entity uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('kind',kind,'atlas_id',atlas_id,'display_name',display_name,'path',path,'slug','','active',true,'publication_state','draft') from public.cima_atlas_entities where entity_id=p_entity and publication_state='draft');
end;$$;
create or replace function public.cima_atlas_v2_create_draft(p_kind text,p_name text,p_parent uuid,p_note text,p_lat numeric,p_lon numeric,p_grade text) returns jsonb language sql set search_path='' as $$select cima_cms_private.atlas_v2_create_draft(p_kind,p_name,p_parent,p_note,p_lat,p_lon,p_grade)$$;
create or replace function public.cima_atlas_v2_draft_page(p_term text,p_offset integer) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_draft_page(p_term,p_offset)$$;
create or replace function public.cima_atlas_v2_draft_target(p_entity uuid) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_draft_target(p_entity)$$;
revoke all on function cima_cms_private.atlas_v2_create_draft(text,text,uuid,text,numeric,numeric,text),cima_cms_private.atlas_v2_draft_page(text,integer),cima_cms_private.atlas_v2_draft_target(uuid),public.cima_atlas_v2_create_draft(text,text,uuid,text,numeric,numeric,text),public.cima_atlas_v2_draft_page(text,integer),public.cima_atlas_v2_draft_target(uuid) from public,anon;
grant execute on function cima_cms_private.atlas_v2_create_draft(text,text,uuid,text,numeric,numeric,text),cima_cms_private.atlas_v2_draft_page(text,integer),cima_cms_private.atlas_v2_draft_target(uuid),public.cima_atlas_v2_create_draft(text,text,uuid,text,numeric,numeric,text),public.cima_atlas_v2_draft_page(text,integer),public.cima_atlas_v2_draft_target(uuid) to authenticated;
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
 if p_type='access_via' and v_to_kind not in ('trail','ferrata','trekking') then raise exception 'access must reference a route';end if;
 if p_type='located_in' and v_to_kind not in ('municipality','settlement') then raise exception 'location must reference a settlement';end if;
 if p_type='serves' and v_from_kind not in ('refuge','bivouac','gym','cai') then raise exception 'invalid service origin';end if;
 if p_type='born_in' and (v_from_kind<>'person' or v_to_kind not in ('municipality','settlement')) then raise exception 'birthplace requires person and place';end if;
 if p_type='participant_in' and (v_from_kind<>'person' or v_to_kind<>'first_ascent') then raise exception 'participant requires person and ascent event';end if;
 if p_type='ascension_of' and (v_from_kind<>'first_ascent' or v_to_kind<>'summit') then raise exception 'ascent requires event and summit';end if;
 if p_type='ascension_via' and (v_from_kind<>'first_ascent' or v_to_kind not in ('climbing_route','ferrata','trail','trekking')) then raise exception 'ascent requires event and documented route';end if;
 if p_type='first_ascended_by' and (v_from_kind not in ('summit','climbing_route') or v_to_kind<>'person') then raise exception 'first ascended by requires summit or climbing route and person';end if;
 if p_type='opened_by' and (v_from_kind not in ('climbing_route','ferrata') or v_to_kind<>'person') then raise exception 'opened by requires route and person';end if;
 if p_type='related_to' and p_from>p_to then v_tmp:=p_from;p_from:=p_to;p_to:=v_tmp;end if;
 insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence)
 values(p_from,p_to,p_type,jsonb_build_object('method','manual_admin_candidate','actor_id',auth.uid(),'created_at',now(),'note',btrim(p_note),'publication_state','candidate'))
 on conflict do nothing;
 get diagnostics v_added=row_count;return v_added=1;
end;$function$
;
insert into cima_atlas_v2_private.editable_field_registry(kind,field_key,field_path,label,value_type,max_length,field_group) values
 ('person','name',array['name'],'Nome','text',280,'Anagrafica'),
 ('person','birthDateReported',array['birthDateReported'],'Nascita (data riportata)','text',80,'Anagrafica'),
 ('person','deathDateReported',array['deathDateReported'],'Morte (data riportata)','text',80,'Anagrafica'),
 ('person','nationality',array['nationality'],'Nazionalità riportata','text',180,'Anagrafica'),
 ('first_ascent','name',array['name'],'Titolo evento','text',280,'Anagrafica'),
 ('first_ascent','dateReported',array['dateReported'],'Data o periodo documentato','text',120,'Anagrafica'),
 ('first_ascent','datePrecision',array['datePrecision'],'Precisione data (giorno, anno, intervallo, incerta)','text',80,'Anagrafica'),
 ('first_ascent','historicalSource',array['historicalSource'],'Riferimento storico','text',1200,'Provenienza e dati legacy')
 on conflict do nothing;
