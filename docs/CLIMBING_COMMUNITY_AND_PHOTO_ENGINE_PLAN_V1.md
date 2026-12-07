# Cima Becco — Falesie G1, community privata e motore fotografico

**Stato:** implementazione incrementale · 30 novembre 2026
**Vincolo:** `docs/MODELLO_METADATI_E_LAYOUT.md` rimane il modello canonico.
Nessun cambiamento all'identità/gerarchia delle 22.888 schede G1 e nessuna
promozione automatica di bozze utente a verità editoriale.

## A. Layout prima dei contributi — PR #228

- Il corpo scheda riusa `DetailLayout` e le sue colonne, senza seconda griglia
  in CSS. Un solo scroll di pagina: `position:relative;overflow:visible;height:auto`
  sulla sidebar specifica G1.
- Se la falesia / il settore contiene foto verificata, parte dalla vista
  **Foto e vie**; la mappa satellitare è raggiungibile con uno switch evidente.
- Le fotografie sono mostrate soltanto se una via G1 del contesto corrente
  compare nell'allowlist approvata. I settori con linee pubblicate rimandano
  direttamente alla loro scheda; le vie non matched restano nel catalogo normale.
- Tolti i box di attributi duplicati: `DetailFacts` espone solo i campi presenti;
  `DetailMetrics` resta per i conteggi aggregati di falesia/settore.
- Non riscrivere componenti mappa, istogramma o navigazione. Evitare CSS globali.
- Test su larghezze 1440, 390 e 375; screenshot browser artifact.

## B. Salite personali — feature branch

- Pulsante di conferma accessibile in riga e nella scheda via;
  `aria-pressed` e stato `Fatta`/ `Fatta?`.
- Il pulsante apre il dialog di login condiviso se l'utente non è autenticato;
  nessun check anonimo sincronizzato o attribuito arbitrariamente.
- `public.climbing_route_ticks`: `(user_id,route_id)` come chiave, data
  `climbed_at`, RLS per proprietario su SELECT/INSERT/UPDATE/DELETE.
- La spunta è persistente fra dispositivi; deselezionarla elimina solo la
  propria registrazione.
- Tabella privata separata da `saved_items`, che continua a rappresentare
  *preferiti*, non *vie percorse*.
- In futuro: contatori e lista nelle pagine profilo soltanto su richiesta
  dell'utente. Nessuna esposizione pubblica implicita.

## C. Disegno sulle fotografie — feature branch

- Riutilizzare `ClimbingTopoDraftEditor`, `encodeTopoPath` e foto Commons già
  approvate, senza copiare sorgenti GPL di OpenClimbing.
- Editor abilitato solo per sessione Supabase autenticata; il percorso
  fotografico 0..1 non diventa punto GPS.
- Scelta di una via G1 pertinente al settore; clic/tap per aggiungere punti,
  undo, marcatori A/B/P/S/U e segmenti tratteggiati.
- `public.climbing_topo_drafts` privata per `(user_id, route_id, commons_file)`;
  stato obbligatorio `pending_review`, RLS proprietario.
- Il recupero della bozza alla riapertura è parte del flusso, non un mero export.
  Mai sovrascrivere il file `climbing-photo-topos-approved-v1.json` da UI.
- Moderazione e crosswalk G1 saranno separate. Nessuna modifica a OSM.

## D. Motore fotografico — successivo, dopo QA di A–C

1. **Inventario fonti**: priorità **Mapillary**, **Wikimedia Commons**
   e **Panoramax**, con i relativi endpoint/documentazione e licenze per
   singola immagine; Google Street View ammesso solo come vista incorporata,
   mai come immagine scaricata/riutilizzata per creare schede o overlay.
   Conservare ID sorgente, autore, licenza, URL originale, timestamp e punto
   della fotocamera. Nessuno scraping di foto protette.
2. **Motore orientamento**: dal punto falesia/settore e dalle geometrie OSM
   ricavare un azimut candidato verso la parete, confrontarlo con heading
   della fotocamera e, dove disponibile, DEM/linea di vista. Camera heading
   assente = non verificato; una semplice prossimità non basta.
3. **Riconciliazione gerarchica**: foto→falesia→settore→via tramite
   identificativi, orientamento e verifica visiva; qualità `G0` per tutte le
   immagini che non superano i controlli, senza copertine attribuite male.
4. **Archivio separato**: storage dedicato R2 con WebP ridimensionate
   soltanto quando licenza e attribuzione consentono il riuso. Manifest
   immutabile per foto con sorgente, posizione, heading, autore, licenza,
   relazione e stato di verifica; hash per deduplica. Preservare il rapporto
   d'aspetto per non spostare i tracciati normalizzati.
5. **Pilota su 60 falesie**: misurare quante hanno almeno una foto
   geograficamente verificata, quanti settori riconciliabili e quanti
   falsi positivi prima dell'import nazionale.
   Priorità display: **foto verificata della parete → foto del settore →
   panorama orientato → immagine generica dichiarata esplicitamente**.
6. **Contributi**: nuove fotografie di utenti autenticati in area staging
   privata con dichiarazione di titolarità/licenza, limiti e moderazione,
   da pubblicare soltanto dopo validazione editoriale.
7. **Esperienza**: galleria fotografica per settore, topo prioritario,
   editor versionato, sincronizzazione linea selezionata e check personale.
   Ricerca fotografica per falesia/settore senza inferire attacchi GPS.

### Criteri di rilascio

- TypeScript, unit e build, Playwright Chromium + WebKit su desktop/mobile.
- Nessuna seconda barra di scorrimento nel dossier, niente overflow orizzontale,
  controlli accessibili da tastiera.
- Login assente: lettura pubblica invariata; disegno e spunte non scrivibili.
- Sessione autenticata: una spunta salvata è visibile al successivo accesso;
  bozza riaperta identica; dati altrui inaccessibili via RLS.
- La pubblicazione non deve dipendere dagli importatori di rifugi/ferrate.

## Estensione trasversale delle foto community (iterazione 3)
La sezione D.6 vale per tutte le entità Atlas. Seguire [COMMUNITY_PHOTO_CONTRIBUTIONS.md](COMMUNITY_PHOTO_CONTRIBUTIONS.md) per preparazione, staging privato, moderazione nella Libreria Media e galleria approvata. Non creare un secondo motore per rifugi o bivacchi.
