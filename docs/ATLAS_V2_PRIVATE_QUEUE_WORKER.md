# Private queue worker
The existing shadow adapter is reused with immutable queue snapshots. A candidate
run is authorized only by an exact expiring GitHub OIDC commit and executes a
nonpersistent modification of a real published trail. The main workflow may
be manually invoked after integration: it reads only published records and
prepared requests, rechecks snapshot fingerprints, writes a compressed delta
and legacy publication plan into private Supabase Storage, and marks matching
requests exported only after readback and transaction checks. No GitHub
artifact contains a candidate or draft. No public deploy occurs. Newly created
entities are explicitly blocked until their frontend insertion adapters exist.
The current baseline is the immutable migration release; advancing that
baseline and consuming the private export in the production build belong to
the final cutover, not this shadow worker.

## Cumulative projection
Each new private export rebuilds from the immutable baseline plus the latest
effective request of every previously exported entity, with a prepared revision
taking priority only for that same entity. Request-time registry specs are frozen.
A stale source or revision blocks the export explicitly. Only newly prepared
requests move to exported; older exports remain immutable for rollback and audit.
The main deployment and new entity insertion remain separate gates.
