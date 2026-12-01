# CimaBecco V1 — piano operativo eseguibile

## Obiettivo e perimetro
Passare dai laboratori approvati a un **unico sistema di template React** per l'intero Atlante Cima Becco, con componenti visivi riusabili e logica di dominio isolata. La PR di design system non deve cambiare automaticamente homepage pubblica, sitemap, importatori o profili reali.

## Stato preesistente e dipendenze
- Prima integrazione parziale sul sito: `TerraFormaLanding`, `AlpineAtlasMap`, `SiteHeader` e tema opzionale già presenti su `main`. Il nome storico dei file **non è il nome del prodotto**.
- PR #251: lavoro interno su indici e dossier **in corso in un branch distinto**. Non sovrascrivere o duplicare i suoi interventi: riconciliare in una PR successiva dopo confronto sui file, sui test e sul merge-base.
- PR/importer CAI/Ferrate/Falesie attivi: modificarne **solo** gli adapter di presentazione dopo la stabilizzazione. Nessun job, cron, dato o fonte riscritto per adattarsi al tema.
- L'autenticazione e la community sono **funzionalità condizionate al backend**, non contenuti da simulare in produzione.

## Step 0 — Baseline & audit (P0)
- [x] Salvare laboratori UI e decisioni grafiche nel repo in cartella `docs/design/cimabecco-v1/`.
- [x] Fix demo: il profilo ripristina la copertina se il mouse lascia le attività, senza flicker nel passaggio tra righe; tap rimane selezionabile.
- [ ] Inventariare con conteggio verificato componenti legacy, route, differenze CSS e override nella working tree definitiva.
- [ ] Diff `main` ↔ PR #251 su mappe, shell e pagine; stabilire un solo branch di integrazione senza cherry-pick ciechi.
- **Gate:** screenshot di baseline per home, indice 2D, falesia, ferrata, CAI, profilo.

## Step 1 — Fondazioni del tema (P0, iniziato)
- [x] Sorgente `src/cimabecco-v1/` con `AtlasShell`, `IndexTemplate`, `ActivitySpotlight` e CSS **scoped**; nessuna duplicazione dei dati.
- [ ] Inserire un solo ingresso della navigazione `Esplora` esistente nella floating nav; non creare un secondo menu o un secondo state manager.
- [ ] Riallocare `Wordmark` e gli strumenti esistenti nel left rail/media stage, senza modificare le URL.
- [ ] Portare token CSS originali in una sola sorgente e rimuovere i precedenti override dopo confronto screenshot. Evitare CSS cumulativo; consentiti file di compatibilità con obiettivo di eliminazione esplicito.
- **Gate:** layout 39/61 e 50/50, area destra `100dvh` desktop, 320→1440 px, keyboard e reduced motion, fallback no-WebGL.

## Tranche eseguita il 1/12/2026 — primo adapter live isolato
- [x] Il catalogo **falesie G1** usa gli stessi dati reali di `ClimbingCuratedPage`, senza nuova fetch o nuovo dataset.
- [x] `ClimbingIndexV1` collega `AtlasShell`, `IndexTemplate` e `IndexResultRow` alla mappa `AlpineAtlasMap` già presente.
- [x] La barra dei filtri resta **unica**: lo stesso `filterToolbar` viene montato nella vista corrente o nella V1 (mai due sorgenti di filtri).
- [x] La mappa usa le coordinate verificate e le foto già autorizzate; hover su riga e marker sincronizzato, senza `setStyle` o remount.
- [x] Anteprima `/falesie/?design=cimabecco-v1` con scelta conservata nel browser, reversibile con `?design=classic`. Nessun importatore o URL canonico modificato.
- [x] Test E2E aggiunti per 390/1440, mantenimento dell'istanza mappa, filtri nel rail e rollback.
- [ ] **CI ancora da verificare**, incluso WebKit. Il codice in un branch non equivale a rilascio o certificazione.
- [ ] Le schede interne, il 3D e le altre categorie non sono ancora collegate alla shell V1: affrontarle dopo la validazione di questo primo adapter.
- [ ] La PR #251 va confrontata **prima di integrare altre mappe**, non confondere i due temi e non unire entrambi senza riconciliazione.

## Step 2 — Indice unico (P0)
- [ ] Adapter di categoria da `EXPLORE_CATEGORIES` e `homeHref` senza permalink alternativi; categorie disabilitate (palestre finché dati approvati) non diventano pagine finte.
- [ ] Una sola search/filter/list e una sola mappa persistente con dati di categoria; **hover non fa zoom/fit né rimonta il layer**.
- [ ] Migrarli tutti: sentieri, ferrate, falesie, cime, passi, laghi, rifugi, bivacchi, paesi, trekking, sezioni CAI, palestre quando dati reali.
- **Gate:** stesso scheletro DOM/CSS, selezione mappa ↔ elenco corretta, filtri in rail, test su dati veri e vuoti.

## Tranche 3 — indici geografici sul template V1
- [x] Una **sola** UI `AlpineExploreIndexV1` per `rifugi`, `bivacchi`, `paesi`, alimentata dai rispettivi controller e `loadAlpinePlaces()` esistenti.
- [x] Catalogo e filtri riusati: nessuna API, fonte, permalink o pipeline duplicata. La toolbar originale viene montata nella shell V1 oppure nella pagina classic.
- [x] Stage MapLibre `AlpineAtlasMap` a tutta altezza; foto reali e immagini topografiche dichiarate solo tramite `AlpinePlaceVisual`. Le schede mantengono URL `alpinePlaceLink()`.
- [x] Un layer d'evidenziazione **non clusterizzato** mostra la posizione reale all'hover anche quando i pin appartengono a cluster, senza cambiare zoom, direzione o centro mappa.
- [x] Filtri, ordinamenti e categorie rimangono nel rail. La preview della posizione selezionata dalla mappa è sovrapposta allo stage; il link apre la scheda.
- [x] E2E `tests/cimabecco-v1-alpine-index.spec.ts`: 3 categorie × 390/1440, persistenza DOM MapLibre durante la ricerca, assenza di overflow, cambio categoria e rollback classic.
- [x] Il test E2E viene eseguito dalla pipeline `review-ui.yml`, oltre alla suite falesie e CAI.
- [ ] **Verificare il risultato dell'ultimo run**; l'implementazione non costituisce da sola certificazione mobile/WebKit.
- [ ] Estendere lo stesso pattern a ferrate, sentieri, laghi, cime, trekking e organizzazioni quando il loro adapter restituisce coordinate/fonte verificate.

## Tranche 4 — indice CAI unico con gate G0/G1/G2
- [x] `CaiIndexV1` usa gli stessi `AtlasShell`, `IndexTemplate` e `IndexResultRow` delle falesie e degli indici geografici.
- [x] Il controller CAI originale continua a fare due sole fetch (`cai-organizations-v1` e censimento nazionale G0); **nessuna** nuova query o pipeline.
- [x] La ricerca è lo stesso stato `query` tra classic e V1, con paginazione di 60 e stesso filtro sul catalogo.
- [x] Ogni G0 viene etichettato *censimento G0* e apre **solo** la directory ufficiale CAI in una nuova scheda sicura; G1/G2 usa esclusivamente il permalink del dossier verificato.
- [x] Nessun pin per le sedi CAI senza coordinate verificate. Stage editoriale esplicito, non una carta geografica fittizia.
- [x] Solo immagini/stemmi `subjectVerified && reuseAllowed` per l'identità visuale.
- [x] E2E `tests/cimabecco-v1-cai-index.spec.ts`: 390/1440, ricerca con filtro vuoto, G0 esterno, G1/G2 canonico, classic rollback.
- [ ] **Verificare il run finale della CI** prima di dichiarare la categoria pronta a release.
- [ ] L'indice della palestra potrà condividere il template, ma solo dopo disponibilità del catalogo verificato e delle autorizzazioni gestore.

## Riconciliazione funzionale PR #251 (necessaria prima del rilascio)
La PR precedente è ancora **draft e indipendente** rispetto a CimaBecco V1; lo stato di mergeabilità può cambiare e non costituisce approvazione. Non inglobare il CSS delle vecchie varianti visive in CimaBecco V1. Il confronto codice indica modifiche condivise a `AlpineAtlasMap`, `ClimbingCuratedPage`, `CaiOrganizationsPage`, `src/main.tsx` e alle Actions; un merge cieco causerebbe regressioni.

1. Ricuperare separatamente il **comportamento cartografico** di `terrainCamera.ts` e la gestione delle quote di `mountainBasemap.ts` (curve reali `ele`, provider e fallback), con nuova nomenclatura CimaBecco V1.
2. Integrare nel solo `AlpineAtlasMap` finale le funzionalità di camera 2D/3D, DEM opzionale e preview cliccabili; preservare `highlightedPlaceSlug` di questa tranche e l'highlight naturale/falesie.
3. Recuperare `MapView.tsx` per gli indici sentieri/cime senza copiare la CSS `terraFormaInternal.css` o montare nuovi provider.
4. Verificare su veri luoghi foto, quota, 3D e marker; confrontare screenshot WebKit/mobile e ripetere la CI. Soltanto dopo riconciliare il resto della PR #251 e chiarire il suo stato.
5. Le modifiche storiche al branding della PR #251 sono superate: **nome pubblico e nuovi componenti = CimaBecco V1**.

## Tranche 5 — recupero cartografico selettivo dalla PR #251 (1/12/2026)

**Regola:** recuperare *funzioni*, non stili delle vecchie proposte, e non fare merge/cherry-pick integrali di una PR concorrente.

- [x] Confermata la baseline della PR #252: [Validate UI and alpine data #46631002650](https://github.com/MatteoCurro/cima-becco/actions/runs/46631002650) **success**, inclusi Chromium/WebKit.
- [x] **Step 1:** portato `src/map/terrainCamera.ts` con test `terrainCamera.test.ts`; il risultato è un punteggio euristico DEM, non clearance fisica misurata. Fallback a bearing corrente se dati DEM insufficienti/non finiti.
- [x] **Step 1:** riconciliati `src/map/mountainBasemap.ts` e `src/map/constants.ts`: controlli provider MapLibre unici, token `pk.` obbligatorio per Mapbox, OpenFreeMap/OpenTopoMap-R di fallback, curve vere Mapbox Terrain v2 `contour.ele` attive solo in V1 con cartografia topo. Nessuna quota sintetica.
- [x] **Step 2:** `AlpineAtlasMap` ha `presentation=index|home|detail`; indici 2D con nord in alto, DEM opzionale per home/dossier, controllo reversibile 2D; selezione camera da DEM solo sul dossier e solo con dati disponibili. Conservati `cbv1-alpine-hover`, marker settori/falesie, GPX, acqua e layer originali.
- [x] **Step 2:** popup documentato su punto e GPX della home soltanto con href **interno** verificato. Nessuna navigazione istantanea in V1 o costruzione di linee da pin. Il tema classic mantiene la navigazione e l'inquadratura originale.
- [x] **Step 3:** portata la cartografia light nella mappa `src/map/MapView.tsx` usata dagli indici sentieri; stessa scelta provider, nord in alto e 2D senza cambiare la logica di ricerca/routing.
- [x] **Step 3:** `AlpineAtlasPage.tsx` usa il 3D opzionale solo su dossier di luoghi/tappe/trekking quando è attiva la preview V1; il classic resta 2D. La home usa `presentation=home` e continua a consumare il feed territoriale/GPX esistente.
- [x] **Step 4 — test predisposti:** `tests/cimabecco-v1-cartography.spec.ts` (390/1440, index 2D, home 3D condizionato al token, dossier reale, classic, WebKit/Chromium) e snapshot QA come artifact `cimabecco-v1-cartography-qa`; plus `terrainCamera.test.ts` nel Vitest corrente.
- [x] Norme permanenti aggiornate in `docs/MODELLO_METADATI_E_LAYOUT.md` e `SPECIFICA_UI.md`.
- [ ] **Gate non superato fino al verde dell'ultima CI:** controllare typecheck, unit, build/SEO e browser V1 + regressione generale; verificare artefatti screenshot e disponibilità di tile esterne. I test automatizzati non sostituiscono il controllo visivo della resa reale delle isoipse con token pubblico.
- [ ] **Confronto finale PR #251**: restano da valutare separatamente gli adapter dei restanti indici e CSS non migrato; solo allora chiudere/rendere superseded la vecchia PR. La PR #252 resta draft, senza deploy.
- [ ] **Fine progetto**, oltre questa tranche: template unico per sentieri/ferrate/cime/laghi/trekking, dossier arrampicata/topo e home/3D visivamente approvati, profili/community con privacy verificata.

**Conferma esterna delle proprietà della sorgente:** [Mapbox Terrain v2](https://docs.mapbox.com/data/tilesets/reference/mapbox-terrain-v2/), [MapLibre Map API](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/). Mapbox resta provider opzionale soggetto a token, diritti e disponibilità della rete.

## Tranche 6 — Mapbox pubblico senza commit; ferrate e valichi nell'indice condiviso (1/12/2026)

- [x] Confermato che il deploy `.github/workflows/deploy.yml` usa già `vars.CIMABECCO_MAPBOX_ACCESS_TOKEN` come `VITE_MAPBOX_ACCESS_TOKEN`; il valore pk. ricevuto non è stato scritto nei file Git.
- [x] In `.github/workflows/review-ui.yml` aggiunta modalità manuale `mapbox_qa` (default **false**) per build real DEM senza moltiplicare traffico/costi nelle PR; validazione che la chiave sia `pk.`, senza stamparla.
- [x] `AlpineAtlasMap` espone soli attributi read-only di QA per layer `cbv1-contours` e fonte DEM: presenza layer != risposta HTTP delle tile. `tests/cimabecco-v1-cartography.spec.ts` controlla la compatibilità con e senza token.
- [x] Procedura di setup della repository variable e verifica provider in `docs/design/cimabecco-v1/MAPBOX_QA.md`. **Variabile già presente, confermata dal titolare:** il connettore GitHub non può leggerne o modificarne il valore. La CI PR prova il fallback; QA manuale con `mapbox_qa=true` e verifica finale dalle origin consentite.
- [x] `FerrataIndexV1` e `FerrataPage`: `AtlasShell` + `IndexTemplate` e **uno** stato esistente di ricerca/grado. G2 ufficiali e VieFerrate verificati con pin di *riferimento del giro*; 26 Cortina G0 nella stessa lista ma senza posizione/linea. Filtro grado esclude G0 per evitare false equivalenze; way OSM G0 come overlay opzionale non navigabile.
- [x] `NaturalPassIndexV1` e `NaturalFeaturePage`: 5 dossier G2 già presenti nel dataset `natural-features-v1.json`, punti e fotografie già validati; search e sort invariati, no camera reset, 3D del dossier facoltativo e classic intatto.
- [x] Suite E2E Chromium/WebKit per ferrate e passi aggiunte a `review-ui.yml`.
- [ ] **Verificare CI finale dopo queste modifiche:** test browser, CSS, TypeScript, unit, build e SEO. Documentare esattamente eventuali errori prima di estendere gli altri indici.
- [ ] **Mapbox online QA** da origin consentita, con confronto screenshot delle isoipse e dei rilievi 3D: impedire false dichiarazioni di visibilità finché il token non è configurato.
- [ ] **Passi successivi:** laghi (G0/G1/G2 separati), sentieri con geometrie GPX originali, cime e trekking/Alte Vie; falesie dossier/topo, home e profili da rifinire. Niente nuovi importatori o merge paralleli.

## Tranche 6B — QA visiva reale e correzioni di regressioni
- [x] Ispezionati gli screenshot prodotti dalla CI precedente con `cimabecco-v1-cartography-qa`: mappa vuota nelle catture premature, menu flottante troppo ingombrante e home V1 priva del focus.
- [x] Risolta la sovrapposizione fra `SiteHeader` flottante, CSS legacy da 89px e controlli `TOPO/SAT`: `src/cimabecco-v1/cimabecco-v1.css` usa uno scope più specifico e posiziona le toolbar fuori dall'area del trigger. Nessun nuovo menu aggiunto.
- [x] Identificata causa verificabile del focus mancante nei test: `home-editorial-v1.json` è prodotto in **`dist/data/` dopo `vite build`**, mentre l'E2E V1 avviava il **dev server** privo di tale asset. `.github/workflows/review-ui.yml` usa ora `CB_HOME_PREVIEW=1` per tutta la suite V1; le regressioni legacy continuano a usare dev server. Nessun feed inventato né pubblicazione del duplicato in `public`.
- [x] E2E della home adesso carica realmente la proiezione compilata (`policy=published-source-only`, territori non vuoti) ed esige almeno una riga di focus documentato.
- [x] E2E MapLibre attende lo stato sorgente (`data-cbv1-contours`) prima dello screenshot: un canvas DOM esistente **non** basta a dimostrare che la mappa è stata caricata.
- [x] Test geometrico a 390/1440 per trigger Esplora compatto e **non sovrapposto** ai comandi cartografici.
- [x] Diagnostica HTTP di base nella cartella screenshots QA: hostname, path e status richieste tile; mai query param o valore `pk.` nel report.
- [ ] **Gate:** confermare nuovamente tutti i test dopo il cambio del server E2E, ispezionare screenshot aggiornati e file `tiles-*.json`. Bloccare pubblicazione se il motore cartografico non renderizza sul target, senza sostituire i tile con immagini inventate.
- [ ] **Gate Mapbox:** la variabile GitHub è già configurata dal titolare e non deve essere sostituita; `mapbox_qa=true` da run manuale e prova finale dall'origine approvata. Non dichiarare attiva la sorgente fino a quel controllo.

## Tranche 7 — indice unico dei laghi e QA visiva (1/12/2026)

- [x] Confermato **verde** il run [46648585575](https://github.com/MatteoCurro/cima-becco/actions/runs/46648585575): unit, TypeScript, build, SEO, Python, Chromium/WebKit, browser responsive, 4 artefatti QA.
- [x] Ispezionati gli screenshot effettivi: indice rifugi con mappa OpenTopoMap e clustering visibile, menu Esplora compattato; limite noto nella disposizione controlli mobile. La home ora include un territorio reale, ma lo sfondo satellite Esri era vuoto nel runner senza pk.; impostato fallback **topo** V1 in assenza del token, senza toccare classic.
- [x] Dati laghi esistenti accertati: **2 G2** (`natural-lakes-v1.json`), **11 G1** (`natural-lake-points-g1-v1.json`), **396 perimetri G0** (`natural-lake-census-map-v1.json`), di cui **65** senza preview noindex. Nessun merge per nome/vicinanza.
- [x] `NaturalLakeIndexV1` usa il sistema `AtlasShell`/`IndexTemplate`/`IndexResultRow` già presente; la mappa persiste e mostra i dati originali: poligoni ufficiali G0, punti e perimetri G1, dossier G2. Filtro qualità G0/G1/G2 e filtri territoriali originali, stessi stati e stessi servizi.
- [x] URL G2 canonici, preview G1 noindex e G0 solo fonte. Per i **65 G0 senza pagina** la riga fornisce un pulsante semantico *evidenzia perimetro* anziché un permalink inventato. `IndexResultRow` ora supporta la stessa grammatica visiva con un'azione del pulsante accessibile.
- [x] Dossier laghi G1/G2 con 3D opzionale solo in V1 con DEM autorizzato; G0 rimane censimento 2D.
- [x] Test `tests/cimabecco-v1-lakes-index.spec.ts` per cataloghi reali a 390/1440, G0/G1/G2, coordinate, ricerca/ordinamento, mappa persistente e rollback, più screenshot CI.
- [x] Gate laghi: run 46652380496 verde. Screenshot esaminati; restano rifiniture mobile e verifica tile Mapbox da origine autorizzata, separata dai test localhost.
- [ ] Riconciliare la PR #251 a valle del confronto finale; nessun merge in produzione automatico.

## Tranche 8 — indice sentieri/GPX sullo stesso tema (1/12/2026)

- [x] Tranche 7 conclusa: run [46652380496](https://github.com/MatteoCurro/cima-becco/actions/runs/46652380496) **success**, con test laghi Chromium/WebKit, build, SEO e QA mobile/desktop.
- [x] Ispezionati gli screenshot laghi 1440/390: poligoni G0/G1/G2 visibili e reale mappa OpenTopoMap. In Chromium parte dei tile è arrivata dopo la cattura o è stata annullata durante i cambi camera; WebKit mostra risposte 200 e alcune cancellazioni di navigazione. Non sostituire i tile con immagini inventate né dichiarare un errore Mapbox senza prova dall'origine consentita.
- [x] Riusato il **solo `MapApp`** come controller per ricerca, fonte GPX, eventi di hover, pianificazione e selezione delle schede; `MapView` viene istanziato **una volta** in V1 oppure in classic.
- [x] `RoutesIndexV1` usa `AtlasShell`, `IndexTemplate` e `IndexResultRow` degli altri indici, con tracciati/thumbnail `RouteThumb`, bookmark, download GPX e dati di fonte.
- [x] `RouteFilterControls` estratto da `FilterBar`: una sola logica esistente per categoria, range dislivello/distanza/durata, preferiti/locali; montata nella toolbar classica o nel rail V1, senza duplicazione.
- [x] GPX curati mantengono l'URL `routeHref`/permalink statico; community/local usano il controller originale, senza falsi URL. Tipologie `ferrata/attrezzato` inferite dal nome sono marcate *da verificare*; nessuna via OSM/SAT/PAT G0 è promossa a percorso navigabile o grado CAI.
- [x] `MapView` conserva la geometria tracciata e il collegamento lista-hover; la nuova shell gestisce la vista espansa su azione esplicita, senza reframe a ogni hover.
- [x] `tests/cimabecco-v1-routes-index.spec.ts` aggiunto a `review-ui.yml`: veri percorsi, ricerca, filtri, mappa persistente, 390/1440, Chromium/WebKit, rollback classic, screenshot V1.
- [x] Prima suite sentieri `46657038605`: **70/72 browser verdi**, TypeScript/unit/build verdi. I due errori solo su `390px` Chromium+WebKit: `Expand map` invisibile, benché il bottone MapLibre fosse creato nel DOM. Causa: regola legacy `src/styles.css` `@media(max-width:899px){.map-expand-ctrl{display:none}}`, studiata per il toggle classic. Non era un problema dei dati né del DEM.
- [x] Fix scoped al solo `.cbv1-route-shell` dentro `@media(max-width:730px)`: ripristinata la visibilità del controllo MapLibre esistente. `MapView`, la callback `setMapExpanded` e la camera non sono stati ricreati; il classic a 390px continua a usare `.view-toggle`.
- [x] Test E2E aggiornato: asserisce sia la visibilità e funzionamento di `Expand map`/ `Show list` in V1 mobile senza ricreare il canvas sia l'assenza del controllo legacy nel classic mobile.
- [ ] **Gate:** verificare CI dell'ultimo commit, il test responsive e gli screenshot post-fix; non dichiarare completo prima del run verde. Poi cime/trekking.
- [ ] **Residuo grafico:** ripulire i filtri mobile e i vecchi override dopo confronto e conferma della resa su contenuti veri.
- [ ] **Step successivo:** indice cime con stesso template e coordinate documentate; poi trekking/Alte Vie, tappe e dossier topo.

## Tranche 9 — predisposizione indice Cime (solo analisi, in attesa del gate sentieri)

- [x] Verificata la **sorgente pubblicata reale** `data/atlas/summits-v1.json`: `releaseChannel=GEONAMES_SUMMITS_G2`, `isPublished=true`, **86 dossier G2**. Il validatore `summitByGeonames` richiede match GeoNames + Wikidata P1566/P625, foto riutilizzabile verificata e testo con licenza; deve continuare a essere l'unica soglia per il permalink canonico.
- [x] Verificato `data/peaks/index.json`: **24.518 righe geografiche raw**, indice leggero di 15 celle, overview 468 e top 74. Questo archivio **non** è un rilascio G2: non promuovere automaticamente record G0/G1 o creare SEO canonici per ogni punto.
- [x] `src/lib/worldPeaks.ts` già gestisce ricerca, tile caricati a vista, profili `worldPeakByCanonicalSlug` e arricchimento `withVerifiedSummit`; `src/components/SummitGeography.tsx` distingue quota primaria e secondaria e conserva il metodo della fonte.
- [x] Tranche 8 chiusa: [run 46661462552](https://github.com/MatteoCurro/cima-becco/actions/runs/46661462552) **success** anche in Chromium/WebKit a 390 px, incluso comando expand/restore originale di MapView. Niente merge.
- [x] `SummitsIndexV1` montato in `MapApp` usando gli stessi `AtlasShell`/`IndexTemplate`/`IndexResultRow` e la **stessa istanza** di `MapView` del tema classico. `/cime/` V1 apre sempre la vista cime, ignorando solo per questo URL l'eventuale ultima modalità sentieri salvata.
- [x] Riutilizzato `loadVerifiedSummitProfiles()` che espone il **medesimo Promise cache** di `worldPeaks.verifiedSummits`: 86 G2 già validati via `summitByGeonames`; nessuna seconda chiamata o validatore parallelo. Dossier `/cime/{slug}/` soltanto G2; 24.518 righe raw GeoNames restano cartografia fonte, i soli G0 caricati a vista possono essere inquadrati ma non ottengono URL canonici.
- [x] Audit release JSON: **86/86** geografie entro il perimetro approssimativo Italia/Alpi, **86/86** foto con riuso/autore/licenza, **86/86** quote numeriche e alias GeoNames. Questi sono controlli sul rilascio, non la prova dell'avvenuto download delle tile Mapbox.
- [x] `SummitFilterControls` riusa `ClimbCategories` esistenti ma limita la tassonomia V1 a cime, con lo **stesso stato** di preferiti, quota e foto; filtri e ordinamento G2/G0 propri del solo indice dichiarati esplicitamente come filtri della lista.
- [x] Stato `G2/G0` esplicito, foto solo se verificate e con attribuzione, quota source vs DEM senza inventare dislivello; cap geografico di visualizzazione approssimativo, **non** classificazione politica del confine. Hover solo evidenzia marker, inquadratura solo su comando esplicito.
- [x] `tests/cimabecco-v1-summits-index.spec.ts` in Chromium/WebKit 390/1440: rilascio G2 autentico, link canonici, G0 map-only, filtri, mappa stabile, fullscreen mobile e classic rollback; screenshot QA nella stessa cartella delle altre categorie.
- [ ] **Nuovo gate:** verificare la CI dell'ultimo commit e ispezionare gli screenshot cime. Solo dopo passare a trekking/Alte Vie e la rifinitura dei dossier cartografici.

## Gate condiviso — tranche 9 (cime), 10 (trekking) e CI rapida — 1/12/2026

- [x] Diagnosi basata sui log reali del run [46665633194](https://github.com/MatteoCurro/cima-becco/actions/runs/46665633194): **76/80 browser verdi**, 4 falliti solo su `cimabecco-v1-summits-index.spec.ts`. I due hover fallivano per **intercettazione da filtri sticky sovrapposti** alla prima riga; i due rollback classic perché **il canvas è volutamente nascosto in modalità elenco mobile**. TypeScript, 495 unit test e build erano verdi.
- [x] Fix strutturale condiviso in `AtlasShell.tsx`: spostati i filtri **fuori** dal pane che scorre. Un solo scroll delle righe, filtri persistenti senza intercettare click/hover. Nessuna personalizzazione per singolo indice; CSS `.cbv1-rail__filters` ora non sticky.
- [x] Test rollback classico delle cime usa il reale pulsante `Show map` (non forza una mappa a vista che il classic non mostrerebbe). Nessun cambiamento del classic.
- [x] CI `.github/workflows/review-ui.yml`: aggiunto `concurrency.cancel-in-progress` sulle PR per **cancellare le pipeline obsolete**; riuniti il test home pubblicata e tutte le suite indici V1 nello stesso Playwright con **una sola preview build**; i test classici rimangono nel gruppo separato su dev, così il loro ambiente non cambia.
- [x] `playwright.config.ts`: 2 worker indipendenti in CI anziché 1; 1 retry per guasto anziché 2 (con trace/screenshot). Manteniamo il gate completo prima del merge ma non eseguiamo 3 tentativi identici per ogni difetto strutturale.
- [x] **Tranche 10 Trekking** nello stesso lotto: `TrekkingIndexV1` usa `AtlasShell`/`IndexTemplate`/`IndexResultRow` e i `TrekProject` già caricati da `AlpineAtlasPage`. Ricerca, filtro tappe pubblicate, filtro GPX di fonte e ordinamento; URL `/trekking/{slug}/` originali.
- [x] Per la mappa Trekking, `loadTrekkingStageTrack` già memorizzato e validato carica **una singola tappa** esplicitamente selezionata: nessun merge di tappe e nessun tratto interpolato fra i segmenti OSM. Se il GPX manca resta una mappa topo di contesto con spiegazione esplicita, non una traccia inventata.
- [x] Il dettaglio trekking e le schede tappa, le relazioni e il tema classic rimangono invariati. Nuova suite E2E `tests/cimabecco-v1-trekking-index.spec.ts` per dati reali, 390/1440, filtri, anteprima di fonte, persistenza della mappa e rollback.
- [ ] **Nuovo gate condiviso:** attendere esito di TypeScript/unit/build e suite Chromium/WebKit dell'ultimo commit che contiene sia la correzione cime sia l'indice trekking; poi ispezionare i due set di screenshot. Nessun merge/deploy su `main` prima del gate.
- [ ] Solo dopo gate verde: rifinitura dettagli cartografici, legame alle tappe/rifugi, deduplicazione delle classi legacy e controllo 3D Mapbox dal dominio autorizzato.

## Tranche 11 — navigazione reale delle tappe, crediti centralizzati (1/12/2026)

- [x] Gate tranche 9+10 concluso: [run 46670935602](https://github.com/MatteoCurro/cima-becco/actions/runs/46670935602) **SUCCESS** su TypeScript, unit, build/SEO, browser Chromium/WebKit e screenshot congiunti.
- [x] Ispezionati realmente i 26 artefatti grafici: tutti gli indici usano il layout V1 desktop/mobile. Alcune basi cartografiche negli screenshot CI risultano incomplete o poco leggibili a causa della disponibilità dei tile esterni: controllo su origine autorizzata richiesto separatamente, senza modificare il modello geografico.
- [x] Nel solo adapter `TrekkingIndexV1`, elenco delle **tappe e varianti documentate** espandibile per singolo trekking: ciascuna tappa mostra titolo fonte, da/a e distanza SOLO se riferita, link alla propria scheda se esistente e pulsante GPX SOLO se `geometryPath` presente. Le varianti non sono equiparate alle tappe principali.
- [x] Cambio di tappa GPS nella stessa mappa `AlpineAtlasMap`, usando la cache `loadTrekkingStageTrack`. Una sola tappa alla volta: nessun assemblaggio di geometrie OSM e nessun dato interpolato. Collegamenti precedente/successiva compaiono solo se `sourceStageGraphJoinVerified` è vero e la tappa referenziata esiste nel progetto.
- [x] Coerenza con la bibbia §1.5: crediti individuali di foto rimossi dalle righe dell'indice laghi/cime, **non** dai metadati pubblicati, che restano disponibili per `/fonti-e-crediti/`. Test delle due categorie aggiornati.
- [x] Suite trekking ampliata con selezione di due diverse tappe GPX, identità di fonte distinta, persistenza dell'istanza mappa e chiusura del pannello.
- [ ] **Nuovo gate:** verificare la CI sul solo commit cumulativo della tranche 11 e controllare screenshot cime/trekking; non effettuare merge/deploy in automatico. Separare QA tile e Terrain/DEM dal dominio reale dal gate delle geometrie.

## Tranche 12 — monitor cartografico reale e screenshot verificabili (1/12/2026)

- [x] Run tranche 11: [46677558327](https://github.com/MatteoCurro/cima-becco/actions/runs/46677558327) **SUCCESS** su TypeScript, unit, build/SEO, browser Chromium/WebKit e responsive.
- [x] Screenshot scaricati e ispezionati: alcuni stage Cime/Trekking erano visivamente quasi vuoti anche quando i test controllavano solo la presenza del contenitore. Non dichiarare questo un malfunzionamento del provider senza dati sulle tile della **specifica pagina**.
- [x] Verificata la documentazione pubblica di MapLibre: `idle` scatta quando non restano tile richieste o transizioni, `areTilesLoaded()` controlla il caricamento delle sorgenti nello viewport. Non confondere style load, canvas visibile e immagine realmente utile.
- [x] `mapRenderHealth.ts` riusato **dallo stesso MapLibre** in Atlas e Explorer: stato `loading/ready/slow/degraded`, contatori fonte raster OpenTopoMap senza URL/token in DOM. Niente secondo renderer, nessun GPX sintetico e nessuna nuova API.
- [x] Atlante V1: se la cartografia ritarda o registra fallimenti ripetuti delle tile topografiche, avviso non bloccante con suggerimento di scegliere SAT tramite il selettore già esistente. Mappe e azioni non smontate.
- [x] E2E Cime e Trekking aggiornati: attendere uno stato di rendering concreto anziché limitarsi a `toBeVisible()`. Il test non finge successo di servizi terzi e documenta gli stati degrado/lentezza separatamente.
- [ ] Gate: verificare la nuova CI completa e le screenshot post-fix; confermare il mosaico cartografico sul dominio autorizzato per il token Mapbox. PR resta draft, nessun merge/deploy.

## Step 3 — Dossier dei luoghi e arrampicata (P0)
- [ ] `DossierTemplate` e moduli facts/media/related, mai una nuova pagina ad hoc per categoria.
- [ ] Falesie: stessa foto-topo versionata in lettura/editing; marker settore/via, linee selezionabili e tooltip accessibili; wizard in step e proposta moderata/storico.
- [ ] Sentieri/ferrate: geometrie originali, profili quota se misurati; rifugi/bivacchi/cime/laghi e correlati con identità verificata.
- [ ] Home: ripristinare separatamente animazioni della camera, rilievi 3D e condizioni meteo originali; mappa 2D topografica per indici, 3D opzionale per home/dossier. Supportare MapLibre/OpenFreeMap quando Mapbox non c'è.
- **Gate:** foto e geometry QA, mobile e WebKit, nessuna perdita nei permalink o nelle schede reali.

## Tranche 2 — navigazione, CI e organizzazioni CAI
- [x] Adeguata la suite `ui-layout.spec.ts`: «Con recapiti» è una faccetta condizionata alla presenza di dati; la navigazione deve essere contenuta nel rail, non estendersi a tutta la finestra quando la pagina usa una mappa a destra.
- [x] Aggiunto alla CI `tests/cimabecco-v1-index.spec.ts` per Chromium e WebKit, inclusa verifica di persistenza mappa e rollback classico.
- [x] Creato `OrganizationTemplate` 50/50 che compone i componenti già presenti: `AtlasShell`, `DossierTemplate` e `OrganizationFeed`. Ritorno all'indice esplicito, non URL inventati.
- [x] Adapter `caiBoardToFeed` fonte-verificata: news/corsi e date distinte, deduplica degli URL e test unitari.
- [x] Montato il template su vere schede CAI G1/G2 solo con `?design=cimabecco-v1`; il G0 resta senza scheda pubblica autonoma.
- [x] Foto/stemmi solo con permesso di riuso e soggetto verificato, altrimenti placeholder geografico senza pin o coordinate inventate.
- [x] Test E2E della scheda CAI con selezione da catalogo G1/G2 e ritorno alla grafica classic.
- [ ] **Le CI dell'ultimo commit vanno confermate**: lo stato del codice non equivale a test browser passati.
- [ ] Le palestre non dispongono ancora di catalogo pubblico/claim gestore verificato: riutilizzare lo stesso template senza creare schede dimostrative indicizzabili.
- [ ] Coordinare PR #251: conflitti attesi su `ClimbingCuratedPage`, `main.tsx` e sui nuovi punti d'innesto CAI; aprire una sola integrazione definitiva dopo review.

## Step 4 — Community e organizzazioni (P1)
- [ ] Profilo `ActivitySpotlight`: copertina iniziale, hover/focus/tap su attività, mappa solo con GPX effettivo/autorizzato; progressione e grafici senza valori inventati.
- [ ] CAI: bacheca `boardItems`, `courseListings`, `boardLinks` già disponibili, distinguere `publishedAt` da `startsAt`. Il feed precede i fatti amministrativi.
- [ ] Palestre: impianto e geolocalizzazione indipendente da società FASI; foto/logo, statistiche dichiarate dal gestore verificato e **setting versionati**, news/corsi/eventi con validità e fonte.
- [ ] Proposte utente, claim, badge e diario su backend separato dall'Atlante; tutti i record privati di default.
- **Gate:** autorizzazioni server-side/RLS, revoca, assenza di dati sensibili nell'hosting statico, graceful fallback senza API.

## Step 5 — CI, rollout, pulizia (P0)
- [ ] Browser: Chromium + WebKit a 320/390/768/1024/1440, test touch/keyboard/overflow/tooltip/sticky/screenshot 32k limite.
- [ ] CI: typecheck, unit, CSS, build, SEO, tests Python e smoke sul branch.
- [ ] Test cross-category: un solo IndexTemplate montato, camera stabile, immagini non attribuite per somiglianza, GPS privato non in Atlas.
- [ ] Reversibilità: `?design=classic` fino a signoff; nessun deploy senza CI verde e confronto mobile reale.
- [ ] Merge in lotti NON conflittuali; monitorare 3D, tempo di prima visualizzazione e memoria GPU.

## Invarianti invalicabili
1. Lo stile e le interazioni dei componenti sono indipendenti da dati/auth/map renderer.
2. Nessun nuovo CSS di override per verticali; estensioni tramite slot/config.
3. ID stabili: `atlasEntityId` diverso da `slug`; GPX user non modifica facts Atlas.
4. Foto, metriche, news e corsi solo se fonti/date/diritti realmente disponibili.
5. Le modifiche editoriale/claim non producono scritture Atlas automatiche; le pipeline già attive non si fermano.
6. Nessun cambio nel `main` senza verifiche complete e rollback definito.

## Criterio di completamento
Ogni passo si chiude con: codice sul branch, file interessati, prova su dati reali, test riproducibili, eventuali limiti dichiarati, PR pronta a revisione. La PR V1 iniziale è **fondazione**, non una dichiarazione di restyling completo.


## Tranche 13 — QA pipeline parallela e sicurezza toolchain (01/12/2026)

- [x] [Run 46690538437](https://github.com/MatteoCurro/cima-becco/actions/runs/46690538437): `verify-core`, `browser-v1`, `browser-classic`, `verify` **tutti success**. La nuova CI parallela risolve il precedente timeout aggregato, preservando il check protetto.
- [x] Scaricati ed esaminati **26 artefatti** (`cimabecco-v1-cartography-qa`): immagini 390/1440 Chromium/WebKit per Cime, Laghi, Rifugi, Sentieri, Trekking e Home, con quattro resoconti diagnostici HTTP. Alcuni mosaici raster restano parziali negli screenshot CI; i resoconti contengono sia HTTP 200 sia `ERR_ABORTED` / `Load request cancelled`. Sono eventi di rete/camera da distinguere da HTTP 4xx/5xx: non indicano da soli un disservizio permanente né autorizzano a dichiarare il rendering corretto in ogni contesto.
- [x] Vulnerabilità Windows di sviluppo: `cross-spawn 7.0.6` è transitiva di ESLint; override npm **7.1.1** e corrispondente lockfile aggiornati, con controllo esplicito dopo `npm ci` nel gate `verify-core`. La versione 7.1.1 include anche la correzione successiva alla 7.1.0; la CI del nuovo commit **deve ancora essere confermata**. La correzione non altera librerie runtime del portale.
- [ ] Prima del merge: verificare la nuova pipeline completa e il lockfile effettivamente installato; ripetere QA cartografico delle zone Cime/Laghi/Rifugi con tile disponibili sul dominio autorizzato; controllare DEM/isoipse Mapbox da origine consentita e la resa reale mobile.
- [ ] Seguono gli adapter dossier e le foto-topo falesie nel **solo** `DossierTemplate` comune, quindi home 3D e profilo, sempre senza importatori duplicati e senza copiare CSS della PR #251.

**Gate:** PR #252 draft; `main` e pubblicazione invariati. Nessun merge/deploy in automatico. Gli screenshot CI da soli non certificano la disponibilità delle tile esterne.

### Tranche 13B — header dossier falesia con template V1 condiviso (1/12/2026)

- [x] Il dossier G1 falesia/settore/via ora **riusa davvero** `DossierTemplate` per titolo, racconto, azioni e numeri quando `?design=cimabecco-v1`; il tema classico mantiene il proprio markup. Una sola definizione di dati/azioni, nessuna duplicazione di stato, GPX, mappe o URL.
- [x] I token tipografici V1 sono condivisi da `AtlasShell` e dai dossier standalone, con **un unico owner CSS**: non viene creato uno stylesheet per categoria.
- [x] La colonna fotografica conserva `ClimbingPhotoTopos` esistente, le linee OSM riviste, il selettore multi-foto e l'editor community; se la foto non è disponibile resta la mappa con provenienza verificata. Non si aggiungono immagini, linee o coordinate.
- [x] E2E Chromium/WebKit previsto nella suite climbing classica (dossier V1 a 390/1440, immagine verificata prioritaria, H1 singolo, sezione dati e rollback classico); nuovi PNG dedicati nello stesso artifact.
- [ ] **Nuovo gate:** l'ultimo commit deve superare la CI prima di considerare questa tranche validata. Il dossier completo conserva momentaneamente il `DetailLayout` comune con la propria colonna laterale: la successiva tranche riconcilia la shell interna, senza spezzare editor, storico e schede correlate.


### Tranche 14 — macro-lotto A, shell dossier realmente condivisa (1/12/2026)

- [x] Baseline c2b95f3483: [CI 46698829568](https://github.com/MatteoCurro/cima-becco/actions/runs/46698829568) **SUCCESS** su core, classic, V1 Chromium/WebKit e aggregatore `verify`; sicurezza separata verde.
- [x] Branch di integrazione `work/cimabecco-v1-macro-a-20261201` senza PR: preparazione di piu' cambi coerenti prima di un singolo push sulla PR #252, riducendo i 22 workflow PR attivati per commit. Non interrompe gli importer pianificati.
- [x] `DossierPageShell` usa la stessa `AtlasShell` 50/50 per organizzazioni CAI e falesie; un solo brand, menu fullscreen, ritorno all'indice, token e scroll. `DossierTemplate` rimane il solo owner dell'hero.
- [x] La stessa istanza React del contenuto e della colonna foto-topo e' riusata dalle due varianti V1/classic della falesia, senza clonare mappe, editor, ID o dati. Classic conserva `DetailLayout`.
- [x] Test E2E esteso con assert shell V1 unica, colonna foto-topo presente, ritorno all'indice e assenza di doppio `DetailLayout`. Da verificare nella CI del lotto finale.
- [ ] Effettuare review visuale su carta e topografia con token Mapbox reale dall'origine autorizzata; il workflow manuale `mapbox_qa=true` resta specifico a questo collaudo.
- [ ] Completare gli adapter degli altri dossier geografici e ottimizzare i workflow importatori `pull_request` solo dopo audit per ciascun dominio; non disabilitare controlli necessari con ignore generici.
- [ ] Gate per avanzamento PR: CI completa sul commit consolidato (core, WebKit/Chromium, classic) e screenshot mobile/desktop. Nessun merge/deploy su `main` prima del superamento.

- [x] Revisione navigazione: sui dossier V1 falesie il `SiteHeader` sticky e il menu categorie classici non si montano assieme al menu flottante della `DossierPageShell`. In classic restano invariati. Nuovi assert E2E per doppio header e rollback.


### Tranche 14B — adattamento dossier ferrate sul branch di preparazione

- [x] `ThemedDetailLayout` è un adattatore: con `?design=cimabecco-v1` monta `DossierPageShell`, con `?design=classic` torna all'originale `DetailLayout`, passando identici dati, children, mappa e coordinate.
- [x] Le tre tipologie esistenti di dettaglio ferrata (G2 ufficiale, G2 revisionata, G0 Cortina senza coordinate) condividono la shell; G0 mantiene esplicitamente lo stage senza pin, non diventa G2.
- [x] Un solo header V1 e navigazione reale; header/footer classici rimangono quando classic e non creano un secondo menu flottante.
- [x] Test browser aggiuntivi 390/1440 per dossier G2 e rollback classic. Verifica CI ancora da effettuare, non promuovere la PR prima del verde del lotto.
- [ ] In una successiva tranche sostituire l'hero legacy ferrate con `DossierTemplate` unico senza perdere metriche e avvisi di sicurezza.


### Tranche 14C — stesso adapter per dossier lago G2/G1/G0 (branch preparatorio)

- [x] `NaturalLakePage` usa il `ThemedDetailLayout` comune nei tre dossier disponibili: G2 con GeoNames/OSM e profilo, G1 con posizione o perimetro verificato, G0 con solo poligono di fonte e identità non riconciliata.
- [x] L'indice V1 resta immutato; il dettaglio V1 elimina un secondo header/footer e un secondo gutter. La modalità classic conserva interamente `DetailLayout`, filtri e URL.
- [x] Browser E2E G2 390/1440 e G0 documentale, con assert di stage, H1 singolo, rollback classic, overflow e assenza di doppio header. Il test CI sarà eseguito soltanto quando il lotto verrà promosso sulla PR.
- [ ] Portare poi lo stesso adapter alle schede rifugi/bivacchi/paesi senza annidare una shell dentro un'altra, rispettando le differenze nei componenti esistenti.


### Tranche 14D — alpine e trekking nello stesso layout, dati invariati (branch preparatorio)

- [x] `PlaceDetail` (rifugi, bivacchi, paesi/comuni), `TrekDetail` e `TrekStageDetail` riusano lo stesso `ThemedDetailLayout`; classic conserva il vecchio layout quando V1 non è attivo.
- [x] Un solo header/floating nav nel dossier V1, niente footer e gutter esterni annidati; ritorni alle categorie geografiche tramite `homeHref` reale mentre classic mantiene il comportamento precedente.
- [x] Foto, profili quota, metriche, relazioni, tappe e GPX sono renderizzati dai componenti originali senza nuovi importatori o geometrie concatenate.
- [x] E2E V1 dossier rifugio, bivacco, trekking con rollback, posizione mappa e controllo duplicazioni, integrati nelle suite che il browser runner già esegue. Gate CI ancora da lanciare sul commit del lotto.

- [x] Verificato `homeHref()` reale: i link di categoria dell'Atlante usano `/#rifugi`, `/#bivacchi`, `/#paesi`; il trekking usa `/#atlante/trekking`. Test dei ritorni basati sul router reale, non su URL /rifugi/ presunti.


### Tranche 14E — QA V1 parallela per unità funzionali (branch preparatorio)

- [x] Il gate pubblico `verify` mantiene identità stabile e ora richiede **cinque** job verdi: core, indici V1, cartografia V1, dossier V1, classic.
- [x] `browser-v1` testa home + indici di contenuto; `browser-v1-cartography` testa cime, trekking, DEM/diagnostica; `browser-v1-dossiers` testa esclusivamente le nuove schede marcate `@dossier`.
- [x] Ogni suite browser usa Chromium/WebKit e una build pubblicata con un solo preview-server per gruppo. Artefatti di errore con nomi diversi; nessun controllo obbligatorio viene disattivato.
- [ ] La modifica alla CI va verificata in Actions sul commit consolidato. Lo split non certifica automaticamente il rendering del terreno Mapbox sul dominio autorizzato.


### Prima del macro-step B/C — ripristino gate A (1/12/2026)

- [x] Diagnostica run #46707126447: core e classic success; i job V1 indici e cartografia hanno fallito prima dell'esecuzione browser per file spec malformati (duplicazione test/coda, `Unterminated string constant`). Non è evidenza di un difetto visivo del prodotto.
- [x] Ricostruiti integralmente gli ultimi tre test Playwright per ferrate, laghi e trekking, eliminando le sezioni duplicate, con matcher URL riusati dagli assert preesistenti.
- [x] Nuovo `scripts/check_browser_spec_syntax.mjs`: TypeScript parser su tutti i file `tests/**/*.spec.ts(x)`, blocca la CI in pochi secondi prima di scaricare Chromium/WebKit.
- [ ] Rieseguire i cinque gate sul commit che integrerà B/C; nessun merge finché ogni gate non è verde.


### Macro-step B — Home V1: ingresso cinematico e copertine reali mobile (1/12/2026)

- [x] La prima inquadratura della mappa parte zenitale solo in Home V1 con DEM attivo e motion consentito; l'effetto già presente in `AlpineAtlasMap` inclina la camera sul rilievo Mapbox senza cambiare centro, GPS o layer. Classic, indici, dossier e reduced-motion mantengono l'orientamento iniziale invariato.
- [x] Titolo e lista focus entrano con transizioni minime senza occultare testi; nessuna animazione indipendente del motore MapLibre, nessun GPX sintetico.
- [x] La copertina della zona, SOLO se ha una foto verificata, resta visibile anche sotto 730px; pannello meteo e controlli mappa rimangono separati.
- [x] Test unitari per tutte le transizioni della camera e assert browser mobile della foto condizionata alla reale presenza nel feed. Gate CI ancora da eseguire.


### Macro-step B — profili pubblici V1 (1/12/2026)

- [x] `ProfileTemplate` 50/50 riutilizza `DossierPageShell`, `DossierTemplate` e `useActivitySpotlight` esistenti. Attività mouse/focus mostrano l'anteprima, mouseleave ripristina la copertina; tap mostra una preview prima del link.
- [x] `PublicProfilePage` passa al tema solo le informazioni della proiezione Supabase `cima_public_profiles` filtrata `is_public=true`, e i soli salvataggi consentiti da `show_saved_routes`. Le query RLS non sono state modificate.
- [x] Lo stage senza una geometria autorizzata è editoriale e dichiara che il GPS non è disponibile; non costruisce tracce di fantasia o mostra diari privati. Il classic è identico al precedente.
- [ ] UI community di modifica/claim e archivio completo delle attività restano feature separate dal rollout grafico, non vanno simulate con dati non pubblici.


### Macro-step C — deduplica CSS e audit PR #251 (1/12/2026)

- [x] Le animazioni e gli override mobile della Home V1 sono stati trasferiti nel CSS canonico del tema. Il file storico `terraFormaOriginalScoped.css` è rimasto invariato; il bridge Terra ha mantenuto soltanto il supporto legacy.
- [x] Titoli, capoversi, sezioni e focus su tutti i dossier V1 ereditano la stessa gerarchia di design, senza toccare classic; l'estensione delle componenti progressiva evita breaking changes.
- [x] Nuovo controllo automatico dei token condivisi e ownership V1; enumerazione di tutti i test Playwright nuovi con `--list` prima di installare browser.
- [x] Audit differenze PR #251 vs PR #252: cartografia DEM, progetto Home, pannelli foto-topo e layout presenti nelle versioni successive della #252; non cherry-pickare l'intera PR #251. Vedere `RECONCILIAZIONE_PR251.md`.
- [ ] QA finale, screenshots e canary con origine Mapbox autorizzata; nessun merge finché core, classic, indici, cartografia e dossier non sono verdi sull'esatto commit.

- [x] Deduplicata la definizione dei token nel popup mappa V1: vengono ereditati dall'elemento `html.cb-cimabecco-v1` come ogni altro componente del tema. Il controllo CSS verifica che ci sia una sola definizione per token.
- [x] Test privacy V1: la scheda pubblica renderizza la shell condivisa, ma non legge `cima_public_saved_routes` quando `show_saved_routes=false`.


### Rientro da QA B/C — fix due gate (1/12/2026)

- [x] Run #46710784487: indici V1, cartografia Cime/Trekking/DEM e classic tutti verdi. 12/16 browser dossier superati, 498/499 test unit verdi.
- [x] I quattro fallimenti dossier sono tutti sul controllo dell'header classic dopo rollback. La scheda rifugio/bivacco canonica usa `AlpineExplorePage`, non `AlpineAtlasPage`: cambiato il test al selettore reale `.cb-explore-page > .site-header`, e corretto il difetto sottostante, ossia la doppia navigazione V1 (header classic e menu floating).
- [x] `AlpineExplorePage` sopprime header/footer esterni soltanto nel dossier V1 e mantiene il `SiteHeader` classico sulla scheda classic: niente salto o layer duplicati.
- [x] Il test unit `PublicProfilePage` ora verifica che ogni lettura sia solo nella proiezione autorizzata (`cima_public_profiles`) anziché imporre un conteggio di invocazioni di React, il quale può variare in StrictMode.
- [ ] Gate aggiornato da eseguire sul nuovo SHA prima del merge. QA Mapbox dal dominio autorizzato ancora aperto.


### Stabilizzazione pre-live — run #46717320502

- [x] Diagnosi dei sette workflow rossi (cime, laghi G2/G1/G0, valichi, community, audit foto-topo): tutti terminano sullo stesso test unitario `PublicProfilePage`; non risultano sette errori degli importatori.
- [x] Corretto il test: il componente storico `ClimbingContributionHistory publicOnly` legge legittimamente `climbing_approved_credits` per `author_id`; il mock riproduce la risposta, attende il render e verifica whitelist esatta dei due endpoint pubblici. I salvataggi non consentiti, `profiles` e le proposte `climbing_contributions` restano vietati. Nessun cambiamento a query, RLS o schema Supabase.
- [x] Il dossier job era cancellato durante `playwright install --with-deps` sul mirror Ubuntu, dopo il limite di 25 minuti, prima degli E2E. Solo quel job passa all'immagine ufficiale Playwright `v1.63.0-noble`, identica al lockfile, con check degli eseguibili Chromium/WebKit e timeout 35 min; gli altri job conservano il percorso già validato.
- [x] Il dettaglio V1 di rifugi/bivacchi mantiene header e footer legacy in loading/404, senza duplicarli quando la shell V1 è effettivamente disponibile.
- [ ] Nuova QA integrale sull'esatto commit; verificare anche la nuova immagine container (non certificata dal solo cambio YAML).
- [ ] Canary live e rollback: seguire `RUNBOOK_LIVE.md`; nessuna promozione del tema a default prima del controllo reale Mapbox.

- [x] Secondo riscontro sul run #46717320502: anche il job indici V1 risulta ancora nello step di installazione delle dipendenze, mentre il job classic ha raggiunto gli E2E e cartografia ha concluso. Applicato lo stesso container preinstallato anche agli indici; preflight condiviso in `scripts/check_playwright_container.mjs`. Nessuna modifica alle suite o ai gate obbligatori.

### Default V1 — promozione dopo deploy opt-in

- [x] Richiesta del titolare: V1 predefinito, mantenendo rollback classic. Il parametro non si perde normalmente (persistenza locale); vecchie preferenze e componenti legacy possono produrre discontinuità.
- [x] Resolver unico con chiave versionata, precedenza URL e gestione storage inaccessibile/valori invalidi; flag deploy esplicito separato da Terra.
- [x] Test unitari e test browser sulla build V1 default (home, deep link senza query, reload, classic e ritorno V1). Test della home classic esplicitato, nessuna eliminazione di copertura.
- [ ] QA, deploy e controllo effettivo sul dominio; migrazione residua dei componenti legacy e collaudo Mapbox separati.
