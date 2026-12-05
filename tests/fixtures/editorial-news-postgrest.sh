#!/usr/bin/env bash
# This fixture uses only a disposable GitHub Actions service and a localhost HTTP client.
set -euo pipefail
: "${DB_CONTAINER:?Expected a disposable PostgreSQL service container}"
: "${GITHUB_ACTIONS:?Intended for a disposable GitHub Actions runner}"
[[ "$GITHUB_ACTIONS" = true ]]
db() { docker exec -i "$DB_CONTAINER" psql -X -U postgres -v ON_ERROR_STOP=1 "$@"; }

db <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role authenticator login noinherit password 'local-qa-authenticator';
grant anon, authenticated to authenticator;
create schema auth;
create table auth.users(
  id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean not null default false
);
create function auth.uid() returns uuid language sql stable set search_path='' as $f$
  select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$f$;
grant usage on schema auth to anon,authenticated;
SQL
migrations=(
  20261203210559_cima_admin_directory_v1
  20261203210600_cima_org_access_v1
  20261203210700_cima_cms_editorial_v1
  20261204133000_cima_gym_gallery_presentation_v1
  20261204154000_cima_org_description_proposals_v1
  20261204172000_cima_org_private_board_v1
  20261204174500_cima_org_private_board_revisions_v1
  20261204181000_cima_org_board_publication_v1
  20261205031000_cima_org_board_direct_publish_v1
)
for migration in "${migrations[@]}"; do db < "supabase/migrations/$migration.sql"; done
db < tests/fixtures/sql/qa-news-body-v1.sql
db < supabase/migrations/20261205142000_cima_org_publish_news_direct.sql
db <<'SQL'
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-0000000000a1','manager@example.test',now()),
 ('00000000-0000-4000-8000-0000000000b2','editor@example.test',now()),
 ('00000000-0000-4000-8000-0000000000c3','admin@example.test',now());
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000c3');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','it-gym-0135','boulder-center-corvara','Palestra test');
insert into public.cima_org_assignments(id,kind,atlas_id,user_id,role) values
 ('00000000-0000-4000-8000-0000000000d1','gym','it-gym-0135','00000000-0000-4000-8000-0000000000a1','manager'),
 ('00000000-0000-4000-8000-0000000000d2','gym','it-gym-0135','00000000-0000-4000-8000-0000000000b2','editor');
SQL
db < supabase/operations/org_board_private_open.sql
db < supabase/operations/org_board_public_open.sql

QA_JWT_SECRET="$(openssl rand -hex 32)"
export QA_JWT_SECRET
network="$(docker inspect --format '{{range $name,$conf := .NetworkSettings.Networks}}{{$name}}{{end}}' "$DB_CONTAINER")"
[[ -n "$network" ]]
api="$(docker run -d --network "$network" -p 127.0.0.1:4306:3000 \
  -e PGRST_DB_URI=postgres://authenticator:local-qa-authenticator@db:5432/postgres \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_SCHEMAS=public \
  -e PGRST_JWT_SECRET="$QA_JWT_SECRET" postgrest/postgrest:v14.8)"
server=
cleanup(){
  if [[ -n "$server" ]]; then kill "$server" 2>/dev/null || true; fi
  docker rm -f "$api" >/dev/null
}
trap cleanup EXIT
if ! curl --noproxy '*' -fsS --retry 20 --retry-delay 1 --retry-connrefused http://127.0.0.1:4306/ >/dev/null; then
  docker logs "$api" 2>&1 | tail -40
  exit 1
fi
news_sig='public.cima_org_publish_news_direct(text,text,uuid,uuid,jsonb)'
[[ "$(db -Atc "select has_function_privilege('authenticated','$news_sig','execute')")" = f ]]
[[ "$(db -Atc "select has_function_privilege('anon','$news_sig','execute')")" = f ]]
db < supabase/operations/org_board_direct_open.sql
db -c "grant execute on function $news_sig to authenticated"
export QA_COURSE_BROWSER=true
VITE_SUPABASE_URL=http://fixture.localhost:5412 VITE_SUPABASE_KEY=synthetic-key \
  VITE_COMMUNITY_ACCOUNTS_ENABLED=true VITE_EDITORIAL_ADMIN_ENABLED=true \
  VITE_ORG_DOSSIER_MANAGEMENT_ENABLED=true VITE_ORG_PRIVATE_BOARD_ENABLED=true \
  VITE_ORG_BOARD_PUBLICATION_ENABLED=true VITE_ORG_DIRECT_COURSE_ENABLED=true \
  VITE_ORG_NEWS_RICH_EDITOR_ENABLED=true VITE_ORG_DIRECT_RICH_NEWS_ENABLED=true \
  ./node_modules/.bin/vite --host 127.0.0.1 --port 5497 --strictPort >/tmp/cb-course-vite.log 2>&1 &
server=$!
if ! curl --noproxy '*' -fsS --retry 20 --retry-delay 1 --retry-connrefused http://127.0.0.1:5497/ >/dev/null; then
  tail -40 /tmp/cb-course-vite.log
  exit 1
fi
node tests/fixtures/editorial-course-and-rich-news.mjs
[[ "$(db -Atc 'select count(*) from cima_cms_private.org_board_publications where published_revision is not null')" = 2 ]]
[[ "$(db -Atc "select count(*) from cima_cms_private.org_board_publications where post_type='news' and body_v1 is not null")" = 1 ]]
db -c "revoke execute on function $news_sig from authenticated"
[[ "$(db -Atc "select has_function_privilege('authenticated','$news_sig','execute')")" = f ]]
[[ "$(db -Atc "select has_function_privilege('authenticated','public.cima_org_publish_board_direct(text,text,uuid,uuid,integer,integer,integer,uuid,jsonb,jsonb)','execute')")" = t ]]
echo 'PASS isolated native News and Course, grant sealed by default, independent stop'
