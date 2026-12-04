# Private GPX receipt smoke

This candidate **depends on the unapplied GPX intake migration from #278**, at `75c2513a37a6cb4d2bfb0a81196a30ad8874ec33`. Do not apply the candidate alone or point this fixture at Supabase or production. No CMS migration is changed by this PR; existing predecessors are used only to create their dependency schemas in the disposable test database.

Using the branch's normal npm dependencies, prepare a separate temporary directory, then run Vite (same process/network namespace as the browser):

```sh
export GPX_QA_DIR="$(mktemp -d)"
(
  cd "$GPX_QA_DIR"
  npm install @electric-sql/pglite@0.3.15 @sparticuz/chromium@143.0.4 --ignore-scripts --no-audit --no-fund
  base=https://raw.githubusercontent.com/MatteoCurro/cima-becco/75c2513a37a6cb4d2bfb0a81196a30ad8874ec33
  for f in tests/sql/cima_org_ci_bootstrap.sql \
    supabase/migrations/20261203210600_cima_org_access_v1.sql \
    supabase/migrations/20261203210700_cima_cms_editorial_v1.sql \
    supabase/migrations/20261203210701_cima_cms_media_v1.sql \
    supabase/migrations/20261203210800_cima_gpx_private_intake_v1.sql; do
      curl --fail --silent --show-error --location "$base/$f" -o "${f##*/}" || exit
  done
)
VITE_SUPABASE_URL=http://fixture.localhost:5412 VITE_SUPABASE_KEY=local-fixture-public \
  VITE_COMMUNITY_GPX_ENABLED=true VITE_COMMUNITY_ARCHIVE_ENABLED=false \
  VITE_SITE_URL=http://127.0.0.1:5187 npm run dev -- --host 127.0.0.1 --port 5187 --strictPort --open false
# Separate shell, same GPX_QA_DIR and network namespace:
node tests/fixtures/community-gpx/browser-smoke.mjs
```

Actual Chromium at 390 px, bundled RPC client and browser interaction from `/#import`; test-only Auth session and intercepted HTTP facade, not hosted Supabase Auth/PostgREST. The facade forwards only expected RPCs to unmodified intake SQL + this migration on PostgreSQL (PGlite) in memory. All external traffic is blocked and analytics requests (even blocked attempts) are checked. The stale-receipt assertion is SQL-level: a moderator approves before the owner's narrow RPC, which must fail and leave the approval intact; it does not pretend to be a concurrent browser test. The browser test checks denial/retry for a foreign role, explicit confirm, retained description/geometry, exact trimmed segments and approval with no public projection. WebGL, any real account, download, public pages, photo storage and production are out of scope.
