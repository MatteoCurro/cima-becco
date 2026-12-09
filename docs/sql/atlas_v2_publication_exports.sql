-- Private, durable shadow results. Never a public dataset or a publication flag.
begin;
create table if not exists cima_atlas_v2_private.publication_exports (
 sha256 text primary key check(sha256 ~ '^[a-f0-9]{64}$'),
 storage_key text not null unique,
 baseline_commit text not null check(baseline_commit ~ '^[a-f0-9]{40}$'),
 snapshot_digest text not null check(snapshot_digest ~ '^[a-f0-9]{32}$'),
 request_count integer not null check(request_count>0),
 changed_files integer not null check(changed_files>=0),
 stored_bytes bigint not null check(stored_bytes>0),
 created_at timestamptz not null default now()
);
alter table cima_atlas_v2_private.publication_exports enable row level security;
revoke all on cima_atlas_v2_private.publication_exports from public,anon,authenticated;
alter table cima_atlas_v2_private.publication_queue add column if not exists export_sha256 text references cima_atlas_v2_private.publication_exports(sha256);
commit;
