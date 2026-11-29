# Arrampicata: import nazionale delle vie OpenClimbing / OpenBeta — G0 ricco

**Contratto vincolante:** `AGENTS.md`, Bibbia `docs/MODELLO_METADATI_E_LAYOUT.md` §§13–18, 30–31; `docs/ARCHITECTURE.md`. Fonti e date: 29 novembre 2026, pilot live [Actions #46234815542](https://github.com/MatteoCurro/cima-becco/actions/runs/46234815542).

## Stato reale dei dati upstream

La richiesta **POST** a `https://openclimbing.org/api/climbing-tiles/export` produce un redirect a `/download/openclimbing_YYYY-MM-DD_HHmmss.sqlite`. File osservato 46.649.344 byte, SQLite integro, SHA256 `181736eaec2a560bfed10ce7072a4f1c3e6616fdd416f0f8e4e92d811f37fb05`, codice paese **`it` minuscolo**. La tabella `climbing_features` contiene **8.240 record Italia**: **3.197 route**, **3.139 crag**, **67 area**, più 1.292 ferrata, 527 gym, 18 route_top (esclusi dal nuovo importer di vie). **2.627** route possiedono un grado sorgente; **2.637** route hanno `parentId` nel DB. La sola presenza del parentId non basta a promettere una relazione falesia/pubblicabile.

Il nuovo importatore `scripts/import_openclimbing_sqlite_routes_v1.py` considera esclusivamente `type IN (area,crag,route)` e `countryCode=it`. Riconcilia con **soli ID OSM** e relazioni esplicite (`parentId` è l'ID di una relazione OSM, non la chiave della riga SQLite; anche i membri di relazioni OSM sono analizzati). Da acquisizione live risultano **137 record crag con almeno una via con nome+grado assegnabile** e **2.446 route con nome, grado e genitore OSM crag univoco**; **751** record route mancanti/ambigui sono in `review.json`. I 137 crag sono record OSM, non prova di 137 siti fisici esclusivi. Non classificare automaticamente “crag” come settore o monopitch; i dati multi-tiro potrebbero essere presenti. Il range dei gradi **delle sole vie censite** viene calcolato solo per gradi francesi riconoscibili; la scala originale resta in `gradeSystemReported` con il tag fonte e non si eseguono conversioni implicite.

L'export OpenBeta [Parquet ufficiale](https://github.com/OpenBeta/parquet-exporter/releases) del 29/11/2026 (10.792.347 byte, SHA256 `f2c1582cdff5b75587123cd2decd3afd8e84d297f62225db233db8af40504695`) contiene **64 route Italy**, **45 con `grade_french`**; il parser OpenBeta in `scripts/import_openbeta_route_catalog_v1.py` mantiene UUID, gradi originali, stile e coordinate quando dichiarate. I campi `length_meters=-1` e `bolts_count=-1` sono **sentinelle di valore assente**, non lunghezza / 0 spit / numero rinvii. I nomi di area (`pathTokens` appiattiti) **non sono ID**: `parentSourceId=null` per tutte, nessun `same_as` derivato.

## Livello di pubblicazione

I JSON **source-only G0**, con flag `seoIndexable=false`, `individualPagesAllowed=false`, `isPublishedG1=false` e `isPublishedG2=false`, sono:

- `public/data/atlas/climbing-openclimbing-routes-source-g0-v1.json`: falesie con almeno una via verificata attraverso un legame di fonte, liste di via e gradi, contatori di vie censite **distinti** da `routeCountReported`.
- `public/data/atlas/climbing-openbeta-routes-source-g0-v1.json`: vie OpenBeta italiane indipendenti, senza parentela verso OSM né posizione inventata.

La navigazione riusa la vista `/falesie/` e la mappa `AlpineAtlasMap`, senza pagina individuale per ogni record G0. Si mostrano vie e grado solo per i rapporti OSM espliciti; OpenBeta compare separata. **Nessuna scheda G2, indisponibilità di media autorizzati, stato apertura, sicurezza di chiodatura/corda o accessi dedotti**. Non sono importati testo guide, fotografie o l'intero DB SQLite; **le tabelle relative a utenti/ticks dell'upstream sono ignorate**. I dati OpenClimbing derivano da **OSM/ODbL** e non vanno duplicati come una fonte indipendente.

## Verifica release e incremento

`.github/workflows/verify-climbing-rich-source-schema-v1.yml` scarica soltanto per i pilot, verifica schema reale, integrità, campione Italia e importazione, conservando artefatti **minimizzati** (solo route G0 e audit) per 14 giorni. `.github/workflows/release-climbing-route-rich-g0-v1.yml` esegue test offline e release iniziale su merge di main, poi mercoledì 04:29 UTC. OpenClimbing e OpenBeta sono due provider indipendenti: se uno fallisce, l'altro può essere pubblicato solo dopo gate completo; se falliscono entrambi, nessuna release. Precedenti fatti mutati sono trattenuti in review e non sovrascritti in automatico. Il bot fa commit esclusivamente dei due JSON e dispatch esplicito del deploy Pages.

**Sequenza G1/G2 successiva:** controllare evidenza esatta della falesia e gerarchie settore/route, disambiguare omonimie, rendere permalinks stabili con alias, arricchire numero vie/range/roccia/esposizione e restrizioni da portali ufficiali, preparare testi originali, revisionare licenze di ogni media, solo poi candidare SEO. Verificare ogni pagina con UI 42/58 e mobile; non fare auto-G2 per 2.446 route per il solo fatto che hanno un grado.

## Test ripetibili

```bash
python -m unittest discover -s tests -p test_import_openclimbing_sqlite_routes_v1.py -v
python -m unittest discover -s tests -p test_import_openbeta_route_catalog_v1.py -v
npm run typecheck
npm run test
npm run build
```
