# CimaBecco V1 — contratto del sistema visivo

## Identità
- Nome canonico: **CimaBecco V1**, non la denominazione provvisoria precedente.
- Direzione: minimalismo svizzero, editorialità di montagna, gerarchia forte; Archivo 900 titoli, DM Sans contenuti; accenti limitati a difficoltà/tag e feedback.
- Evitare bordi decorativi, card replicate, CSS per pagina con `!important`, testi piccoli privi di gerarchia.

## Studio 03/04 — revisione editoriale
- I due mockup CimaBecco prevalgono sui precedenti rapporti dimensionali. Fondo #F2F2EF, verde #1E4D3B, fucsia #ED2176 solo per selezione e azione primaria; righe e sezioni delimitate da filetti, senza contenitori decorativi.
- Impaginazione: gutter condiviso, titolo 36–64px, gerarchia di sezione 24–32px, metriche con numeri tabulari e label sopra il valore. Le liste usano un solo IndexResultRow; immagini solo se disponibili. Profilo altimetrico e mappa fino al bordo.
- Attribuzioni nel registro centrale, raggiungibile dal footer in ciascuna shell. Conservare attribuzioni non ancora coperte dal registro, crediti obbligatori del provider mappa, segnalazioni specifiche di chiusura, rischio e lacune del dato. Le avvertenze generali sono nella sezione Sicurezza.
- Il refactor non cambia URL, dati, publisher, renderer o gestione della mappa. Niente secondo tema o CSS specifico per entità quando esiste una primitiva comune.

## Grammatica dei template
| Template | Layout | Superficie destra | Controlli sinistri |
| --- | --- | --- | --- |
| `IndexTemplate` | 42/58 | mappa topografica 2D a tutta altezza | categorie, ricerca, filtri, elenco |
| `DossierTemplate` | 42/58 | foto-topo prioritario, poi foto/mappa/route; 3D opzionale | breadcrumb, fatti, contenuti, correlati |
| `OrganizationTemplate` | 42/58 | mappa sede/foto a tutta altezza | identità e feed prima dei dati operativi |
| `ProfileTemplate` | 42/58 | copertina → GPX al hover/focus/tap → copertina all'uscita | avatar, attività, grafici, progressi, privacy |
| `EditorWizard` | shell condivisa | foto-topo/map/selector coerente con scheda | cinque step con controllo bozza/versioni |
- Stage desktop: altezza disponibile sotto header da 64px; mobile mappa prima dei contenuti, altezza iniziale 62dvh ed espansione fino alla viewport disponibile sotto la navbar. Una barra fissa con logo ed Esplora e accessi diretti mobili a lista/scheda e mappa; categorie e filtri nel flusso naturale, senza secondo menu flottante. Gli indici sentieri/cime riusano il comando nativo MapView; le foto-topo scrollabili non vengono tagliate.
- Header comune a tutta larghezza, verde su desktop e chiaro su mobile: **riuso dell'Esplora fullscreen esistente**, account quando disponibile. Non coprire tooltip, marker o layer interattivi; overlay con focus management.
- Una singola origine `EXPLORE_CATEGORIES` e `homeHref`. La categoria non decide shell o stili. URL già pubblicate invarianti.

## Interazioni
- L'hover di riga/marker evidenzia oggetti, non aggiorna camera né altera i filtri.
- Nel profilo `activeActivityId` è *transitorio per mouse/focus*; quando il puntatore abbandona le attività ritorna cover. Su touch la scelta dell'attività resta fino a nuova scelta.
- Foto di topo: stesso `assetVersion` per lettura ed editor; coordinate relative alla foto originale e trasformazioni reversibili. Non ridisegnare la via su immagini casuali.
- Stage restituisce asset originale, attribuzione, qualità, fallback se assenti. Niente geometry fallback false.
- Map renderer dietro adapter per Mapbox/MapLibre; access token pubblico solo via variabili; niente dipendenza Mapbox obbligatoria sugli indici.

## Cartografia reale e politica del fallback
- **Unico renderer:** MapLibre. OpenFreeMap light vector per l'indice V1; OpenTopoMap-R resta il fallback topografico senza token; Mapbox è **solo un provider di tile**, mai un secondo renderer.
- Curve di livello: layer vettoriale `mapbox.mapbox-terrain-v2`, `source-layer: contour`, proprietà sorgente `ele` espressa in metri. Solo se token `pk.` disponibile, stile V1 attivo e mappa in modalità topo. Nessuna interpolazione da quote di rifugi.
- 3D: [Mapzen Terrain Tiles / AWS](https://registry.opendata.aws/terrain-tiles/) in `raster-dem` (Terrarium) e crediti nella mappa; indipendente dal token e dallo sfondo. In home un solo movimento lento dopo l’inquadratura editoriale, a quota di camera stabile, cancellabile al primo gesto e assente con movimento ridotto; se WebGL non è disponibile la UI indica la vista 2D. Indici sempre 2D, schede 3D reversibili. `chooseClearTerrainBearing` è una stima della visuale su campioni reali, non un rilievo/visibilità certificata.
- Cartografia: solo SAT 3D usa ortofoto senza nomi, strade o riferimenti di fondo. SAT 2D ripristina le annotazioni del provider; TOPO mantiene gli stessi layer in 2D e 3D. POI, tracce, indicatori Cima Becco e crediti restano disponibili.
- Meteo home: temperatura, condizione modellata e ora locale al centro della mappa da Open-Meteo; non è una previsione sul percorso. Le fasce alba/giorno/tramonto/notte si ricavano dai dati locali di alba e tramonto. Il chip passa a «In aggiornamento» mentre l’atmosfera conserva l’ultimo dato valido; il risultato nuovo interpola meteo e luce direttamente dal precedente, senza passare per una scena neutra. Solo dopo due errori l’atmosfera sfuma a neutro e il chip segnala indisponibilità; non si generano condizioni o orari fittizi.
- Matrice home: **SAT 3D** è l’unica combinazione con effetti (layer nativo MapLibre sopra l’ortofoto, sotto traccia e riferimenti Cima Becco). **TOPO 3D, SAT 2D e TOPO 2D** hanno soltanto chip/ora e spengono l’atmosfera subito. Nel fallback WebGL resta il chip sul centro della mappa raster; nessun effetto nei dossier. Con movimento ridotto la scena è statica, e la precipitazione animata si ferma a scheda nascosta o mappa fuori schermo e scala fino alla scena statica quando il rendering tarda ripetutamente. In home e nei dossier Alpini 3D un solo menu «Opzioni» accorpa carta e proiezione; gli indici conservano la scelta di carta senza introdurre 3D; i crediti restano separati e accessibili.
- Home: `presentation=home`, GPX originario non sintetizzato; preview solo se il controller fornisce un percorso di scheda interno verificato. Dossier `presentation=detail` soltanto V1; indici `presentation=index`, 2D e nord in alto.
- CimaBecco V1 è l’unica presentazione runtime. I temi precedenti sono recuperabili solo da Git; i parametri storici non modificano il tema.
- Hover listato → marker usa i layer già montati `cbv1-alpine-hover` / `cb-atlas-natural-focused`, non ricrea il canvas né aggiorna la camera; i click di selezione e «Inquadra» sono espliciti.
- QA: `src/map/terrainCamera.test.ts`, `tests/cimabecco-v1-cartography.spec.ts`, Chromium/WebKit 390/1440, screenshot in `build/cimabecco-v1/`; mai affermare che le tile esterne funzionino prima di prova visiva e di rete.
- Riferimenti tecnici ufficiali: https://docs.mapbox.com/data/tilesets/reference/mapbox-terrain-v2/ e https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/.

## Scomposizione tecnica
- **Presentazione**: `src/cimabecco-v1/AtlasShell.tsx`, `IndexTemplate.tsx`, `ActivitySpotlight.tsx`, `cimabecco-v1.css`. Componenti puri, slot e callback.
- **Controller**: pagine esistenti (`AccountPage`, `CaiOrganizationsPage`, `ClimbingCuratedPage`, `AlpineAtlasPage`...), che forniscono lo stato e gli adapter.
- **Domain**: `src/lib/` per cataloghi, GPX, auth, CAI e climbing; non inserire fetch nei componenti del tema.
- **Mappe**: `AlpineAtlasMap` e `MapView`; un solo motore per pagina, niente ricreazione per hover.

## Accessibilità e policy
- Hover equivalente a focus; mobile selezione esplicita, comandi ≥44px dove opportuno; `prefers-reduced-motion`; tastiera/ESC e focus ritornato dal menu.
- Activity, tick, foto e luogo di partenza privati di default; GPX non è prova di percorribilità; sicurezza e avvisi mai ironici.
- CAI feed prova la pubblicazione, non lo svolgimento del corso; la palestra può dichiarare vie/setting **con data** dopo claim e revisione.
- Nessun dato di esempio si trasferisce in build o SEO.

## Test obbligatori
1. Screenshot/DOM responsive 320, 390, 768, 1024, 1440.
2. Click/hover/focus/out e reset della copertina; nav sopra stage; filtri nel rail.
3. Mappe 2D/3D con token e senza token, GPU e WebGL disabilitati.
4. Typecheck, unit, CSS check, build, SEO e browser reali prima del merge.


## Consolidamento dei CSS V1 (macro-step C)
- Proprietario esclusivo delle regole di tema V1: `src/cimabecco-v1/cimabecco-v1.css`. Nessun nuovo override V1 in `terraFormaIntegration.css`, in `terraFormaOriginalScoped.css` o nelle schede legacy.
- `DossierPageShell` è la cornice 50/50; `DossierTemplate` governa titolo, contenuti e moduli. `DossierHero` è l’unica intestazione editoriale condivisa da dossier e template; i contenuti specialistici sono slot, non alternative di layout.
- Animazioni Home solo nel CSS V1, con `prefers-reduced-motion`. La fotocamera MapLibre non è una libreria di animazione parallela; `initialAtlasPitch()` governa soltanto il fotogramma iniziale.
- Verifiche automatiche: `scripts/check_cimabecco_theme.mjs`, `scripts/check_browser_spec_syntax.mjs`, registrazione Playwright `--list` PR prima di installare browser, `verify` verde su cinque job.

## Decisione di sostituzione integrale (1/12/2026)
La specifica runtime precedente è superata. Le cinque demo sono la fonte grafica vincolante. Il ramo di lavoro #255 è draft fino al confronto browser e alla chiusura dell'issue #254. Nessun recupero di CSS Terra Forma; classic soltanto nello storico Git.

## Bonifica delle stratificazioni grafiche (03/12/2026)
Rimossi dal repository e dagli import runtime i fogli `cimaPolish.css`, `cimaSystem.css`, `cimaWorkspace.css`. Le poche regole necessarie al posizionamento di controlli, mappe, gallerie e dati acqua sono ricostruite nel CSS V1, con gli stessi token; le regole del precedente landing layout sono rimosse da `design.css`. Il CSS condiviso residuo per form, dialog, ricerca, GPX, account e altri componenti funzionali rimane: non costituisce un tema alternativo. Vietato reintrodurre i tre strati eliminati. La verifica della navbar distingue la barra mobile a tutta larghezza dal comando desktop compatto, mantenendo il controllo di non sovrapposizione ai comandi della mappa.

## Direttiva architetturale: tema unico, mobile-first — 03/12/2026
Le cinque demo statiche approvate sono il riferimento grafico vincolante. Il tema è un sistema di presentazione unico, indipendente da controller, dati, importatori, autenticazione e cartografia. Eliminare gli strati storici prima di riassociare gli stili mancanti; eventuali imperfezioni grafiche transitorie sono accettabili, senza perdere dati o comportamento.

- **Nessun vincolo numerico sulle righe CSS.** Le 500–600 righe erano un esempio di semplicità, non un target obbligatorio né un gate. Non comprimere, minificare artificialmente o accorpare responsabilità eterogenee per raggiungere un conteggio.
- **Mobile-first:** base CSS a colonna singola, dimensioni fluide, spaziature e controlli accessibili, ordine DOM coerente con lettura e tastiera. Estendere con media query min-width o container query soltanto quando lo spazio lo consente. Desktop aggiunge la composizione split e gli elementi non essenziali, senza duplicare template o usare override a cascata. Le eccezioni max-width devono essere motivate da esigenze reali, non dal recupero di un layout desktop.
- **Sistema di classi e componenti:** token comuni per colori, tipografia, spazi, bordi e livelli; primitive row/column/grid/split con direzione, allineamento e comportamento di wrapping espliciti; classi semantiche di componente per header, pulsanti, filtri, card, metriche, sezioni, form, mappe. Varianti tramite modificatori o props, non tramite selettori specifici per singole categorie. Ogni regola deve avere un proprietario individuabile e risultare modificabile a mano. Un solo componente per una funzione visiva.
- **Separazione:** i controller/domain gestiscono stato, fetch, dati e comportamento; template puri ricevono slot/props; niente CSS inline per la composizione statica. Conservare solo stili dinamici indispensabili (es. coordinate topo) come parametri tipizzati.
- **Sequenza:** in questa fase soltanto bonifica circoscritta, senza grandi riscritture. Rimossi i due componenti di presentazione HomeEditorial e TrailHero e i rispettivi fogli CSS; mantenuta la logica dati in src/lib/homeEditorial.ts e il controller HomeV1. Consolidare le verifiche su campioni mobile e desktop, senza moltiplicare pipeline o test equivalenti; non sopprimere i controlli funzionali esistenti.
- **Stato verificato:** il foglio V1 attuale è ancora desktop-first (28 media query max-width e nessuna min-width al commit b4f3bed); la direttiva mobile-first è un requisito di evoluzione, non una migrazione già completata.

### Fondazione CSS e componenti tecnici protetti
Il mini-framework proprietario `src/cimabecco-v1/layout.css` contiene scala spaziature, utility cb-gap/p/px/py/mt/mb, cb-row/column/wrap, allineamenti, griglia e split mobile-first. Non introdurre Bootstrap integrale o Sass senza un beneficio concreto. Adottare le classi durante la riassociazione dei template, non tramite un nuovo livello di override. Il profilo altimetrico è il primo componente associato: `src/components/elevationProfile.css` conserva la geometria di assi, tooltip, guida, indicatori di trim e touch-action pan-y; le coordinate dinamiche restano nel componente SVG. Prima di rimuovere styles.css/design.css, censire e trasferire le regole funzionali di MapLibre (dimensionamento, controlli, marker, popup), GPX (drag/trim), grafici, overlay e modali (focus, scroll, visibilità), topo fotografici (canvas/SVG allineati, zoom, pointer-events, touch-action), editor e form. I CSS già specialistici (alpineMap.css, climbingPhotoTopos.css) non vanno cancellati indiscriminatamente: isolare la meccanica, poi riassociare la veste grafica al tema. Nessun cambio della logica di calcolo o sincronizzazione cartografica.

## Completamento del tema — piano in due macro-step (03/12/2026)
Baseline: PR #258 integrata in main, tutti i workflow verdi. Le cinque demo in labs sono già versionate: 00 kit per tipografia, indici, dossier e righe; 03 per nav; 00-falesie/01/02 per editor, profili e organizzazioni. Nessun nuovo design. (1) Bonifica: isolare la meccanica specialistica residua nei componenti, eliminare gli stili della presentazione precedente, usare un'unica fonte dei token e le utility del tema. (2) Riassociare le classi delle demo agli stessi template React, mobile-first, con verifica visuale campionata in un solo ciclo, mantenendo i gate funzionali già esistenti. SCSS è la sorgente modulare desiderata: tokens, mixins, utility, base, layout, componenti, template; non introdurre un secondo tema o una dipendenza senza lockfile riproducibile. In questa PR la shell condivisa passa realmente a mobile-first; i titoli e lead di home/indice derivano dalla stessa scala della demo 00, le direzioni home e rail usano le utility comuni. La migrazione SCSS e l'eliminazione integrale di styles.css/design.css non sono ancora complete. Nessuna modifica a controller, mappe, dati, GPX o editor.

### Bonifica consolidata della PR #259
Ripristinato il blocco token eliminato accidentalmente dal primo commit, che applicava la shell anche alla radice HTML; i token ora vivono nel solo tokens.css e tutti gli alias di palette e font condividono la stessa sorgente. Rimosse le due sovrapposizioni grafiche salvia/punk a fine design.css; mantenuti i soli stili effettivi per route, badge e controlli cartografici, ricondotti ai token e alle spaziature comuni. Dossier, righe e wizard riutilizzano le primitive layout; nessun cambio dei dati o degli handler. Il CSS dei componenti tecnici rimane. Il gate esistente controlla anche che la shell non venga mai assegnata alla radice HTML. Sass non ancora installato: registry npm irraggiungibile nell'ambiente di modifica; non alterare package-lock senza generazione verificabile.

### Riscontri mobile dal sito pubblico (03/12/2026)
Riferimenti di accettazione: screenshot IMG_2083–2088. Azione «Fatta?» allineata al margine destro; metriche orizzontali su tutta la larghezza; informazioni cartografiche nel corpo informativo, non nella superficie mappa; frecce SVG anziché emoji iOS; espansione con icona e nome accessibile, controlli mappa compatti e crediti accessibili tramite attribuzione MapLibre. Foto-topo mantiene scroll specialistico, mappa pura usa stage espandibile. Non alterare conteggi, relazioni, geometrie, attribuzioni o salvataggi community. Verifica con la suite esistente, senza pipeline intermedie.

### Consolidamento dei dossier e delle regressioni mobile
Eliminate le definizioni locali di metriche, fatti, intestazioni e navigazione contestuale in rifugi e comuni, a favore dei componenti condivisi. Tolte le regole del precedente wrapper falesia e gli stili residui del vecchio TrailHero. I font dei dossier usano i token head/body, senza palette tipografiche parallele. Corretto il dimensionamento dello stage solo-mappa delle falesie: la regola del vecchio contenitore non deve annullarne l'altezza. La suite esistente usa il nuovo header canonico, verifica la provenienza aprendo il pannello informativo e controlla la larghezza delle metriche e l'allineamento del bottone Fatta. Sass non ancora installabile: npm view sass ha restituito EAI_AGAIN per registry.npmjs.org. Non dichiarare conclusa la bonifica dei fogli globali né la parità visiva prima del controllo browser.

### Macro-intervento fogli globali e composizione
Rimossi 44 blocchi relativi alla home ritirata (tab, tile, promozioni, see-all) e 5 selettori obsoleti da regole condivise; 2 duplicati esatti nel medesimo contesto CSS. Il reset e le proprietà HTML hanno un solo proprietario, base.css; tokens.css contiene anche le dimensioni necessarie ai componenti ancora attivi. mapControls.css isola i controlli comuni MapLibre senza alterarne gli handler. Dossier e colonna foto/mappa usano cb-column. Non dichiarare ritirati styles.css/design.css: contengono ancora componenti funzionali della navigazione fallback, GPX, account, ricerca, risultati e modali. Questi richiedono ulteriore consolidamento, non una semplice rinomina. La conversione Sass resta subordinata a lockfile riproducibile.

### Interfaccia cartografica discreta (03/12/2026)
Provider pubblico unico Mapbox se il token è configurato; il fallback senza token rimane OpenFreeMap/OSM. VITE_MAP_TILE_PROVIDER è la configurazione centralizzata, da esporre in futuro esclusivamente nella console di amministrazione; nessuna preferenza provider per utente. TOPO/SAT sempre disponibili, opzioni 3D/reframe/sentieri/acqua in disclosure nativa chiusa. Titoli cartografici duplicati accessibili ai lettori di schermo ma non sovrapposti alla mappa; note e legenda nel corpo consultabili su richiesta, attribuzioni MapLibre intatte. Menu Esplora con frecce SVG e gutter. G0/G1/G2 restano nel modello, nei gate e nei dati di provenienza; non sono classificazioni editoriali da mostrare al pubblico. Nessuna promozione di record, nessuna eliminazione delle note di sicurezza: spostarle nelle fonti o dettagli espandibili. Home mantiene la copertina e meteo approvati, senza le didascalie tecniche ridondanti.

Completamento #260: menu hamburger e chiusura SVG, gutter desktop comune a nav e selettori, opzioni aperte verso l'alto, legenda acqua all'interno del pannello, legenda laghi nel rail. Test catalogo verificano href reali, filtri e noindex invece delle etichette tecniche rimosse.

## Conversione SCSS e bonifica consolidata — 03/12/2026
Un solo tema, sorgenti in `src/cimabecco-v1/theme/`: foundation.scss (token, reset, moduli di interazione e presentazione), utilities.scss (mappa Sass delle spaziature, mixin breakpoint e generazione delle utility), theme.scss (shell, componenti, cataloghi, dossier, home e navigazione). Ritirati fisicamente styles.css, design.css, tokens.css, base.css, layout.css, cimabecco-v1.css. Mantenuto l'ordine dei blocchi per non modificare arbitrariamente la cascata. Rimossi 0 blocchi obsoleti e 0 duplicati contigui, unificato il blocco :root. I CSS specialistici rimangono in sede. La trasformazione è strutturale: i moduli funzionali trasferiti non sono ancora una riscrittura integrale delle singole regole. Sass 1.78.0 in devDependency esatta, lockfile con integrità tratte dal lockfile Bootstrap v5.3.8 (solo dipendenze del compilatore; Bootstrap non viene installato). Vite compila SCSS; nessun runtime Sass. Gate aggiornati; la CI deve confermare installazione, compilazione e regressioni. Il test dei laghi di censimento verifica la nuova etichetta, non il gergo interno.
