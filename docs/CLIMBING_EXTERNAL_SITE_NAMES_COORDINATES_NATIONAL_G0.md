# Atlante falesie: confronto nazionale con nomi e coordinate esterne (G0)

**Decisione:** 29/11/2026 — una singola esecuzione nazionale, read-only, senza micro-batch manuali.

## Fonti verificate prima dell'implementazione

- **Geofabrik OSM Italia**, snapshot `geofabrik-italy-20261129` già archiviato e indice `geofabrik-italy-index-g0-20261129`. Fonte primaria geografica ODbL, 6.421 record OpenClimbing/OSM tra aree, crag, route e route_top, da non eliminare.
- **crag.guide**, https://crag.guide/countries/italy : catalogo pubblico nazionale con circa 2.460 schede, paginazione e nome + coordinate nella sezione «Crag information» delle singole pagine (esempio https://crag.guide/crags/rocca-pendice: 45.3383, 11.6902). **Riutilizzo della banca dati non verificato**, perciò usarne soltanto le osservazioni minime di confronto in ambiente G0; nessuna importazione di vie, gradi, testi, foto, mappe/topo e nessuna pubblicazione di dati attribuiti esclusivamente a questa fonte.
- **Falesia.it**, https://www.falesia.it/Disclaimer.html : i termini §5.1–5.3 riservano la riproduzione della banca dati e delle sue parti anche quando l'accesso avviene tramite robot; non effettuare bulk scraping o ripubblicazione senza accordo scritto, nemmeno con l'intenzione di estrarre solo nomi e coordinate. Può fungere da riferimento editoriale puntuale e da benchmark.
- **Dovescalo**, https://dovescalo.com/copertura : dichiara di riutilizzare il database di Falesia.it, non è un secondo catalogo indipendente per il bulk.
- **theCrag**, https://www.thecrag.com/it/articolo/api/spec.json e https://www.thecrag.com/it/terms : l'accesso programmatico passa dall'API autorizzata e deve rispettare copyright e condizioni; no scraping massivo HTML.
- **OpenClimbing**, https://openclimbing.org/export : estratto OSM ODbL che già possediamo; ottimo per ID e gerarchie, ma non prova indipendente dell'esistenza del sito.

## Una sola pipeline nazionale

Workflow: `.github/workflows/climbing-adaptive-site-candidates-g0-v1.yml`.

1. QA e test automatici, uso dell'indice OSM nazionale **con verifica SHA e SQLite**: non riscarica il PBF.
2. Clustering HDBSCAN G0 dei 3.139 oggetti crag e raffinamento site-first; tutte le 3.197 vie rimangono alla fonte.
3. Censimento **integrale** delle pagine dell'indice italiano crag.guide, paginazione verificata con totalizzazione e deduplicazione degli URL. Richieste serializzate con pacing globale anche quando alcune sono parallele; `robots.txt` verificato prima di procedere, HTTP 403/429/451 => stop, non aggirare i limiti.
4. Da ciascuna scheda estrarre **solo** `sourceId, sourceUrl, name, point(lat,lon), pointMethod`. La coppia del parcheggio non è intercambiabile con la posizione della falesia; coordinate mancanti rimangono null; fail-closed su dati incompleti.
5. Crosswalk nazionale: normalizzazione italiana di nomi e toponimi, nearest-neighbours haversine dei gruppi OSM, ranking nome+distanza e verifica di possibili aggregazioni, con elenco di prove e conflitti. Distanze tecniche per il matching **non** sono una regola di identità canonica.
6. Report G0 + GeoJSON + tabella fonte e crosswalk fra tutti gli ID in un unico artifact della Action. Nessun merge e nessuna scrittura su file di pubblicazione/SEO. Gli ID del clustering sono effimeri: non sono permalink, e un cluster geograficamente vicino non eredita il nome del crag.guide senza validazione.
7. Solo dopo aver ottenuto e revisionato il report: sorgenti ammissibili e versionate, registry ID canonici stabili e redirect degli eventuali URL attuali, sotto i quality gate G1/G2 della Bibbia.

## Qualità e metriche

Un esito nazionale è valido solo se registra **tutte le pagine dell'indice**, almeno 1.500 schede sorgente (soglia anti-regressione, non totale auspicato), percentuale di coordinate recuperate, 3.139 crag e 3.197 vie OSM immutati, conteggio di ogni modalità di matching e nessuna promozione SEO/canonica.

Il documento distingue **identità madre documentale**, **crag OSM**, **settore**, **punto d'attacco via**. Non considerare mai il numero di crag.guide (comprende aree vaste come Finale Ligure e più settori) come numero esatto di falesie fisiche. Il benchmark serve a trovare i siti cercabili, non a scegliere arbitrariamente una soglia di clustering.

**Stato al commit:** pipeline implementata, risultati del fetch esterno nazionale da registrare dopo la Action; nessuna affermazione di avvenuta importazione finché il job non è riuscito.
