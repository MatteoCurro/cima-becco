# Extraction queue – direct sources only

Prior archive: 1,032 historical evidence rows (995 Wikipedia, 37 WD); restore from run 47999433972. Prior macro people/photo archive run 47987872576 remains immutable. No site changes.

Independent matrix jobs:
- Wiki: enrich the 995 table evidence rows by retrieving linked peak articles (first-ascent infobox fields and linked human QIDs), revision IDs, no inferred participants. Preserve separate evidence, not definitive events.
- Camptocamp: public route API, 10 geographically bounded strata, up to 200 listing rows per region and 80 details per region (800 max before dedup). Activity filter and coordinate checks, history only, no personal outing exports. Record coverage and errors, CC BY-SA 3.0 collaborative history held for attribution/identity review.
- GitHub: public pre-exported climbing-history sport_routes and boulders files, compare exact route+parent or location to actual climbing catalog, retain candidate rows only with original source URL/date/style. Source data terms, not MIT code licence, govern; no automatic publication.
- OpenBeta FA cleanup: code reference and fixture inspection, not automatically importing Nevada data. No geographic expansion outside project scope.
- Historical public domain sources: Richter 1893–94, Studer, Coolidge and digitized alpine journals: bibliography and edition rights; future document extraction, not counted as acquired. AlpinWiki and Erstersteiger: no public downloadable dump found in current search, not blocked on requesting exports; source verification later.
- Output per source: JSON, CSV, SQLite, report, errors. All publicationAllowed=false. No merge/deploy. Subsequent dedup must merge evidence from all previous artifacts and local 250-event archive, preserving date precision and opening vs first free distinctions.
