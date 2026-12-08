-- Structured candidate overrides attached to the existing editorial revision chain.
-- Source payloads, legacy publication content and legacy writer remain unchanged.
create table if not exists cima_atlas_v2_private.revision_fields(
 revision_id uuid primary key references cima_cms_private.revisions(id) on delete restrict,
 fields jsonb not null check(jsonb_typeof(fields)='object' and octet_length(fields::text)<=65536)
);
alter table cima_atlas_v2_private.revision_fields enable row level security;
revoke all on cima_atlas_v2_private.revision_fields from public,anon,authenticated;
create table if not exists cima_atlas_v2_private.editable_field_registry(
 kind text not null, field_key text not null, field_path text[] not null,
 label text not null, value_type text not null check(value_type in ('text','number','boolean')),
 min_value numeric, max_value numeric, max_length integer not null default 200,
 primary key(kind,field_key,field_path)
);
alter table cima_atlas_v2_private.editable_field_registry enable row level security;
revoke all on cima_atlas_v2_private.editable_field_registry from public,anon,authenticated;
insert into cima_atlas_v2_private.editable_field_registry(kind,field_key,field_path,label,value_type,min_value,max_value,max_length)
values
 ('trail','difficulty',array['caiDifficulty'],'Difficoltà CAI','text',null,null,40),
 ('trail','reference',array['trailRef'],'Numero / sigla sentiero','text',null,null,80),
 ('trail','surface',array['surface'],'Fondo','text',null,null,200),
 ('trail','operator',array['operator'],'Gestore','text',null,null,200),
 ('bivouac','capacity',array['capacity'],'Posti','number',0,2000,200),
 ('bivouac','elevation',array['elevationM'],'Quota (m)','number',-100,6000,200),
 ('refuge','elevation',array['elevationM'],'Quota (m)','number',-100,6000,200),
 ('bivouac','access',array['access'],'Accesso','text',null,null,2000),
 ('bivouac','fee',array['fee'],'Tariffa','text',null,null,200),
 ('bivouac','operator',array['operator'],'Gestore','text',null,null,200),
 ('gym','address',array['address'],'Indirizzo','text',null,null,300),
 ('gym','city',array['city'],'Comune (testo fonte)','text',null,null,200),
 ('gym','region',array['region'],'Regione (testo fonte)','text',null,null,100),
 ('climbing_route','grade',array['gradeReported'],'Grado originale','text',null,null,40),
 ('climbing_route','gradeSystem',array['gradeSystemReported'],'Scala del grado','text',null,null,80),
 ('climbing_route','length',array['lengthReportedM'],'Lunghezza (m)','number',2,2000,200),
 ('climbing_route','bolts',array['boltsCountReported'],'Spit dichiarati','number',0,200,200),
 ('climbing_route','pitches',array['pitchesReported'],'Tiri dichiarati','number',1,80,200),
 ('climbing_crag','rock',array['rockTypeReported'],'Roccia','text',null,null,80),
 ('climbing_sector','rock',array['rockTypeReported'],'Roccia','text',null,null,80),
 ('climbing_crag','bolting',array['boltingTypeReported'],'Chiodatura','text',null,null,80),
 ('climbing_sector','bolting',array['boltingTypeReported'],'Chiodatura','text',null,null,80),
 ('climbing_crag','orientation',array['orientationReported'],'Orientamento','text',null,null,80),
 ('climbing_sector','orientation',array['orientationReported'],'Orientamento','text',null,null,80),
 ('climbing_crag','access',array['accessReported'],'Accesso','text',null,null,180),
 ('climbing_sector','access',array['accessReported'],'Accesso','text',null,null,180)
on conflict do nothing;
insert into cima_atlas_v2_private.section_registry(kind,section_key,field_path,label,position) values
 ('ferrata','summary',array['shortSummary'],'Sommario',5),
 ('climbing_crag','approach',array['approachNotes'],'Avvicinamento',20),
 ('climbing_sector','approach',array['approachNotes'],'Avvicinamento',20),
 ('climbing_crag','parking',array['parkingNotes'],'Parcheggio',25),
 ('climbing_sector','parking',array['parkingNotes'],'Parcheggio',25),
 ('climbing_route','routeDescription',array['routeDescription'],'Relazione della via',30),
 ('climbing_crag','topoNotes',array['topoNotes'],'Note topo',40),
 ('climbing_sector','topoNotes',array['topoNotes'],'Note topo',40),
 ('climbing_route','topoNotes',array['topoNotes'],'Note topo',40)
on conflict do nothing;
-- A registry path is stable, not an arbitrary JSON pointer from the client.
create or replace function cima_cms_private.atlas_v2_field_specs(p_kind text,p_atlas_id text)
returns table(field_key text,path text[],label text,value_type text,min_value numeric,max_value numeric,max_length integer,source_value jsonb,"position" integer)
language sql stable set search_path='' as $$
 with source as (select d.payload from cima_atlas_v2_private.entity_data d join public.cima_atlas_entities e using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id),
 specs as (
 select 'section:'||s.section_key as field_key,s.field_path,s.label,'text'::text as value_type,null::numeric as min_value,null::numeric as max_value,12000 as max_length,s.position
 from cima_atlas_v2_private.section_registry s where s.kind=p_kind and s.section_key<>'description'
 union all
 select 'fact:'||f.field_key,f.field_path,f.label,f.value_type,f.min_value,f.max_value,f.max_length,100 from cima_atlas_v2_private.editable_field_registry f where f.kind=p_kind
 ), eligible as (
 select s.*, source.payload#>s.field_path as source_value,
 row_number() over(partition by s.field_key order by (jsonb_typeof(source.payload#>s.field_path) not in ('null')) desc nulls last,
 case when cardinality(s.field_path)>1 and jsonb_typeof(source.payload#>s.field_path[1:cardinality(s.field_path)-1])='object' then 0 else 1 end,s.field_path) as rank
 from specs s cross join source
 where (cardinality(s.field_path)=1 or jsonb_typeof(source.payload#>s.field_path[1:cardinality(s.field_path)-1])='object')
 and (source.payload#>s.field_path is null or jsonb_typeof(source.payload#>s.field_path)='null' or jsonb_typeof(source.payload#>s.field_path)=case s.value_type when 'text' then 'string' else s.value_type end)
 )
 select field_key,field_path,label,value_type,min_value,max_value,max_length,source_value,position from eligible where rank=1 order by position,label
$$;
-- Inheritance follows the existing restoration pointer, or the normal parent.
-- No trigger or changes to the legacy writer are needed.
create or replace function cima_cms_private.atlas_v2_revision_fields(p_revision uuid)
returns jsonb language sql stable set search_path='' as $$
 with recursive chain(id,depth) as (select p_revision,0 where p_revision is not null union all
 select coalesce(r.restored_from_id,r.parent_revision_id),c.depth+1 from chain c join cima_cms_private.revisions r on r.id=c.id
 where coalesce(r.restored_from_id,r.parent_revision_id) is not null and not exists(select 1 from cima_atlas_v2_private.revision_fields f where f.revision_id=c.id))
 select coalesce((select f.fields from chain c join cima_atlas_v2_private.revision_fields f on f.revision_id=c.id order by c.depth limit 1),'{}'::jsonb)
$$;
create or replace function cima_cms_private.atlas_v2_fields_read(p_kind text,p_atlas_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if not exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id) then return null;end if;
 return jsonb_build_object('specs',coalesce((select jsonb_agg(to_jsonb(s)) from cima_cms_private.atlas_v2_field_specs(p_kind,p_atlas_id) s),'[]'::jsonb),
 'snapshots',coalesce((select jsonb_object_agg(q.id::text,cima_cms_private.atlas_v2_revision_fields(q.id)) from (select r.id from cima_cms_private.revisions r where r.kind=p_kind and r.atlas_id=p_atlas_id order by revision_no desc limit 200) q),'{}'::jsonb));
end;$$;
create or replace function cima_cms_private.atlas_v2_fields_save(p_kind text,p_atlas_id text,p_expected uuid,p_content jsonb,p_fields jsonb)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare v_key text;v_value jsonb;v_spec record;v_result record;
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_fields is null or jsonb_typeof(p_fields)<>'object' or octet_length(p_fields::text)>65536 then raise exception 'invalid fields';end if;
 if not exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id) then raise exception 'unknown candidate';end if;
 for v_key,v_value in select key,value from jsonb_each(p_fields) loop
 select * into v_spec from cima_cms_private.atlas_v2_field_specs(p_kind,p_atlas_id) s where s.field_key=v_key;
 if not found then raise exception 'unknown editable field: %',v_key;end if;
 if jsonb_typeof(v_value)='null' then continue;end if;
 if v_spec.value_type='text' then
 if jsonb_typeof(v_value)<>'string' or length(btrim(v_value#>>'{}')) not between 1 and v_spec.max_length then raise exception 'invalid text field: %',v_key;end if;
 elsif v_spec.value_type='number' then
 if jsonb_typeof(v_value)<>'number' or (v_value::text)::numeric not between v_spec.min_value and v_spec.max_value or trunc((v_value::text)::numeric)<>(v_value::text)::numeric then raise exception 'invalid number field: %',v_key;end if;
 elsif jsonb_typeof(v_value)<>'boolean' then raise exception 'invalid boolean field: %',v_key;end if;
 end loop;
 select * into v_result from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected,p_content,null);
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_result.revision_id,p_fields);
 return query select v_result.kind,v_result.atlas_id,v_result.revision_id,v_result.revision_no,v_result.content,v_result.updated_at;
end;$$;
create or replace function public.cima_atlas_v2_fields_read(p_kind text,p_atlas_id text) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_fields_read(p_kind,p_atlas_id)$$;
create or replace function public.cima_atlas_v2_fields_save(p_kind text,p_atlas_id text,p_expected uuid,p_content jsonb,p_fields jsonb)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz) language sql set search_path='' as $$select * from cima_cms_private.atlas_v2_fields_save(p_kind,p_atlas_id,p_expected,p_content,p_fields)$$;
revoke all on function cima_cms_private.atlas_v2_field_specs(text,text),cima_cms_private.atlas_v2_revision_fields(uuid) from public,anon,authenticated;
revoke all on function cima_cms_private.atlas_v2_fields_read(text,text),cima_cms_private.atlas_v2_fields_save(text,text,uuid,jsonb,jsonb),public.cima_atlas_v2_fields_read(text,text),public.cima_atlas_v2_fields_save(text,text,uuid,jsonb,jsonb) from public,anon;
grant execute on function cima_cms_private.atlas_v2_fields_read(text,text),cima_cms_private.atlas_v2_fields_save(text,text,uuid,jsonb,jsonb),public.cima_atlas_v2_fields_read(text,text),public.cima_atlas_v2_fields_save(text,text,uuid,jsonb,jsonb) to authenticated;
