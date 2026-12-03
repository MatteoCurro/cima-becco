# CimaBecco V1 — contratto del sistema visivo

## Identità
- Nome canonico: **CimaBecco V1**, non la denominazione provvisoria precedente.
- Direzione: minimalismo svizzero, editorialità di montagna, gerarchia forte; Archivo 900 titoli, DM Sans contenuti; accenti limitati a difficoltà/tag e feedback.
- Evitare bordi decorativi, card replicate, CSS per pagina con `!important`, testi piccoli privi di gerarchia.

## Grammatica dei template
| Template | Layout | Superficie destra | Controlli sinistri |
| --- | --- | --- | --- |
| `IndexTemplate` | 39/61 | mappa topografica 2D a tutta altezza | categorie, ricerca, filtri, elenco |
| `DossierTemplate` | proporzione adattabile | foto-topo prioritario, poi foto/mappa/route; 3D opzionale | breadcrumb, fatti, contenuti, correlati |
| `OrganizationTemplate` | 50/50 | mappa sede/foto a tutta altezza | identità e feed prima dei dati operativi |
| `ProfileTemplate` | 50/50 | copertina → GPX al hover/focus/tap → copertina all'uscita | avatar, attività, grafici, progressi, privacy |
| `EditorWizard` | shell condivisa | foto-topo/map/selector coerente con scheda | cinque step con controllo bozza/versioni |
- Stage desktop: `height:100dvh`; mobile mappa prima dei contenuti, altezza iniziale 62dvh ed espansione fino alla viewport disponibile sotto la navbar. Una barra fissa con logo ed Esplora; categorie e filtri nel flusso naturale, senza secondo menu flottante. Gli indici sentieri/cime riusano il comando nativo MapView; le foto-topo scrollabili non vengono tagliate.
- Floating navigation nell'angolo alto destro dello stage: **riuso dell'Esplora fullscreen esistente**, account quando disponibile. Non coprire tooltip, marker o layer interattivi; overlay con focus management.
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
- 3D: `mapbox.mapbox-terrain-dem-v1` in `raster-dem` e `setTerrain` soltanto quando disponibile; 2D sempre ripristinabile. `chooseClearTerrainBearing` è una stima della visuale su campioni reali, non un rilievo/visibilità certificata.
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

## Direttiva tema unico e budget CSS — 03/12/2026
Decisione del titolare: il tema V1 si ricostruisce esclusivamente dalle cinque demo statiche approvate. Eliminare gli strati storici prima di riassociare gli stili mancanti; eventuali imperfezioni grafiche transitorie sono accettabili, senza perdere dati o comportamento. Obiettivo complessivo: 500–600 righe di CSS proprietario, leggibili e non minificate, escluse librerie di terzi. Budget orientativo: token 30, base 50, layout 100, componenti 150, template 120, navigazione 70, mappa 80. Non è un gate numerico immediato. Le primitive row/column/grid/split esplicitano la direzione e gli allineamenti; le classi semantiche di pagina non duplicano il layout. I controller/domain gestiscono dati e comportamento, i template puri ricevono slot/props; niente CSS inline per la composizione statica. Conservare solo stili dinamici indispensabili (es. coordinate topo) come parametri tipizzati. Nella prima fase eseguire esclusivamente bonifica circoscritta, senza grandi riscritture. Rimossi i due componenti di presentazione HomeEditorial e TrailHero e i rispettivi fogli CSS; mantenuta la logica dati in src/lib/homeEditorial.ts e il controller HomeV1. Consolidare le verifiche su campioni desktop/mobile, senza moltiplicare pipeline o test equivalenti; non sopprimere i controlli funzionali esistenti.
