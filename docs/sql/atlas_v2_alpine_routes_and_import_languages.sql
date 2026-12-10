-- Canonical alpine routes are NOT climbing-crag routes. Draft-only until a
-- dedicated CMS/public adapter and quality gate are implemented.
alter table public.cima_atlas_entities drop constraint cima_atlas_entities_kind_check;
alter table public.cima_atlas_entities add constraint cima_atlas_entities_kind_check check(kind in (
 'trail','itinerary','summit','ferrata','refuge','bivouac','settlement','municipality','climbing_crag','climbing_sector','climbing_route','gym','cai','lake','pass','trekking','person','first_ascent','alpine_route','ski_tour'));
alter table public.cima_atlas_entities add constraint atlas_v2_alpine_route_private_rollout check(kind not in ('alpine_route','ski_tour') or publication_state='draft');
alter table cima_cms_private.targets drop constraint targets_kind_check;
alter table cima_cms_private.targets add constraint targets_kind_check check(kind in (
 'cai','gym','trail','route','itinerary','trekking','ferrata','summit','refuge','bivouac','settlement','municipality','lake','pass','person','first_ascent','climbing_crag','climbing_sector','climbing_route','park','waterfall','water_point','viewpoint','valley','alpine_route','ski_tour'));
insert into cima_atlas_v2_private.editable_field_registry(kind,field_key,field_path,label,value_type,max_length,field_group) values
 ('alpine_route','title',array['name'],'Titolo','text',280,'Anagrafica'),
 ('alpine_route','description',array['description'],'Descrizione','text',16000,'Sezioni testuali'),
 ('alpine_route','approach',array['approach'],'Avvicinamento','text',16000,'Sezioni testuali'),
 ('alpine_route','ascent',array['ascent'],'Salita','text',16000,'Sezioni testuali'),
 ('alpine_route','descent',array['descent'],'Rientro','text',16000,'Sezioni testuali'),
 ('alpine_route','gear',array['gear'],'Materiale','text',16000,'Sezioni testuali'),
 ('alpine_route','history',array['history'],'Storia','text',16000,'Sezioni testuali'),
 ('ski_tour','title',array['name'],'Titolo','text',280,'Anagrafica'),
 ('ski_tour','description',array['description'],'Descrizione','text',16000,'Sezioni testuali'),
 ('ski_tour','approach',array['approach'],'Avvicinamento','text',16000,'Sezioni testuali'),
 ('ski_tour','ascent',array['ascent'],'Salita','text',16000,'Sezioni testuali'),
 ('ski_tour','descent',array['descent'],'Discesa con gli sci','text',16000,'Sezioni testuali'),
 ('ski_tour','gear',array['gear'],'Materiale','text',16000,'Sezioni testuali'),
 ('ski_tour','ski_grade',array['skiGradeReported'],'Difficoltà sciistica (scala originale)','text',80,'Dati tecnici'),
 ('ski_tour','exposure_grade',array['exposureGradeReported'],'Esposizione (scala originale)','text',80,'Dati tecnici'),
 ('ski_tour','orientation',array['orientationReported'],'Orientamento','text',120,'Dati tecnici') on conflict do nothing;

-- Field-level provenance. The original source stays archived, not duplicated in
-- working tables. A verified Italian translation later points to a CMS revision.
create table cima_atlas_v2_private.import_text_languages(
 item_id uuid not null references cima_atlas_v2_private.import_batch_items(item_id) on delete restrict,
 source_id uuid not null references cima_atlas_v2_private.source_documents(source_id) on delete restrict,
 field_key text not null check(field_key ~ '^[a-z][a-z0-9_]{0,59}$'),
 source_locale_index integer not null check(source_locale_index>=0),
 original_language text not null check(original_language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
 target_language text not null default 'it' check(target_language='it'),
 state text not null check(state in ('italian_available','translation_pending','translated_verified')),
 translated_revision_id uuid references cima_cms_private.revisions(id) on delete restrict,
 primary key(item_id,field_key),
 check((state='translated_verified')=(translated_revision_id is not null)),
 check((state<>'italian_available' or original_language='it') and (state<>'translation_pending' or original_language<>'it'))
);
alter table cima_atlas_v2_private.import_text_languages enable row level security;
revoke all on cima_atlas_v2_private.import_text_languages from public,anon,authenticated;

-- Typed alpine relations reuse the common registry. No vicinity edges, no
-- artificial crag hierarchy, no inference from source authorship.
create function cima_atlas_v2_private.check_alpine_route_relation() returns trigger
language plpgsql set search_path='' as $$
declare a text;b text;
begin
 select kind into a from public.cima_atlas_entities where entity_id=new.from_entity_id;
 select kind into b from public.cima_atlas_entities where entity_id=new.to_entity_id;
 if new.relation_type='destination_summit' then
  if (a is null or a not in ('alpine_route','ski_tour')) or b is distinct from 'summit' or new.evidence->>'destination_verified' is distinct from 'true'
   then raise exception 'alpine destination requires documented summit and verified destination';end if;
 elsif a in ('alpine_route','ski_tour') or b in ('alpine_route','ski_tour') then
  if new.relation_type in ('part_of','near','nearby','nearby_settlement','located_in','first_ascended_by','opened_by')
   then raise exception 'use autonomous alpine route, explicit ascent event and no nearby settlement relation';end if;
  if new.relation_type='ascension_via' and (a is distinct from 'first_ascent' or (b is null or b not in ('alpine_route','ski_tour')))
   then raise exception 'ascent event must reference the alpine route';end if;
 end if;
 return new;
end $$;
revoke all on function cima_atlas_v2_private.check_alpine_route_relation() from public,anon,authenticated;
create trigger check_alpine_route_relation before insert or update on cima_atlas_v2_private.entity_relations for each row execute function cima_atlas_v2_private.check_alpine_route_relation();
