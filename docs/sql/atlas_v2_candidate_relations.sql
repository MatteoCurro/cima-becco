-- Candidate only. Admin authorization on every entry point.
create or replace function cima_cms_private.atlas_v2_relation_page(p_entity uuid,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'invalid offset';end if;
 return jsonb_build_object('total',(select count(*) from cima_atlas_v2_private.entity_relations where from_entity_id=p_entity or to_entity_id=p_entity),'rows',coalesce((select jsonb_agg(to_jsonb(q)) from (
 select e.entity_id,e.kind,e.atlas_id,e.display_name,e.path,l.relation_type,l.direction,l.evidence
 from (select to_entity_id other_id,relation_type,'out' direction,evidence from cima_atlas_v2_private.entity_relations where from_entity_id=p_entity
 union all select from_entity_id,relation_type,'in',evidence from cima_atlas_v2_private.entity_relations where to_entity_id=p_entity) l
 join public.cima_atlas_entities e on e.entity_id=l.other_id
 order by e.display_name,e.entity_id,l.relation_type,l.direction offset p_offset limit 50) q),'[]'::jsonb));
end;$$;
create or replace function cima_cms_private.atlas_v2_relation_search(p_entity uuid,p_term text,p_kind text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_term is null or length(btrim(p_term)) not between 2 and 100 then raise exception 'invalid search';end if;
 return coalesce((select jsonb_agg(to_jsonb(q)) from (
 select e.entity_id,e.kind,e.atlas_id,e.display_name,e.path from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id)
 where e.entity_id<>p_entity and (p_kind is null or e.kind=p_kind)
 and (strpos(lower(e.display_name),lower(btrim(p_term)))>0 or e.atlas_id=btrim(p_term))
 order by e.display_name,e.entity_id limit 30) q),'[]'::jsonb);
end;$$;
create or replace function cima_cms_private.atlas_v2_relation_add(p_from uuid,p_to uuid,p_type text,p_note text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_from_kind text;v_to_kind text;v_tmp uuid;v_added integer;
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from=p_to or p_type is null or p_type not in ('related_to','access_via','located_in','serves') or p_note is null or length(btrim(p_note)) not between 10 and 1200 then raise exception 'invalid relationship or evidence';end if;
 select e.kind into v_from_kind from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=p_from;
 select e.kind into v_to_kind from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=p_to;
 if v_from_kind is null or v_to_kind is null then raise exception 'unknown canonical endpoint';end if;
 if p_type='access_via' and v_to_kind not in ('trail','ferrata','trekking') then raise exception 'access must reference a route';end if;
 if p_type='located_in' and v_to_kind not in ('municipality','settlement') then raise exception 'location must reference a settlement';end if;
 if p_type='serves' and v_from_kind not in ('refuge','bivouac','gym','cai') then raise exception 'invalid service origin';end if;
 if p_type='related_to' and p_from>p_to then v_tmp:=p_from;p_from:=p_to;p_to:=v_tmp;end if;
 insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence)
 values(p_from,p_to,p_type,jsonb_build_object('method','manual_admin_candidate','actor_id',auth.uid(),'created_at',now(),'note',btrim(p_note),'publication_state','candidate'))
 on conflict do nothing;
 get diagnostics v_added=row_count;return v_added=1;
end;$$;
create or replace function public.cima_atlas_v2_relation_page(p_entity uuid,p_offset integer) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_relation_page(p_entity,p_offset)$$;
create or replace function public.cima_atlas_v2_relation_search(p_entity uuid,p_term text,p_kind text) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_relation_search(p_entity,p_term,p_kind)$$;
create or replace function public.cima_atlas_v2_relation_add(p_from uuid,p_to uuid,p_type text,p_note text) returns boolean language sql set search_path='' as $$select cima_cms_private.atlas_v2_relation_add(p_from,p_to,p_type,p_note)$$;
revoke all on function cima_cms_private.atlas_v2_relation_page(uuid,integer),cima_cms_private.atlas_v2_relation_search(uuid,text,text),cima_cms_private.atlas_v2_relation_add(uuid,uuid,text,text),public.cima_atlas_v2_relation_page(uuid,integer),public.cima_atlas_v2_relation_search(uuid,text,text),public.cima_atlas_v2_relation_add(uuid,uuid,text,text) from public,anon;
grant execute on function cima_cms_private.atlas_v2_relation_page(uuid,integer),cima_cms_private.atlas_v2_relation_search(uuid,text,text),cima_cms_private.atlas_v2_relation_add(uuid,uuid,text,text),public.cima_atlas_v2_relation_page(uuid,integer),public.cima_atlas_v2_relation_search(uuid,text,text),public.cima_atlas_v2_relation_add(uuid,uuid,text,text) to authenticated;
