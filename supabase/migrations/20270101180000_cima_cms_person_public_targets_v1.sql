-- Existing public person dossiers may be edited with the canonical admin.
-- This migration does not publish entities, revisions or source documents.
create or replace function cima_cms_private.atlas_active_targets(p_keys jsonb)
 returns table(kind text, atlas_id text, display_name text, path text)
 language plpgsql stable security definer set search_path to ''
as $function$
begin
 if not cima_org_private.is_admin() then raise insufficient_privilege using message='administrator required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys)>100 then
  raise exception 'invalid target query' using errcode='22023';end if;
 return query select e.kind,e.atlas_id,e.display_name,e.path from public.cima_atlas_entities e
 join cima_cms_private.targets t using(kind,atlas_id)
 where t.active and (e.kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking','ski_tour','alpine_route','itinerary') or (e.kind='person' and e.publication_state='published'))
 and exists(select from jsonb_to_recordset(p_keys) k(kind text,id text) where (k.kind,k.id)=(e.kind,e.atlas_id));
end $function$;
