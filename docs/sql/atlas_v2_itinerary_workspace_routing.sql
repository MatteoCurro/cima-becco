-- Itineraries use their source-aware editor on the shared canonical revisions.
CREATE OR REPLACE FUNCTION cima_cms_private.atlas_v2_draft_page(p_term text, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_offset is null or p_offset<0 or p_offset>1000000 or length(coalesce(p_term,''))>100 then raise exception 'invalid filter';end if;
 return (with matching as (select entity_id,kind,atlas_id,display_name,path,publication_state from public.cima_atlas_entities where publication_state='draft' and kind<>'itinerary' and (coalesce(btrim(p_term),'')='' or strpos(lower(concat_ws(' ',display_name,atlas_id,kind)),lower(btrim(p_term)))>0)), paged as(select * from matching order by display_name,entity_id limit 30 offset p_offset) select jsonb_build_object('total',(select count(*) from matching),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)));
end;$function$
;
CREATE OR REPLACE FUNCTION cima_cms_private.atlas_v2_draft_target(p_entity uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 return (select jsonb_build_object('kind',kind,'atlas_id',atlas_id,'display_name',display_name,'path',path,'slug','','active',true,'publication_state','draft') from public.cima_atlas_entities where entity_id=p_entity and publication_state='draft' and kind<>'itinerary');
end;$function$
;
