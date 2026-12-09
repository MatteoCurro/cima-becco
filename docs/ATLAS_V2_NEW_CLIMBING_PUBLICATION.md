# First new-identity publisher adapter: climbing
Use the actual G1 catalog, not a second catalog or fictitious CragGuide IDs.
Manual records are explicit Cima Becco source, UUID stable, noindex; original
source notes stay private. New root requires point, children require real
parent; a sector without coordinates uses explicitly labeled site reference.
Existing public paths never change when a new record shares a name. Manual
paths use stable UUID until an explicit alias management system is available.
The release plan records the final path; canonical activation is not yet enabled.
Existing edited climbing facts use editorial provenance and preserve original
permalink name. Unmapped fields fail closed instead of silently dropping them.
The isolated build tests one existing trail plus a synthetic new crag/sector/route
against the full catalog, no persistent synthetic data and no deploy.
Other families, media, relation activation and live release remain separate gates.
