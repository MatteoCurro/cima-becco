# Ferrate — disambiguazione territoriale OSM × ISTAT 2026 (G0)

**Risultato verificato:** [Action nazionale #46278816957](https://github.com/MatteoCurro/cima-becco/actions/runs/46278816957), fonte geografica **ISTAT confini regionali al 1 gennaio 2026**, versione generalizzata ufficiale `Limiti01012026_g.zip`. La fonte è trasformata dal CRS dichiarato nello shapefile a EPSG:4326 e confrontata con le **way OSM fisiche originali**; non si utilizza il punto di partenza delle guide come attacco tecnico.

**Artefatti permanenti:** [Release G0 territoriale v2](https://github.com/MatteoCurro/cima-becco/releases/tag/ferrata-istat-regional-review-g0-20261129-v2), `summary-g0.json`, `region-crosswalk-g0.json` e `region-document-review-queue-g0.csv`. Provenienza in ogni report: SHA256 dello ZIP ISTAT, data 2026-01-01, CC BY 4.0, digest PBF OSM Geofabrik, ODbL.

## Conteggi reali

| Evidenza | Risultato |
|---|---:|
| Way OSM esaminate | **1.243** |
| Way con intersezione effettiva con almeno una regione ISTAT | **1.213** |
| Way senza regione ISTAT assegnabile | 30 |
| Way che intersecano almeno due regioni | 14 |
| Componenti topologiche G0 | **664** |
| Componenti con regione ISTAT | **651** |
| Componenti interessate da più regioni | 12 |
| Documenti sorgente conservati | **382** |
| Documenti con una regione di fonte dichiarata | 379 |
| VieFerrate conservate | **249** |
| VieFerrate con regione di fonte leggibile | 246 |
| VieFerrate con ≥1 candidata territorialmente coerente | **148** |
| Documenti complessivi con ≥1 candidata coerente | **235** |
| Candidature totali geograficamente valutate | **438** |
| Candidature in regione coerente | **317** |
| Candidature in regione differente | **121** |
| Candidature con regione sconosciuta | 0 (fra i 438 collegamenti esaminati) |
| Documenti originariamente ambigui con **un solo candidato territorialmente coerente** | **19** |
| Documenti con candidati ma senza alcuna corrispondenza regionale | 23 |
| Identità canoniche `sameAs` approvate | **0** |
| Nuove G1 / G2 / routing / pagine SEO | **0 / 0 / 0 / 0** |

Le 19 ambiguità ridotte a un solo candidato **non sono ferrate G1 verificate**. Il requisito successivo è una corroborazione distinta di luogo e percorso, poiché lo stesso nome e la medesima regione possono coprire itinerari diversi. Le 121 discrepanze sono **flag di revisione**, non cancellazioni o prove che la fonte sia errata. Le 30 way senza assegnazione non vengono eliminate: possono derivare da copertura limitata, vicinanza ai confini nazionali oppure differenze fra traccia OSM e confine statistico.

## Metodo, fonti e compatibilità

- Legge soltanto la Release della topologia ferrate G0 (`physical-source-lines.geojson`) e la Release nazionale componenti↔documenti G0 v2. **Niente nuovo download del PBF, niente Overpass e niente API Outdooractive.**
- Usa `shapely` per intersezione geometrica con i poligoni amministrativi ISTAT, non bounding box grossolane. Mantiene tutte le regioni attraversate, anziché arrotondare un percorso alla regione del suo punto medio.
- La regione del documento è desunta dal **registro veneto ufficiale**, dalla classificazione Cortina, dalla categoria regionale di VieFerrate o dai documenti G2 esistenti. È un attributo della **fonte**, non la posizione verificata della via.
- Ogni coppia conserva `sourceComponentId`, regione/e ISTAT effettiva/e, metodo ed esito: `administrative_region_consistent`, `administrative_region_disjoint_review`, `regional_evidence_unknown`. Non si cancella alcuna delle 382 sourceRecord né delle 438 candidature valutate.
- La coda CSV consente il controllo concentrato delle 19 disambiguazioni geografiche e dei 23 casi senza candidato coerente; include ID e URL originali e non ripubblica narrazioni/proprietà intellettuale delle guide.

## Iterazione successiva

1. **Revisione mirata delle 19 ambiguità ridotte:** raccogliere una seconda prova indipendente, per esempio identificativo ufficiale, passaggio tecnico, gruppo montuoso, Comune o attacco riconosciuto da ente; non fare `sameAs` per la sola coerenza ISTAT.
2. **Verifica dei 23 casi disgiunti:** distinguere collisioni di nomi, classificazione storica, varianti di giro, errori di tag e tratte internazionali. Conservare ogni sorgente G0.
3. **Riferimenti puntuali:** sfruttare i nomi di rifugi, paesi e sentieri già presenti nei registri e nei dossier Cima Becco, con un crosswalk per Atlas ID; `citato`, `vicino` e `raggiungibile` hanno gate differenti.
4. **Promozione verificata:** soltanto dopo le prove sopra, collegare identità G1 e costruire G2 con grade/scala, sviluppo tecnico (distinto da lunghezza 2D OSM e distanza del tour), accesso e rientro originali, attribution e controllo SEO.

**Fonte cartografica:** <https://www.istat.it/notizia/confini-delle-unita-amministrative-a-fini-statistici-al-1-gennaio-2018-2/>. Vincoli: `AGENTS.md`, `docs/MODELLO_METADATI_E_LAYOUT.md` §§1,8,12,30–32. Nessuna modifica a rifugi, CAI, trekking o arrampicata.
