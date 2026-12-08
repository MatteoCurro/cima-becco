begin;
create schema if not exists cima_atlas_v2_private;
revoke all on schema cima_atlas_v2_private from public, anon, authenticated;
create table if not exists cima_atlas_v2_private.seed_runs (
  run_id uuid primary key default gen_random_uuid(),
  source_commit text not null unique check (source_commit ~ '^[0-9a-f]{40}$'),
  created_at timestamptz not null default now(),
  state text not null default 'candidate' check (state in ('candidate','validated','superseded'))
);
create table if not exists cima_atlas_v2_private.entity_data (
  entity_id uuid primary key references public.cima_atlas_entities(entity_id) on delete restrict,
  run_id uuid not null references cima_atlas_v2_private.seed_runs(run_id),
  source_path text not null check (source_path like 'public/data/%'),
  source_blob_sha text not null check (source_blob_sha ~ '^[0-9a-f]{40}$'),
  source_pointer text not null check (source_pointer like '/%'),
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  content_md5 text generated always as (md5(payload::text)) stored,
  unique(run_id,source_path,source_pointer)
);
create index if not exists atlas_v2_data_run_idx on cima_atlas_v2_private.entity_data(run_id);
create table if not exists cima_atlas_v2_private.section_registry (
  kind text not null,
  section_key text not null,
  field_path text[] not null check(cardinality(field_path)>0),
  label text not null,
  position integer not null check(position>=0),
  primary key(kind,section_key,field_path)
);
create table if not exists cima_atlas_v2_private.entity_relations (
  from_entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
  to_entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
  relation_type text not null check(length(btrim(relation_type))>0),
  evidence jsonb not null check(jsonb_typeof(evidence)='object'),
  primary key(from_entity_id,to_entity_id,relation_type),
  check(from_entity_id<>to_entity_id)
);
create index if not exists atlas_v2_relations_to_idx on cima_atlas_v2_private.entity_relations(to_entity_id,relation_type);
create table if not exists cima_atlas_v2_private.assets (
  asset_id uuid primary key default gen_random_uuid(),
  storage_key text not null unique,
  asset_kind text not null check(asset_kind in ('photo','gpx','fit','geometry','document','video','other')),
  sha256 text check(sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object')
);
create table if not exists cima_atlas_v2_private.entity_assets (
  entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
  asset_id uuid not null references cima_atlas_v2_private.assets(asset_id) on delete restrict,
  role text not null,
  position integer not null default 0,
  primary key(entity_id,asset_id,role)
);
create index if not exists atlas_v2_entity_assets_asset_idx on cima_atlas_v2_private.entity_assets(asset_id);
alter table cima_atlas_v2_private.seed_runs enable row level security;
alter table cima_atlas_v2_private.entity_data enable row level security;
alter table cima_atlas_v2_private.section_registry enable row level security;
alter table cima_atlas_v2_private.entity_relations enable row level security;
alter table cima_atlas_v2_private.assets enable row level security;
alter table cima_atlas_v2_private.entity_assets enable row level security;
revoke all on all tables in schema cima_atlas_v2_private from public,anon,authenticated;
insert into cima_atlas_v2_private.section_registry(kind,section_key,field_path,label,position) values
('ferrata','description',array['description'],'Descrizione',10),
('ferrata','approach',array['approachDescription'],'Avvicinamento',20),
('ferrata','return',array['returnDescription'],'Discesa e rientro',40),
('ferrata','planning',array['planning'],'Pianificazione',50)
on conflict do nothing;
commit;
begin;
alter table cima_atlas_v2_private.entity_data add column if not exists external_fields jsonb not null default '{}'::jsonb check (jsonb_typeof(external_fields)='object');
insert into cima_atlas_v2_private.section_registry(kind,section_key,field_path,label,position) values
('ferrata','summary',array['editorial','summary'],'Sommario',5),
('ferrata','description',array['editorial','ferrata'],'Salita / relazione',10),
('ferrata','approach',array['editorial','approach'],'Avvicinamento',20),
('ferrata','return',array['editorial','return'],'Discesa e rientro',40),
('ferrata','planning',array['editorial','planning'],'Pianificazione',50),
('trail','description',array['description'],'Descrizione',10),
('trail','approach',array['approachDescription'],'Avvicinamento',20),
('trail','return',array['returnDescription'],'Rientro',40),
('summit','description',array['description'],'Descrizione',10),
('refuge','description',array['description'],'Descrizione',10),
('bivouac','description',array['description'],'Descrizione',10),
('municipality','description',array['description'],'Descrizione',10),
('gym','description',array['description'],'Descrizione',10),
('cai','description',array['description'],'Descrizione',10)
on conflict do nothing;
commit;
