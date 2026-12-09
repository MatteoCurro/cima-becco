# Editorial release snapshot
The existing private queue now freezes manually authored relations, photo
attachments and the latest immutable topo revision alongside the textual
revision and structured projection. Prior source links are unchanged.
Withdrawals retain originals and history; the next prepared snapshot excludes
withdrawn photo associations and includes relation tombstones. Changed
associations invalidate a pending request, not the previously exported version.
The shared dossier shell renders approved supplements, not private notes,
author IDs or storage keys. Photos are hash verified and copied to the
disposable build; topo lines remain photo-local, with explicit provenance.
No public bucket or new frontend/CMS is introduced. Acceptance tests a
synthetic photo/topo, note and reverse relation on real catalog paths.
Main release activation is still gated. The photo archive is currently bounded
to 16 MiB per cumulative pack; larger release batches need a streaming media
copy at activation, not storage of blobs in PostgreSQL.
