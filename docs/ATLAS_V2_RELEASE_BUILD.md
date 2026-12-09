# Atlas V2 isolated release build
The publisher delta carries a canonical semantic SHA-256 for each original
file. The standard SEO build can consume it in explicit shadow mode only.
Existing CAI/OSM staging runs first; direct mapped datasets are overlaid in
dist, route files are checked against the exact post-landmark representation.
All approved files must be consumed; stale base or unknown path fails closed.
The existing frontend, routes, dossier generator, sitemap and home generation
are reused. The private plan and source data are never copied into dist.
No public deployment, no change to default build, no artifact upload.
Acceptance builds the actual static application and checks the real modified
route, its dossier, the editorial catalog, CMS entry and sitemap.
Remaining release gate: durable authorized retrieval/activation of the export,
new entity insertion and media/relations adapters, plus rollback of a live
release; this change proves the existing entity build integration only.
