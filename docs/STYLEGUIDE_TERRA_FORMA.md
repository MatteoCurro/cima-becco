# Cima Becco — Terra Forma V.1 / specifica visiva e di rilascio

**Fonte di verità grafica:** ZIP `CimaBecco_Terra_Forma_V_1_SCROLL_CORRETTO(1).zip` fornito il 30/11/2026. Non sostituire né reinterpretare questa grafica con un nuovo design system.

## Dove si trova il codice

- `public/terra-forma-v1/styles.css`: **CSS originale integrale**, senza conversioni di valori, font o unità. È il riferimento pixel per pixel della demo HTML.
- `public/terra-forma-v1/index.html`, `app.js`, `data.json`: anteprima HTML/JS originale; il token pubblico Mapbox hardcoded è stato eliminato e letto da `config.js`, generata dalla variabile GitHub `CIMABECCO_MAPBOX_ACCESS_TOKEN` limitata al dominio. `index.html` ha `noindex` per evitare duplicazioni SEO. Le altre modifiche alla demo sono solo protezioni per l'assenza del token.
- `src/terraFormaOriginalScoped.css`: derivazione **automatica e isolata** delle dichiarazioni originali, prefissate con `html.cb-terra-forma` per non interferire con la versione classica. Non modificare la versione derivata a mano.
- `src/terraFormaIntegration.css`: **unico adapter** di selettori fra le classi originali e i componenti React (`SiteHeader`, `ExploreNavigation`, `DetailLayout`, `AlpineAtlasMap`, indici e dossier). Le proprietà e i valori tipografici/spaziali derivano dal CSS originale.
- `src/components/TerraFormaLanding.tsx`: home del prototipo con dati editoriali veri, senza ricreare feed, entità e percorsi.
- `src/map/mountainBasemap.ts`: singolo motore MapLibre, switch Mapbox/OpenFreeMap, optional Mapbox DEM per la home.
- `tests/terra-forma-ui.spec.ts`: browser QA su 390/1440, fullscreen, focus e rollback.

**Non duplicare** altri file di override. Per correggere una componente, aggiornare solo il CSS proprietario o la mappatura centrale. I dati e le funzioni restano canonici; nessuna tabella, importatore o ID geografico viene rigenerato dal prototipo.

## Regole esatte del layout

| Aspetto | Contratto |
|---|---|
| Font titoli | **Archivo 900**, letter-spacing -0.086em per le hero, -0.055em per i capitoli |
| Font UI/testi | **DM Sans**; testo base 16 px |
| Colori | `#153b2e` inchiostro, `#eb2877` accento, `#fbfbf8` carta, `#c8d4cb` separatori |
| Desktop | `--panelWidth:clamp(470px,39vw,670px)`; mappa a destra, lista/editoriale scroll indipendente a sinistra |
| Breakpoint | 1350 / 900 / **730** / 375 px come nel sorgente, non breakpoint inventati |
| Home | Focus giornaliero `Europe/Rome`, gerarchie monumentali, lista a righe, pochi marker reali |
| Indice | Titolo, link indici contestuali, ricerca sottolineata, filtri essenziali, risultati e mappa; dati immediati e nomi su più righe |
| Dossier | Titolo, sinossi, **metriche senza box**, capitoli lineari, link ai correlati |
| Foto | Hero a larghezza completa della colonna e bordi netti, solo fonte verificata; niente immagini scelte per somiglianza |
| Falesie | Foto-topo delle vie verificate al posto della mappa geografica nel pannello destro; l'editor delle coordinate può mostrarla temporaneamente |
| Mobile | Brand/Esplora a 63 px, panorama cartografico sopra al pannello, nessun overflow orizzontale, scorrimento senza blocchi |
| Navigazione | Menu Esplora fullscreen esattamente sul registro visivo dello ZIP; non una collezione di card |
| Mappa | Indici 2D; 3D DEM opzionale soltanto con token Mapbox; layer GPX/OSM e punti reali preservati cambiando provider |

## Focus: una sola selezione reale al giorno

La logica rimane `validHomeEditorialFeed()` + `homeTerritoryForDay()` + `romeDay()` in `src/lib/homeEditorial.ts`. Il componente carica `data/home-editorial-v1.json` e risolve i link canonici di paese, rifugio, eventuale bivacco/cima e percorso. Per il percorso viene tentata la geometria canonica `loadRouteBySlug()`; se manca, il titolo resta link ma **nessuna linea viene inventata**. I personaggi non vengono trattati come marker geografici senza identificazione verificata.

Le informazioni meteo, se disponibili, si riferiscono al **centro camera**, non alla cima specifica. Le foto di copertina usano solo l'URL approvato nel feed.

## Mapbox e OpenFreeMap

Con `VITE_MAPBOX_ACCESS_TOKEN` pubblico sono disponibili basemap Mapbox Outdoors/satellite e il terreno Mapbox DEM opzionale; il basemap OpenFreeMap rimane sempre selezionabile. Un solo renderer MapLibre evita il reset di GeoJSON, marker, tracce, geometrie ferrata e stato durante il cambio provider. Senza token: 2D topografico e satellitare della configurazione esistente, mai un falso 3D. Su dispositivi senza WebGL: carta raster di riferimento chiaramente distinta dalla mappa interattiva.

Il prototipo statico originale continua a utilizzare Mapbox GL JS v3 come nel file fornito. Non farne una seconda implementazione di dati: serve esclusivamente a verificare la fedeltà grafica della nuova React UI.

## Rilascio reversibile

La preview originale è pubblicata a `/terra-forma-v1/` tramite PR #250: non modifica il sito attuale. L'integrazione dell'applicazione è su PR **#249** finché QA completa non è verde.

- `?design=terra` attiva la nuova veste in tutta l'applicazione e la memorizza in localStorage.
- `?design=classic` torna immediatamente alla grafica precedente, senza migrazioni né variazioni ai dati.
- Impostare `CIMABECCO_TERRA_FORMA_DEFAULT=true` come variabile GitHub **solo dopo approvazione** per attivarla di default al successivo deploy. Valore implicito: `false`.
- Dopo eventuale merge, rollback duro con `git revert` del merge, non rollback delle tabelle o dei dataset; il test visivo segue il cambio di preferenza browser.
- Da verificare sempre: `npm run typecheck`, `npm run test`, `npm run build`, QA Chromium/WebKit a 320/375/390/768/1024/1440, componenti rifugi/ferrate/sentieri/falesie, interazioni cartografiche, filtri e cartografia con e senza token.
