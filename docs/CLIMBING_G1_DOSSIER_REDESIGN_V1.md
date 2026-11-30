# Cima Becco — Dossier falesie G1 e topo fotografici

Implementazione su PR #227, dipendente dalla PR fotografica #226. Contratti vincolanti: AGENTS.md, docs/ARCHITECTURE.md e docs/MODELLO_METADATI_E_LAYOUT.md §§13–18.

## Navigazione e dati

Le schede riusano DetailLayout 42% contenuti / 58% mappa e AlpineAtlasMap, senza duplicare layout/cartografia. Il catalogo pubblico è solo G1 approvato (climbing-curated-public-v1.json); G0 resta materiale di fonte in review, non pubblicato e non indicizzato.

Il registro unico src/lib/climbingPermalinks.mjs è condiviso da React e dalla build: /falesie/<slug>/, /falesie/<slug>/settori/<slug>/, /falesie/<slug>/vie/<slug>/. Slug editoriali senza riferimenti al sito terzo, ID sorgente stabili internamente, suffissi deterministici per omonimie. Il router riconosce le URL profonde, la build crea i veri index.html per tutte le schede, noindex G1 e nessuna sitemap prematura. Le URL precedenti ?record=ID vengono risolte. La build fallisce con check_climbing_permalinks_v1.mjs se un permalink manca o espone indicizzazione non autorizzata.

## Presentazione e qualità

Hero fotografica solo con media Commons e crosswalk di identità verificati; in assenza, fallback topografico dichiarato. Riepilogo, roccia, lunghezza media delle sole vie misurate, spit documentati non equiparati ai rinvii, tipo di chiodatura distinto dalla via, gradi nella scala originale e istogramma; valutazione della fascia di difficoltà solo con sufficiente campione francese esplicito. Filtri per nome e grado nascondono automaticamente i settori senza vie corrispondenti, evitando duplicati dei discendenti. Per paesi e cime vicine si usano fonti territoriali già presenti nell'Atlante e distanze in linea d'aria; niente deduzioni su accessi, sicurezza e raggiungibilità.

## Mappa e immagini

Il medesimo AlpineAtlasMap parte in satellite per le falesie e mantiene il selettore TOPO/SAT. Punti e tooltip delle vie solo in presenza di coordinate vere del singolo record. Le attuali vie G1 non le hanno: il punto della falesia non viene copiato sulle vie. Sulla fotografia, una via viene evidenziata solo se il tracciato foto-topo è stato riconciliato con l'identità G1 e i diritti Commons; la PR #226 attualmente possiede soltanto candidati G0 da validare, non un manifest di approvazione. I poligoni organici/colorati dei settori sono illustrativi e vengono prodotti esclusivamente da almeno tre posizioni di via distinte, verificate e coerenti; mai dal singolo punto della parete.

## Test e release

npm run typecheck; npm run test; npm run build; checks deep-link su TUTTE le pagine. Test Playwright dedicati alla scheda falesia e via G1 (accesso diretto e filtro) nel workflow review-ui.yml su Chromium e WebKit. Gli obsoleti test per dossier pubblici G0 sono esclusi dai controlli pubblici perché il relativo catalogo è stato ritirato da dist. Le PR restano in draft fino a regressioni e verifiche editoriale/licenze. Nessun importatore nazionale modificato.

## Pubblicazione fotografica verificata — 30 novembre 2026

La prima release foto-topo usa esclusivamente **quattro file Commons** individualmente
controllati per autore (Jvaclavik), licenza CC0 1.0 e posizione GPS della fotocamera:
Castel Badia / Hauptwand, Landro Classico / Hexentanz4,
Passo Falzarego / Sass de Stria e Pietra di Bismantova / Pilone Giallo.
La posizione della fotocamera serve **solo a confermare la falesia**, non diventa
mai posizione GPS della via.

Le **41 linee foto/G1** pubblicabili coincidono per sito, nome normalizzato
**univoco** e grado originale **esatto** (segni `+`, `-` e modificatori conservati).
Ogni origine rimane tracciata dall'ID OSM e dal file di Wikimedia Commons.
Eventuali vie ambigue, gradi discordanti o nuovi scostamenti del database
non vengono pubblicati: la materializzazione si arresta prima del commit.
La sorgente completa da 95 foto / 674 coppie rimane G0 fuori da `public/`.

Procedura riproducibile:
1. Estrarre il SQLite ufficiale OpenClimbing e i relativi candidati G0;
2. eseguire `scripts/publish_climbing_photo_topos_verified_v1.py` con
   `public/data/atlas/climbing-curated-public-v1.json`;
3. verificare gli assert numerici, le licenze e la scheda di audit;
4. generare `public/data/atlas/climbing-photo-topos-approved-v1.json`.
La workflow `climbing-approved-topos-v1.yml` esegue questi passi nel
branch di restyling e committa solo il manifest approvato.

**CSS / responsive**: nella scheda G1 la griglia condivisa `DetailLayout`
è l'unica responsabile della sidebar sticky; l'elenco interno non è sticky.
A larghezze fino a 900px la sidebar ha altezza intrinseca e overflow visibile:
la mappa e l'intera galleria fotografica sono fruibili senza clipping.
Il catalogo usa minmax(0,1fr) per i nomi lunghi delle vie.
I test browser includono un controllo a 375px e verifiche sulle linee foto-topo.
