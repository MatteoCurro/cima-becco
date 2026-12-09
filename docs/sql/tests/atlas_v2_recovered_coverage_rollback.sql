begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.cima_admins limit 1),true);
set local role authenticated;
do $$
declare c jsonb; d jsonb; e jsonb; person jsonb; stage jsonb;
begin
 c:=public.cima_atlas_v2_catalog_page(array['trekking'],'',0);
 if (c->>'total')::int<>1049 then raise exception 'trekking missing';end if;
 d:=public.cima_atlas_v2_read_candidate('trekking','trekking:alta-via-dolomiti-1');
 if d is null or (d->>'relation_count')::int<9 then raise exception 'trekking hierarchy missing';end if;
 stage:=public.cima_atlas_v2_fields_read('trekking','trekking:alta-via-dolomiti-1:tappa-avd1-02');
 if not exists(select 1 from jsonb_array_elements(stage->'specs') s where s->>'field_key'='fact:reportedDistanceKm' and (s->>'source_value')::numeric=14) then raise exception 'stage fact missing';end if;
 person:=public.cima_atlas_v2_read_candidate('person','wikidata:Q982588');
 if person is null or person->>'publication_state'<>'draft' then raise exception 'person candidate missing';end if;
 if exists(select 1 from public.cima_atlas_entities where kind in ('person','first_ascent','itinerary')) then raise exception 'private entity exposed';end if;
end $$;
reset role;
rollback;