-- Keep one semantic editorial key per source path. Remove only new redundant registrations;
-- original legacy field IDs are preserved and original facts remain in the immutable source.
do $$
begin
 if exists(select 1 from cima_atlas_v2_private.revision_fields where fields ? 'fact:operatorReported') then raise exception 'operatorReported revision exists: reconcile before removing alias';end if;
end;$$;
delete from cima_atlas_v2_private.editable_field_registry where kind in ('refuge','bivouac') and field_key='operatorReported' and field_path=array['facts','operatorReported','value'];
delete from cima_atlas_v2_private.editable_field_registry where kind='bivouac' and field_key='manager' and field_path=array['operator'];
delete from cima_atlas_v2_private.editable_field_registry where kind='bivouac' and field_key='bedsTotal' and field_path=array['capacity'];
update cima_atlas_v2_private.editable_field_registry set label='Gestore dichiarato (fonte legacy)',field_group='Gestione e contatti' where kind='bivouac' and field_key='operator';
update cima_atlas_v2_private.editable_field_registry set label='Capienza dichiarata (fonte legacy)',field_group='Ricettività' where kind='bivouac' and field_key='capacity';
create or replace function cima_cms_private.atlas_v2_fields_read(p_kind text,p_atlas_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if not exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id) then return null;end if;
 return jsonb_build_object('specs',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('group',coalesce(f.field_group,'Sezioni testuali'),'unit',coalesce(f.unit,''),'step',coalesce(f.numeric_step,1),'source_url',case when cardinality(s.path)>1 then d.payload#>> (s.path[1:cardinality(s.path)-1]||array['sourceUrl']) else null end) order by s."position",s.label)
 from cima_cms_private.atlas_v2_field_specs(p_kind,p_atlas_id) s
 left join cima_atlas_v2_private.editable_field_registry f on f.kind=p_kind and 'fact:'||f.field_key=s.field_key and f.field_path=s.path
 join public.cima_atlas_entities e on e.kind=p_kind and e.atlas_id=p_atlas_id join cima_atlas_v2_private.entity_data d on d.entity_id=e.entity_id),'[]'::jsonb),
 'snapshots',coalesce((select jsonb_object_agg(q.id::text,cima_cms_private.atlas_v2_revision_fields(q.id)) from (select r.id from cima_cms_private.revisions r where r.kind=p_kind and r.atlas_id=p_atlas_id order by revision_no desc limit 200) q),'{}'::jsonb),
 'inventory',coalesce((select jsonb_agg(jsonb_build_object('path',c.field_path,'type',c.json_type,'populated',c.populated,'mapped',exists(select 1 from cima_atlas_v2_private.editable_field_registry f where f.kind=p_kind and f.field_path=c.field_path) or exists(select 1 from cima_atlas_v2_private.section_registry s where s.kind=p_kind and s.field_path=c.field_path)) order by c.field_path,c.json_type) from cima_atlas_v2_private.observed_field_catalog c where c.kind=p_kind and exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id and d.payload#>c.field_path is not null)),'[]'::jsonb));
end;$$;
