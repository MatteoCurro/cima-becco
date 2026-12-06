# Cima Becco — Analisi approfondita OSS climbing · Tranche 2/3

**Data:** 30/11/2026. **Stato:** ricognizione del sorgente e della documentazione, senza installazioni o modifiche applicative.
**Perimetro:** jossi87/climbing-web; lucien-chastan/oblyk e la nuova organizzazione Oblyk; Grantismo/climbing-grade.js.
**Regole sovraordinate:** MODELLO_METADATI_E_LAYOUT.md, ARCHITECTURE.md, COMMUNITY_PROFILI_E_SOCIAL.md, AGENTS.md.
**Registro principale:** [CLIMBING_OPEN_SOURCE_UTILITIES_ROADMAP_V1.md](CLIMBING_OPEN_SOURCE_UTILITIES_ROADMAP_V1.md).

## 1. Decisioni proposte

- **P0 Oblyk:** riferimento funzionale primario per la sezione climbing di Cima Becco. Replicare comportamento e organizzazione di mappe, schede, filtri, editor e relazioni territoriali, ma senza importare direttamente il codice AGPL-3.0.
- **P1 climbing-web:** riferimento tecnico per un editor topo su foto evoluto con SVG, curve e marker; riutilizzare i nostri componenti e scrivere codice originale (repo GPL-3.0).
- **P0 scale difficoltà:** scegliere come candidato principale @openbeta/sandbag (MIT, TypeScript) al posto di climbing-grade.js (MIT, JS legacy); prima pilot su gradi reali. Confrontare entrambi come verificatori.
- **P0 precisione:** distinguere i punti GIS realmente verificati dalle coordinate ereditate dai genitori; Oblyk può ereditare coordinate di settore/falesia per la via, che **non sono necessariamente l'attacco**.
- **Dati:** niente scraping, replica massiva di database, foto o guide sulla base della sola visibilità pubblica. L'API Oblyk richiede account, organizzazione e token; verificare termini e diritti per ogni tipologia prima di eventuale uso come sorgente.

## 2. Inventario e data delle verifiche

| Progetto | Stack | Licenza repo | Stato visto |
|---|---|---|---|
| [jossi87/climbing-web](https://github.com/jossi87/climbing-web) | React 19, Vite 8, TS, Leaflet, editor SVG, backend esterno climbing-ws | GPL-3.0 | Attivo, push 30/11/2026 |
| [lucien-chastan/oblyk](https://github.com/lucien-chastan/oblyk) | Vecchio Laravel/PHP | Verificare singoli moduli | **Archiviato**, push 2021; non usare come riferimento corrente |
| [oblyk/oblyk-app](https://github.com/oblyk/oblyk-app) | Nuxt 2, Vue 2, Vuetify, Leaflet, PWA | AGPL-3.0 | Attivo, push 30/11/2026 |
| [oblyk/oblyk-api](https://github.com/oblyk/oblyk-api) | Ruby on Rails, database MySQL, Meilisearch, Sidekiq | AGPL-3.0 | Attivo, push 29/11/2026 |
| [oblyk/app-user-doc](https://github.com/oblyk/app-user-doc) | Guida funzioni | MIT per repo | Documentazione complementare |
| [oblyk/oblyk-embedded](https://github.com/oblyk/oblyk-embedded) | Vue 3 / Vite, iframe e kiosk | Licenza da accertare | Push ottobre 2026; non prioritario |
| [Grantismo/climbing-grade.js](https://github.com/Grantismo/climbing-grade.js) | JS CommonJS, tabelle conversione, Jasmine | MIT | Package 1.1.1; ultimo push agosto 2022 |

Le date attestano attività GitHub e **non** qualità o completezza dei moduli. Non sono stati eseguiti test runtime dei repository esterni.

## 3. Oblyk — mappa e navigazione, analisi effettiva

### 3.1 Moduli sorgenti

- [LeafletMap.vue](https://github.com/oblyk/oblyk-app/blob/master/components/maps/LeafletMap.vue): motore visuale Leaflet con markercluster, GeoJSON, layer, popup on demand, filtri, selezione, posizione del sole, URL e stato camera.
- [pages/maps/crags.vue](https://github.com/oblyk/oblyk-app/blob/master/pages/maps/crags.vue): URL condivisibile con lat, lng, zoom e crag_id, fetch dati, dettaglio su selezione.
- [LeafletLayerSelector.vue](https://github.com/oblyk/oblyk-app/blob/master/components/maps/leafletControls/LeafletLayerSelector.vue): switch layer con salvataggio preferenza nelle 24 ore.
- [MapInput.vue](https://github.com/oblyk/oblyk-app/blob/master/components/forms/MapInput.vue): punto mappa con click, drag e reverse geocoding Nominatim; basi topo/outdoor/satellite.
- [CragsController](https://github.com/oblyk/oblyk-api/blob/master/app/controllers/api/v1/crags_controller.rb): generazione GeoJSON globale, filtri e contenuto locale (falesie, settori georeferenziati, parcheggi, sentieri di accesso, rock bars).

**Funzionalità concrete:**
1. Filtri mappe per disciplina, quota (sopra/sotto), esposizione cardinale e range gradi; stato dei filtri in storage locale.
2. Cambia layer topografico, outdoor, satellite con provider ESRI/Mapbox/CyclOSM: NON assumere che il satellite abbia etichette stradali sovrapposte, chiavi o tiles concesse gratuitamente.
3. Cluster falesie; un GeoJSON aggiuntivo viene visualizzato ad alto zoom (soglia 14 nel codice), con diversi tipi di feature e icone.
4. Context GeoJSON delle falesie con parcheggi, settori, accessi pedonali e pareti cartografate; popup dei marker arricchito dopo richiesta dati.
5. Vista condivisibile con query URL e memoria di centro/zoom, fitBounds della feature.
6. Click libero mappa: «magic card» e controller del sole con SunCalc, coordinate, data/ora, alba/tramonto e azimut dei raggi. **Non simula necessariamente l'ombra fisica del terreno/pareti**.
7. Picker posizione con marker trascinabile, indicazioni città/regione dal geocoder e verifica contro falesie già censite.

### 3.2 Come riprodurla esattamente sul piano funzionale in Cima Becco

Oblyk è Leaflet/Vue; Cima Becco possiede già MapLibre/React, MapView, AlpineAtlasMap, clipping, clustering e overlays. **Non migrare framework**: una mappa, una API di interazione e layer dinamici.

| Layer | Entity Atlas CB | Attivazione | Interazione | Qualità dati obbligatoria |
|---|---|---|---|---|
| Falesie/cluster | crag G1 | indice e zoom basso | hover/click popup e deep-link | coordinate verificate |
| Settori | sector G1 | zoom alto/dettaglio falesia | hover lista↔pin | punto proprio; niente ereditarietà presentata come punto esatto |
| Vie | route G1 | zoom molto alto/solo se verified | hover e click con stato persistente | ruolo e metodo del punto, GPS certo/non certo |
| Contorni delle pareti | rock_wall geometry | zoom alto | highlight per settore | LineString o poligoni realmente attestati |
| Parcheggi | parking | dettaglio | popup servizi/posizione | OSM/ufficiale verificato |
| Sentieri di accesso | approach_path | dettaglio | LineString e scheda dislivello | geometria verificata, relazione di accessibilità |
| Correlati Atlas | rifugi/cime/paesi/sentieri | filtro contestuale | link a dossier canonico | near diverso da reachable |
| Sole | orientamento+SunCalc | strumento opzionale | slider data/ora e azimut | direzione astronomica ≠ ombra certa |

**Interazioni obbligatorie:**
- Stato unico hoveredEntityId e selectedEntityId condiviso fra sidebar e MapLibre. Hover su elemento della lista = evidenza feature, senza spostare la camera a ogni mousemove. Click = selection persistente e focus con padding mobile.
- Click sulla mappa = evidenza della riga corretta e popup; click riga = elemento in mappa e URL aggiornato. Nessun puntatore virtuale se mancano coordinate verificate.
- FitBounds sulla geometria realmente presente; fallback al solo centro falesia con etichetta corretta quando settore/via non hanno GPS.
- Priorità immagine **Foto e vie** in presenza di topo verificati come già richiesto in CB; switch mappa chiaro, niente doppi scorrimenti.
- Viewport filtering e geometrie on demand; non mettere tutte le 22.888 schede G1 e tutti i correlati nel DOM o in un unico sorgente geospaziale pesante.
- Satellite + overlay strade/toponimi **solo se provider e termini d'uso lo permettono**, riutilizzando gli stili in uso anziché importare l'intera struttura di Oblyk.

### 3.3 Modello geografico e qualità

Oblyk: [crag_route.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/crag_route.rb) implementa latitude/longitude ricavandoli da settore o falesia; [crag_sector.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/crag_sector.rb) consente punti settoriali separati e li propaga alle vie; [approach.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/approach.rb) descrive linee con tempi e dislivelli.

CB invece ha già [climbingRouteGeo.ts](https://github.com/MatteoCurro/cima-becco/blob/main/src/lib/climbingRouteGeo.ts) e [climbingDossierMetrics.ts](https://github.com/MatteoCurro/cima-becco/blob/main/src/lib/climbingDossierMetrics.ts), che vietano la confusione fra coordinate del genitore e posizione autonoma. **È un punto in cui CB è più rigoroso e deve restarlo.**

Modello proposto, *non ancora migrazione*:
- climbingGeoFeature: entityId, featureType (crag/sector/route/rock_wall/parking/approach), geometry GeoJSON, geometryRole, coordinatePrecisionM, method, sourceId, sourceURL, license, confidence, checkedAt.
- approach: id, cragId, sectorId?, parkingId?, geometry LineString, distanceM?, positiveGainM?, reportedDurationMin?, estimatedDurationMin?, durationMethod, status/verification.
- orientation: value/cardinale, fonte e precisione; solarPosition derivata da lat/lng/istante ma senza presumere l'ombra.
- photoTopo: foto identificata/versionata, dimensioni/crop e path in coordinate relative alla foto, NON geografiche.

Non confondere rock bar (parete lineare), settore geografico e attacco via; i poligoni organici apparenti non sono confini pubblicabili se non verificati.

### 3.4 Struttura dei contenuti da Oblyk

Backend distinto: Crag, CragSector, CragRoute, Approach, Park, RockBar, Photo, GuideBookPaper, AscentCragRoute, UserCragDeclaration. Frontend con moduli specifici, non un blocco testuale generico. Una via multipitch ha sezioni con grado/altezza/bolt/ancoraggio/descrizione; la monolunghezza mantiene la propria identità.

Componenti principali:
- [CragRouteForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/cragRoutes/forms/CragRouteForm.vue): scheda e form per via e singoli tiri, tipologie e metadata;
- [CragForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/crags/forms/CragForm.vue): punto su mappa, roccia, pioggia, esposizione, stagioni, **falesie vicine candidate a duplicato**;
- [CragSectorForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/cragSectors/forms/CragSectorForm.vue): GPS settore opzionale, map picker e attributi;
- [ApproachCard.vue](https://github.com/oblyk/oblyk-app/blob/master/components/approaches/ApproachCard.vue): descrizione dell'accesso, lunghezza, dislivello e tempo;
- [GuideBookPaper](https://github.com/oblyk/oblyk-api/blob/master/app/models/guide_book_paper.rb): guide bibliografiche con autore, anno, editore e associazioni territoriali;
- [Photo](https://github.com/oblyk/oblyk-api/blob/master/app/models/photo.rb): media collegati alla singola entità, descrizione e informazioni sul diritto di riuso;
- [AscentCragRoute](https://github.com/oblyk/oblyk-api/blob/master/app/models/ascent_crag_route.rb): ascensioni e tentativi personali con note e stato.

In CB riutilizzare **DetailLayout 42% contenuti / 58% mappa**, DetailFacts, gallery, RelatedEntities, dashboard profilo e field schema condivisi. NON importare Nuxt, Vuetify, Rails o duplicare UI. Bibliografia guida come relazione editoriale, **non** download/copia automatica di PDF, topo o foto.

La presenza di has_paper_trail sul backend Oblyk non garantisce versionamento di ogni attributo: in alcuni modelli è condizionata alla variabile PAPER_TRAIL e copre sottoinsiemi dei campi. CB deve tracciare **tutte** le modifiche editoriali previste dalla propria Bibbia Community.

### 3.5 Wizard collaborativo Cima Becco ispirato a Oblyk

Quattro passi: **Identità → Posizione → Caratteristiche → Revisione**.
- Falesia: nome, tipo, punto tramite mappa, suggerimento falesie già presenti nelle vicinanze prima di creare; opzione coordinate avanzate.
- Settore: falesia parent, nome, GPS solo se realmente conosciuto, zoom alto sulla falesia, esposizione/roccia se noti.
- Via: settore verificato, nome, eventuale duplicato tra le vie, disciplina, grado e scala originari, lunghezza/altezza, tiri (solo quando documentati), spit e ancoraggi solo se dati verificati.
- Ultimo passo: diff con attributi attuali, fonte e motivazione; salvataggio bozza utente e invio a moderazione, RLS e storico, admin revert.
- Nessuna promozione di GPX, foto o correzione senza review a catalogo G1; nessuna duplicazione dei flussi di contribution già esistenti.

## 4. climbing-web: editor fotografico SVG

Fonte primaria: [SvgEdit.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/SvgEdit.tsx), [state.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/state.tsx), [MediaSvgEdit.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/MediaSvgEdit/MediaSvgEdit.tsx).

**Funzioni verificate nel sorgente:**
- Paths SVG composti da segmenti, curve quadratic/cubic Bézier e archi, punti e maniglie editabili, drag dei control points, update/undo.
- Zoom/pan indipendenti dalla pagina, geometria foto crop e conversione coordinate, interfaccia marker che mantiene dimensioni utilizzabili a zoom variabile, incremento risoluzione raster sullo zoom.
- Layer/marker di soste, ancoraggi, chiodi o protezioni trad, e annotazioni testuali; editor di singola via e strumenti relativi all'intera fotografia.
- Il sito è React/TypeScript ma **GPL-3.0**: copiare componenti non è equivalente a usare una libreria MIT.

**Progetto CB senza riscrivere il motore esistente:**
1. P0: aggiungere a ClimbingTopoDraftEditor zoom/pan coerente su touch e mouse, editing non distruttivo e versioning per foto originale.
2. P1: introdurre formato v2 per paths curvi e handle, mantenendo renderer compatibile con v1 (encodeTopoPath); non migrare automaticamente i dati già approvati.
3. P1: strumenti distinti linee, soste, spit, catene, chiodi, etichette, con origine dei simboli e disclaimer dei contributi non ancora revisionati.
4. P1: overlay per via, focus/hover sincronizzato con lista e scheda, linee multiple per singola foto, visibilità selezionabile.
5. P1: gestire il crop, la dimensione naturale della foto e WebP/raster responsive senza deformare coordinate delle linee.
6. P2: strumenti evoluti multipitch, solo dove esistono tiri realmente documentati.

**Gate editor:** test touch/mouse 375/390/1440, undo/redo e persistenza bozza, rendering v1 immutato, v2 stabile dopo zoom/resize, RLS, audit e moderazione.

## 5. climbing-grade.js vs Sandbag

| Proprietà | climbing-grade.js | @openbeta/sandbag | Scelta per CB |
|---|---|---|---|
| Licenza | MIT | MIT | Uso con avvisi di copyright |
| Attività rilevata | 2022 | develop ottobre 2026 | Sandbag più attuale |
| Linguaggio | JavaScript CommonJS | TypeScript con esportazioni di scale | Sandbag più integrabile |
| Metodo | tabella di equivalenze a posizione fissa | score/ranges e gruppi di conversione | Validare su corpus reale |
| Scale | French, Australia, South Africa, UIAA, Hueco, Font, British, YDS, Kurtyka | French, UIAA, YDS, Ewbank, Saxon, Norwegian, Brazilian, Font, V, Aid, WI, AI | Dipende da disciplina e copertura |
| Disciplina | modello universalGrade con mapping misto | limita conversioni fra categorie incompatibili | Obbligo di disciplina e scala esplicita |

Proposta: **GradeAdapter** centrale. Input: gradeOriginal, gradeSystemOriginal, discipline e preferredSystem. Output: displayGrade, conversionMethod, approximate, supported, error?; mai sovrascrivere l'originale. Distinguere scale sportive, boulder, trad/ghiaccio/aid. Non convertire difficoltà CAI/SAC/ferrate o le classi ironiche Cima Becco.

Preferenze: utente anonimo localStorage, registrato account Supabase con fallback, scelta distinta per disciplina; applicare a scheda, elenchi, ricerca, filtri, grafici e Libretto della Roccia. Ordinamento su score e scala noti **mai sulla stringa presentata**. Se scala incerta o conversione impossibile, mostrare il dato originale con etichetta chiara. Campione di test: francese 5a, 6a+, 6c/7a, 7b+, 8a; UIAA VI+, YDS 5.11a, Font 7A, V5; stringhe sconosciute/ambigue.

## 6. Matrice funzionalità → implementazione / test

| Ticket | Prio | Cosa sviluppare | Riutilizzo in CB | Condizione di accettazione |
|---|---|---|---|---|
| CB-C01 | P0 | Hover/click bidirezionale lista↔mappa | ClimbingCuratedDossier, AlpineAtlasMap, climbingSectorEnvelopes | Niente marker fittizi, focus click persistente; no camera-jitter |
| CB-C02 | P0 | Filtri geografici disciplina/quote/esposizioni/grado | MapLibre e filtri esistenti | Risultati coerenti con il grado originale e copertura |
| CB-C03 | P0 | Wizard di proposta map-first con dedup | ClimbingContributionPanel, ModerationPanel | Bozza versionata, RLS, diff, revert |
| CB-C04 | P0 | GradeAdapter e preferenza scale globale | climbingTechnicalMetadata, climbingDossierMetrics, account prefs | Originali intatti, fallback e coerenza grafici |
| CB-C05 | P1 | Accessi, parcheggi, pareti fisiche e geo relations | Map engine e RelatedEntities | Geometrie verificate; near non è raggiungibile |
| CB-C06 | P1 | Satellite con overlay strade/nomi | Un unico basemap module | Provider licenziato, leggibilità/resa mobile |
| CB-C07 | P1 | Editor topo foto v2 con curve, marker e zoom | ClimbingPhotoTopos, ClimbingTopoDraftEditor | Non rompere path v1 né revisioni approvate |
| CB-C08 | P1 | Bibliografia guide/topo con relazioni | media[], facts, RelatedEntities | Niente PDF/media protetti importati |
| CB-C09 | P1 | Cronologia modifiche audit e profilo | ClimbingRevisionDiff, History | Tutti i campi tracciati, admin revert |
| CB-C10 | P2 | Sole su data/ora e orientamento | MapLibre contextual overlay | Astronomia ≠ ombreggiatura reale |
| CB-C11 | P2 | Statistiche dei tick personali | AccountStats, ticks esistenti | Private default e pubblicazione opt-in |
| CB-C12 | P2 | Statistiche delle falesie e topografia | DetailFacts e istogrammi | Conteggi su fatti fonte attendibili |

**Pacchetto A:** C01+C03 e test C04, isolati in PR piccole (non toccare importatori e release manager). **Pacchetto B:** C02+C05+C06 dopo QA su basemap e sorgenti. **Pacchetto C:** C07+C08+C09, poi C10–C12. Prima di ogni migrazione di tassonomia, aggiornare la Bibbia canonica.

**QA trasversale:** lint, typecheck, unit e build, Playwright su 375/390/1440, no doppio scroll, foto prioritaria dove topo disponibile, zero variazioni a ID/slug/canonical esistenti, prestazioni mappe con molte feature, audit RLS e rollback. Misurare baseline prima di dichiarare percentuali di copertura GPS, foto, import o filtri.

## 7. Licenze, API, caveat sui dati

- **Oblyk AGPL-3.0:** riprendere idee di UX e requisiti; non copiare direttamente file AGPL nella codebase CB senza scelta di conformità e verifica degli obblighi di rilascio del sorgente.
- **climbing-web GPL-3.0:** codice originale per Cima Becco; il repository esterno è un riferimento di meccaniche.
- **climbing-grade.js/Sandbag MIT:** licenza più semplice, ma attribuzioni da conservare e audit della versione installata.
- **API Oblyk:** pagina ufficiale [API & Developers](https://oblyk.org/api-and-developers). La consultazione è descritta per progetti open-source/personali/studenti; occorrono utente, organizzazione e token. Non risulta da questo documento il permesso di ingest massivo permanente in CB né licenza uniforme per foto/guide/contributi. Prima di un connettore dati: termini, limiti rate, licenze record/media, provenance e modalità di caching.
- **Basemap:** Mapbox/ESRI/CyclOSM sono usati con configurazioni e attribuzioni di Oblyk, ma non danno al nostro sito chiavi/quote/diritti offline. Preferire basemap già presente in CB e validare eventuali overlay.
- **Foto:** ogni singolo media e topo ha diritti propri; non importare asset soltanto perché pubblici.
- **Community:** salite e feedback privati di default; modifica del catalogo tramite proposal revisionata e log.
- **Revisioni Oblyk:** paper_trail condizionale e selettivo su alcune colonne; non usarlo come garanzia di storico completo.
- **Sole:** SunCalc calcola la posizione del sole; senza DEM, geometria della parete e ostacoli non garantisce l'effettivo momento di entrata in ombra.

## 8. Prossimo approfondimento

**Tranche 3/3:** nandium/RouteMaker; theCrag/website e l'organizzazione theCrag (commit, branch, file cancellati, ricostruibilità e diritti separati); p00ya/climbing_ratings. Non copiare né distribuire materiale recuperato senza licenze.

## 9. Checklist fonti

- [Oblyk app](https://github.com/oblyk/oblyk-app), [API](https://github.com/oblyk/oblyk-api), [map renderer](https://github.com/oblyk/oblyk-app/blob/master/components/maps/LeafletMap.vue), [crag API](https://github.com/oblyk/oblyk-api/blob/master/app/controllers/api/v1/crags_controller.rb), [approach](https://github.com/oblyk/oblyk-api/blob/master/app/models/approach.rb), [crag route](https://github.com/oblyk/oblyk-api/blob/master/app/models/crag_route.rb), [form via](https://github.com/oblyk/oblyk-app/blob/master/components/cragRoutes/forms/CragRouteForm.vue), [API policy](https://oblyk.org/api-and-developers).
- [climbing-web README](https://github.com/jossi87/climbing-web/blob/main/README.md), [package](https://github.com/jossi87/climbing-web/blob/main/package.json), [SvgEdit](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/SvgEdit.tsx), [SVG state](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/state.tsx), [MediaSvgEdit](https://github.com/jossi87/climbing-web/blob/main/src/features/MediaSvgEdit/MediaSvgEdit.tsx).
- [climbing-grade.js README](https://github.com/Grantismo/climbing-grade.js/blob/master/README.md), [sorgente](https://github.com/Grantismo/climbing-grade.js/blob/master/climbing-grade.js), [Sandbag](https://github.com/OpenBeta/sandbag).
