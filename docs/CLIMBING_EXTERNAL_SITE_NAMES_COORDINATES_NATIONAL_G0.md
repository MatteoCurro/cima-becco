# Atlante falesie: confronto nazionale con nomi e coordinate esterne (G0)

**Decisione:** 29/11/2026 — una singola esecuzione nazionale, read-only, senza micro-batch manuali.

**Aggiornamento successivo della politica di riutilizzo (29/11/2026):** il titolare di Cima Becco dichiara di avere verificato personalmente la licenza di crag.guide e **conferma che possiamo riutilizzarne il catalogo**. Questa decisione è ora recepita nella Bibbia §13 e nel [piano di chiusura](CLIMBING_SITE_ROUTE_COMPLETION_PLAN_20261129.md); **supera l'originario blocco prudenziale sul riuso dei dati** descritto qui sotto, che resta documentato soltanto come stato storico del precedente snapshot G0. I vecchi artefatti e il loro flag di origine non vengono riscritti retroattivamente; il nuovo importer versionato dovrà dichiarare la provenienza e il titolo d'uso recepito. I diritti delle singole fotografie e topo si gestiscono per media.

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

**Stato al 29/11/2026:** acquisizione nazionale completa e doppio incrocio G0 collaudati; nessuna promozione, cancellazione o modifica al sito live. I dati esterni sono conservati esclusivamente in artifact GitHub Actions e nell'archivio consegnato all'utente, non nel repository pubblico: le condizioni di riutilizzo della banca dati esterna devono essere chiarite prima della pubblicazione.

## Risultato osservato: acquisizione nazionale completa

- [Action #46283700547, SUCCESS](https://github.com/MatteoCurro/cima-becco/actions/runs/46283700547) — 25 pagine di indice, **2.460 URL unici**, **2.460 schede effettivamente lette**, **2.460 nomi**, **787 GPS dei crag**, **1.673 GPS assenti**, **0 errori HTTP rilevati**. [Artifact sorgente nazionale (5 JSON/GeoJSON)](https://github.com/MatteoCurro/cima-becco/actions/runs/46283700547/artifacts/15320046174) (scade il 13/12/2026).
- Primo confronto su **centri dei micro-cluster HDBSCAN**: 156 abbinamenti nome+coordinate e 228 solo nome, **384 candidati preliminari**; risultati NON assimilabili ad identità canoniche e non validi per geolocalizzare un crag in un micro-cluster esteso.
- QA sui dati: **177 micro-cluster con estensione >2 km**, **32 >10 km**, complessivamente **724 crag** dentro gruppi >2 km. Alcuni gruppi includono più siti distanti. Una regola di equivalenza basata sul medoid produrrebbe falsi positivi. I micro-cluster sono ipotesi geografiche, non la tassonomia definitiva.

## Correzione: confronto su geometria dei crag originali (versione preferita)

- [Action #46285433827, SUCCESS](https://github.com/MatteoCurro/cima-becco/actions/runs/46285433827) — **riusa la stessa acquisizione nazionale già salvata**, senza nuove richieste ai siti e senza riscaricare il PBF. [Artifact esatto](https://github.com/MatteoCurro/cima-becco/actions/runs/46285433827/artifacts/15319568781) (scade il 13/12/2026).
- Script riproducibile scripts/reconcile_original_osm_crag_coordinates_g0_v1.py, test tests/test_reconcile_original_osm_crag_coordinates_g0_v1.py, workflow .github/workflows/climbing-external-source-geometry-reconcile-g0-v1.yml.
- **124** nomi che corrispondono esattamente a uno specifico crag OSM con GPS esterno compatibile.
- **210** nomi senza GPS esterno che hanno una corrispondenza univoca con un **crag OSM originale**, posizione dedotta esclusivamente da OSM e dichiarata con tale provenienza.
- **334** segnalazioni dirette di crag candidati (124 + 210), che interessano **325 crag OSM distinti**: non sono 334 *siti canonici*, né identità verificata same_as.
- **629** schede con coordinate esterne senza nome di crag OSM esattamente corrispondente: sono candidati semantici di sito madre da confrontare con settori circostanti, non record da eliminare.
- **17** nomi corrispondenti ma GPS geograficamente troppo distante, **17** nomi con più crag OSM compatibili, **35** nomi senza GPS con più crag OSM omonimi, **1.428** nomi senza GPS e senza corrispondenza OSM in chiaro. Totale: **2.460**.
- **110** crag OSM direttamente associati si trovano dentro micro-cluster >2 km, a dimostrazione che i loro centri non sono coordinate attendibili per l'entità fisica.

### Verifica Rocca Pendice

La fonte esterna fornisce **Rocca Pendice**, GPS (45.3383, 11.6902). Il crosswalk a geometria originale ritrova **i 7 settori OSM** già noti a circa 507–725 m dal punto esterno, distribuiti fra due micro-cluster; non appare un crag OSM individuale di nome «Rocca Pendice». La proposta corretta è un **sito madre G0, da verificare**, con i due microgruppi sottostanti. Una Palestra Sergio Billoro separata si trova oltre tali settori e non viene aggiunta all'aggregazione solo perché vicina. Il GPS esterno non è un parcheggio o accesso verificato.

### Garanzie, limiti e lavoro successivo

**QA delle Action:** entrambe verdi; 6 test per il primo crosswalk, 3 test per il matching su crag originali, oltre ai 7+4 test del clustering e raffinamento. 6.421 osservazioni OSM, 3.139 crag e 3.197 vie tutti conservati; 0 pagine G1/G2 pubblicate, 0 same_as verificati in modo automatico, 0 parent di via modificati.

La posizione della fonte esterna è presente soltanto nel 32,0% delle sue schede. Le altre non si possono geolocalizzare con certezza basandosi esclusivamente sul nome, specie nel caso di omonimi. Prima di promuovere G1: acquisire un ancoraggio esterno attendibile per i nomi senza GPS, verificare diritti di riuso e classificare sito/settore/distretto con QA semantico e registro di ID canonici stabili.

Il **singolo harvesting nazionale richiesto è concluso**. Non ripetere 2.460 richieste per le iterazioni successive: fino a quando l'artifact è disponibile riutilizzare esattamente lo snapshot; oltre la scadenza custodire in un archivio non pubblico autorizzato o rinnovare i dati nel rispetto della fonte. Il sito rimane intatto.
