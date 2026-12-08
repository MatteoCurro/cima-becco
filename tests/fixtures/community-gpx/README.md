# GPX private save and profile smoke

The candidate uses the normal Cima Becco importer and signed-in “Il mio Becco → Proposte e contributi” panel. The test uses only synthetic accounts/files and a disposable in-memory PostgreSQL database. Do not point it at Supabase or production.

Use the checkout’s usual dependencies. In an isolated temporary directory install the fixture-only runner:

```sh
export GPX_QA_DIR="$(mktemp -d)"
printf '%s\n' '{"private":true}' > "$GPX_QA_DIR/package.json"
npm --prefix "$GPX_QA_DIR" install @electric-sql/pglite@0.3.15 @sparticuz/chromium@143.0.4 --ignore-scripts --no-audit --no-fund
export VITE_SUPABASE_URL=http://fixture.localhost:5412 VITE_SUPABASE_KEY=local-fixture-public
export VITE_COMMUNITY_GPX_ENABLED=true VITE_COMMUNITY_ARCHIVE_ENABLED=false VITE_COMMUNITY_ACCOUNTS_ENABLED=true VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED=true
export VITE_EDITORIAL_ADMIN_ENABLED=true VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED=true
VITE_SITE_URL=http://127.0.0.1:5187 npm run dev -- --host 127.0.0.1 --port 5187 --strictPort --open false
# With the same GPX_QA_DIR and network namespace:
node tests/fixtures/community-gpx/browser-smoke.mjs
```

The test forwards only allowlisted RPCs to unmodified candidate SQL in the disposable database, with a stub for Supabase Auth and PostgREST HTTP. It tests a real Chromium at 390 px, review for anomalous geometry, a confirmed withdrawal, recutting from the keyboard, private approval, persistence across reloads, and exclusion of other accounts from history. It also checks stale receipt/anonymous denial at SQL level and does not render real terrain or use a real account. It opens the shared admin console in two independent synthetic browser processes: a signed-in non-admin is rejected before queue reads, then the fixture admin opens details and approves a private trace without adding a public projection. The owner flow tests temporary projection and immediate revocation in the disposable database only. No production writes, analytics, Storage or GPX permalink/sitemap.
