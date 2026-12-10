-- Preserve cumulative reconstruction of the new verified C2C identities.
-- The old GeoNames and manual climbing contracts are unchanged.
do $$
declare def text; old text:='WHEN d.origin = ''manual''::text AND (e.kind = ANY (ARRAY[''climbing_crag''::text, ''climbing_sector''::text, ''climbing_route''::text])) THEN ''draft''::text';
begin
 select pg_get_viewdef('cima_atlas_v2_private.publication_queue_effective_v1'::regclass,true) into def;
 if position(old in def)=0 then raise exception 'unexpected publisher view';end if;
 def:=replace(def,old,old||E'\n WHEN d.origin = ''external''::text AND e.kind = ''summit''::text AND e.atlas_id ~ ''^c2c:waypoint:[1-9][0-9]*$'' AND EXISTS (SELECT 1 FROM cima_atlas_v2_private.import_batch_items i JOIN cima_atlas_v2_private.import_batches b USING (import_batch_id) WHERE i.canonical_entity_id=e.entity_id AND i.decision=''create_draft'' AND b.state=''sealed'' AND b.mapping_version=''summit-full-catalog-crosswalk-v1'') THEN ''draft''::text');
 execute 'create or replace view cima_atlas_v2_private.publication_queue_effective_v1 as '||def;
end $$;
