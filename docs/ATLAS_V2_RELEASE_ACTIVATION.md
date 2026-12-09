# Release transaction and rollback
Stage and active release are distinct. A private content pack stores only
canonical JSON deltas, approved snapshot references and identity keys, not
duplicated photo binaries. Photos are streamed from the private archive and
hash checked in the runner. Baseline is reconstructed from immutable source Git
commit, not an expiring Actions artifact. The existing deploy workflow has a
15 minute check, OFF unless CIMABECCO_ATLAS_V2_PUBLISH_ENABLED=true.
The default build remains unchanged while OFF. Once enabled, normal builds
must consume the active or staged pack; a mismatched baseline blocks deployment.
Stage only after full static build; activate only after successful Pages
deployment, using OIDC restricted to main/deploy.yml/github-pages environment.
Every release has immutable members and a historical event. Rollback stages
a previous confirmed pack (or the initial baseline) and retains all data and
revisions. New manually created climbing identities change visibility only on
activation; legacy IDs and source data never change. The next publication uses
the active members plus new pending requests, not superseded exports.
This remains a candidate until end-to-end activation and rollback are tested.
Legacy import-to-Git workflows must not bypass the canonical model once enabled.
