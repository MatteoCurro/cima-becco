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
- Stage desktop: `height:100dvh`; mobile prima dello scroll, altezza compatta, categorie/filtri sempre nel contenuto a sinistra/sotto; *non* scroll annidati su mobile.
- Floating navigation nell'angolo alto destro dello stage: **riuso dell'Esplora fullscreen esistente**, account quando disponibile. Non coprire tooltip, marker o layer interattivi; overlay con focus management.
- Una singola origine `EXPLORE_CATEGORIES` e `homeHref`. La categoria non decide shell o stili. URL già pubblicate invarianti.

## Interazioni
- L'hover di riga/marker evidenzia oggetti, non aggiorna camera né altera i filtri.
- Nel profilo `activeActivityId` è *transitorio per mouse/focus*; quando il puntatore abbandona le attività ritorna cover. Su touch la scelta dell'attività resta fino a nuova scelta.
- Foto di topo: stesso `assetVersion` per lettura ed editor; coordinate relative alla foto originale e trasformazioni reversibili. Non ridisegnare la via su immagini casuali.
- Stage restituisce asset originale, attribuzione, qualità, fallback se assenti. Niente geometry fallback false.
- Map renderer dietro adapter per Mapbox/MapLibre; access token pubblico solo via variabili; niente dipendenza Mapbox obbligatoria sugli indici.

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
