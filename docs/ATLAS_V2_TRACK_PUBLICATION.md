# GPX publication adapter (existing trails)
Original files remain private. The trusted worker streams only the approved
immutable track reference, verifies SHA-256 and parses the original GPX without
resampling or joining separate segments. Coordinates, metrics and tile bounds
are updated while retaining route identity and source metadata; stale derived
POIs, photos and original GPX URLs are not reused. A replacement has its own
attribution. Source restoration regenerates the original record. New route
identities, ferratas, treks and itineraries remain explicitly blocked until
their own adapters are supported. No production publishing flag is changed.
