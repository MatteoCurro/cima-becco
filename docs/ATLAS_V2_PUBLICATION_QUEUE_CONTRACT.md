# Atlas V2: private publication queue contract
The administrator's prepared request is immutable with respect to the editorial
head and source payload/geometry fingerprint. The authenticated RPC
`cima_atlas_v2_publication_bundle` exports the exact revision and registry.
Cancelled/stale requests are rejected. This private JSON must never be committed
or uploaded to public-repository Actions artifacts.

The existing shadow publisher now consumes the optional request bundle or array:
```sh
node scripts/atlas_v2_shadow_publish.mjs BASELINE PUBLISHED.ndjson build/atlas-v2-shadow/candidate PRIVATE-REQUESTS.json
```
The typed changes are applied using the existing family adapters after source
equivalence validation. `publication-plan.json` retains legacy editorial content
for the existing live publication RPC contract; it is not a public artifact.
New identities are explicitly blocked until their dataset insertion, index and
quality adapters are implemented. The script does not mutate database state,
publish anything, or mark a request exported. The final authorized release worker
must revalidate the queue, persist the candidate privately, and only then record
the export; frontend cutover remains separate.
