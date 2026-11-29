# Arrampicata: import nazionale delle vie OpenClimbing / OpenBeta — G0 ricco

**Contratto vincolante:** `AGENTS.md`, Bibbia `docs/MODELLO_METADATI_E_LAYOUT.md` §§13–18, 30–31; `docs/ARCHITECTURE.md`. Fonti e date: 29 novembre 2026, pilot live [Actions #46234815542](https://github.com/MatteoCurro/cima-becco/actions/runs/46234815542).

## Stato reale dei dati upstream

La richiesta **POST** a `https://openclimbing.org/api/climbing-tiles/export` produce un redirect a `/download/openclimbing_YYYY-MM-DD_HHmmss.sqlite`. File osservato 46.649.344 byte, SQLite integro, SHA256 `181736eaec2a560bfed10ce7072a4f1c3e6616fdd416f0f8e4e92d811f37fb05`, codice paese **`it` minuscolo**. La tabella `climbing_features` contiene **8.240 record Italia**: **3.197 route**, **3.139 crag**, **67 area**, più 1.292 ferrata, 527 gym (gestite separatamente) e 18 `route_top`, conservati nell'inventario sorgente come riferimenti tecnici, **non inventati come vie o soste**. **2.627** route possiedono un grado sorgente; **2.637** route hanno `parentId` nel DB. La sola presenza del parentId non basta a promettere una relazione falesia/pubblicabile.

Il nuovo importatore `scripts/import_openclimbing_sqlite_routes_v1.py` considera esclusivamente `type IN (area,crag,route)` e `countryCode=it`. Riconcilia con **soli ID OSM** e relazioni esplicite (`parentId` è l'ID di una relazione OSM, non la chiave della riga SQLite; anche i membri di relazioni OSM sono analizzati). Da acquisizione live risultano **137 record crag con almeno una via con nome+grado assegnabile** e **2.446 route con nome, grado e genitore OSM crag univoco**; **751** record route mancanti/ambigui sono in `review.json`. I 137 crag sono record OSM, non prova di 137 siti fisici esclusivi. Non classificare automaticamente “crag” come settore o monopitch; i dati multi-tiro potrebbero essere presenti. Il range dei gradi **delle sole vie censite** viene calcolato solo per gradi francesi riconoscibili; la scala originale resta in `gradeSystemReported` con il tag fonte e non si eseguono conversioni implicite.

L'export OpenBeta [Parquet ufficiale](https://github.com/OpenBeta/parquet-exporter/releases) del 29/11/2026 (10.792.347 byte, SHA256 `f2c1582cdff5b75587123cd2decd3afd8e84d297f62225db233db8af40504695`) contiene **64 route Italy**, **45 con `grade_french`**; il parser OpenBeta in `scripts/import_openbeta_route_catalog_v1.py` mantiene UUID, gradi originali, stile e coordinate quando dichiarate. I campi `length_meters=-1` e `bolts_count=-1` sono **sentinelle di valore assente**, non lunghezza / 0 spit / numero rinvii. I nomi di area (`pathTokens` appiattiti) **non sono ID**: `parentSourceId=null` per tutte, nessun `same_as` derivato.

## Base conoscitiva integrale e gerarchia verificabile (senza scartare vie incomplete)

**Decisione di prodotto:** il catalogo conserva **tutti i 3.197 record di tipo `route`**, anche se mancano nome, grado o falesia verificabile. Le 2.446 vie complete già normalizzate rimangono un *sottoinsieme utile alla consultazione*, **non l'inventario nazionale complessivo**. I 751 record che non superano i gate della vista ricca non sono cancellati: vengono conservati nell'inventario completo, con ID OSM immutabile e valori mancanti `null`. I 3.197 itinerari comprendono 2.627 con un qualche grado sorgente e 570 senza grado. Il database conserva inoltre le 67 aree, i 3.139 record `crag` e 18 `route_top`, per **6.421 record OSM verticali censiti in Italia**: non sono altrettanti siti distinti o 18 soste certificate.

`scripts/import_openclimbing_inventory_g0_v1.py` produce il JSON di origine `public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json`. Per ogni entità include `id` come `osm:<tipo>:<id>`, il tipo sorgente, nome e grado originali (o `null`), URL, coordinate indicative, lunghezza e numero vie se dichiarati, eventuali tag OSM di grado e riferimenti esterni (`wikidata`, `ref:*`, `website`) conservati **come indizi non verificati**, `parentId` della relazione OSM e membri dichiarati. **Niente matching per vicinanza o nomi simili**. Le tabelle utenti/ticks non vengono mai lette o esportate.

La relazione è un **grafo d'evidenza**, non una classificazione inventata:

1. Aree OSM `area` → record `crag` e altre sottoaree, solo se esiste una relazione esplicita della fonte.
2. `crag` → `crag` annidati: il sottoelemento è presentato come *possibile settore*, con identità editoriale da confermare.
3. `crag` → tutte le `route` collegate dalla fonte, **incluse vie senza nome o grado**. Se la stessa via è esplicitamente membro sia della parete sia di un sottoelemento annidato, la consultazione privilegia il nodo più specifico della gerarchia documentata, senza duplicare il conteggio.
4. Più genitori incompatibili, solo area e assenza di relazione diventano gruppi diversi, sempre mantenendo ID e metadati della via. I legami ambigui sono segnalati come *possibili* e non contano come vie univocamente attribuite a una falesia.

Il frontend della pagina `/falesie/` legge entrambi i cataloghi OSM, ma usa **l'inventario integrale per mostrare quantità e vie**; i gradi e range derivati rimangono esplicitamente limitati alle vie dotate di grado comparabile. Un grado mancante è mostrato come **«Grado non censito»**, mai supposto. La ricerca per nome comprende le vie collegate alla falesia. Una sezione di revisione rende consultabili anche le vie ancora orfane o ambigue; OpenBeta rimane una raccolta indipendente, senza falsa riconciliazione per omonimia.

**Regola futura per unire altre fonti:** partire da ID dichiarati dalla nuova fonte (ID OSM diretto o crosswalk verificato), conservare tutti i record originari e le provenienze per campo. Se una nuova fonte attribuisce un grado a una via OSM incompleta, creare una proposta di arricchimento datata e confrontabile, non sostituire tacitamente il grado o creare una nuova via solo per somiglianza del nome.

## Livello di pubblicazione

I JSON **source-only G0**, con flag `seoIndexable=false`, `individualPagesAllowed=false`, `isPublishedG1=false` e `isPublishedG2=false`, sono:

- `public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json`: **inventario integrale** di aree, falesie, vie anche incomplete e riferimenti `route_top`, con genitori e indizi OSM sorgente.
- `public/data/atlas/climbing-openclimbing-routes-source-g0-v1.json`: falesie con almeno una via verificata attraverso un legame di fonte, liste di via e gradi, contatori di vie censite **distinti** da `routeCountReported`.
- `public/data/atlas/climbing-openbeta-routes-source-g0-v1.json`: vie OpenBeta italiane indipendenti, senza parentela verso OSM né posizione inventata.

La navigazione riusa la vista `/falesie/`, la stessa mappa `AlpineAtlasMap` e ora un unico modulo `ClimbingSourceDossier` per tutte le entità censite. **Ogni via, anche priva di grado o nome, possiede una scheda G0 individuale e un deep link stabile di origine** `/falesie/?via=<sourceId>`; aree, falesie e possibili settori annidati usano `/falesie/?luogo=<sourceId>`. La pagina host resta HTML statico `noindex` e le schede sono consultabili con rendering React, **senza generare 6.421 pagine SEO o inventare slugs editoriali**. I permalink parlanti `/vie/<slug>/` saranno assegnati **solo** dopo riconciliazione G1 e quality gate G2, con alias conservati. I gruppi di area/falesia espongono tutte le vie OSM collegate, non soltanto quelle con grado; le attribuzioni ambigue restano classificate come possibili. OpenBeta compare separatamente. **Nessuna scheda G2, indisponibilità di media autorizzati, stato apertura, sicurezza di chiodatura/corda o accessi dedotti**. Non sono importati testo guide, fotografie o l'intero DB SQLite; **le tabelle relative a utenti/ticks dell'upstream sono ignorate**. I dati OpenClimbing derivano da **OSM/ODbL** e non vanno duplicati come una fonte indipendente.

## Verifica release e incremento

`.github/workflows/verify-climbing-rich-source-schema-v1.yml` scarica soltanto per i pilot, verifica schema reale, integrità, campione Italia e importazione, conservando artefatti **minimizzati** (solo route G0 e audit) per 14 giorni. `.github/workflows/release-climbing-route-rich-g0-v1.yml` esegue test offline e release iniziale su merge di main, poi mercoledì 04:29 UTC. OpenClimbing e OpenBeta sono due provider indipendenti: se uno fallisce, l'altro può essere pubblicato solo dopo gate completo; se falliscono entrambi, nessuna release. Precedenti fatti mutati sono trattenuti in review e non sovrascritti in automatico. Il bot fa commit esclusivamente dei due JSON e dispatch esplicito del deploy Pages.

**Sequenza G1/G2 successiva:** controllare evidenza esatta della falesia e gerarchie settore/route, disambiguare omonimie, rendere permalinks stabili con alias, arricchire numero vie/range/roccia/esposizione e restrizioni da portali ufficiali, preparare testi originali, revisionare licenze di ogni media, solo poi candidare SEO. Verificare ogni pagina con UI 42/58 e mobile; non fare auto-G2 per 2.446 route per il solo fatto che hanno un grado.

## Copertura tecnica reale e collegamenti geografici (audit 29/11/2026)

Il calcolo `python scripts/audit_climbing_fields_v1.py` utilizza i JSON effettivamente presenti in `main`, non campioni: 3.197 vie OSM, **3.094 con nome**, **2.627 con grado**, **1.867 con lunghezze min/max**, **85 con tag `climbing:bolts` letterale** e **2.638 con almeno un genitore `crag` OSM dichiarato.** OpenBeta: 64 vie Italia, 45 con grado, **0 con lunghezza positiva** e **0 con numero spit valorizzato** nell'export attuale (i `-1` sono sentinelle). Rinvii consigliati, stato sicurezza delle soste e corda non sono rilevabili in modo affidabile: campi **Non disponibile**, non 0 e non derivati da spit.

Il nuovo pannello tecnico riutilizza componenti generali `DetailJumpNav`, `AlpineAtlasMap`, `NearbyAtlasPlaces`, `loadAlpinePlaces` e `straightLineKm`. Proietta rifugi, bivacchi e paesi già censiti entro 12 km come **luoghi geograficamente vicini in linea d'aria**, non come accessi diretti o strutture effettivamente raggiungibili dalla falesia. Nessun dato di cammino, parcheggio, apertura o protezione è dedotto dalla prossimità. La navigazione bidirezionale conserva aree, sottoaree, crag annidati/settori candidati e singole vie come entità separate con ID OSM o UUID OpenBeta.

**Fase successiva, senza bloccare altri importatori:** verificare un sottoinsieme di falesie con dati territoriali specifici, identificare i settori effettivi, associare puntualmente la fonte ufficiale alla stessa entità e documentare roccia/esposizione/accesso/restrizioni; solo dopo aprire permalinks editoriali G1/G2 e SEO. L'importatore viene considerato strutturalmente chiuso dopo schede + regressioni, mentre l'arricchimento continua in lotti separati.

## Test ripetibili

```bash
python -m unittest discover -s tests -p test_import_openclimbing_sqlite_routes_v1.py -v
python -m unittest discover -s tests -p test_import_openbeta_route_catalog_v1.py -v
npm run typecheck
npm run test
npm run build
```
