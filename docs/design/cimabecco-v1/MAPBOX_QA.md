# CimaBecco V1 — attivazione Mapbox e QA cartografico

## Configurazione approvata
Il token è **pubblico pk.** e viene incluso nel JavaScript inviato al browser solo
in fase di build. Non pubblicarlo in una commit, in screenshot, nei log di Actions
o nel corpo delle PR: in questo repository è una **Repository Variable**.

1. **Configurazione già presente, confermata dal titolare il 1/12/2026:** `CIMABECCO_MAPBOX_ACCESS_TOKEN` è già una Repository Variable di GitHub Actions con token pubblico `pk.` limitato al dominio. **Non sovrascriverla, non duplicarla e non ridurre le limitazioni.**
2. Per future verifiche amministrative, la si trova in **MatteoCurro/cima-becco → Settings → Secrets and variables → Actions → Variables**. Non copiare il valore nei file o nella PR.
3. Su Mapbox, verificare gli scope di lettura tile/stili e limitare l'uso ai
   domini autorizzati (almeno `https://www.cimabecco.it`; aggiungere solo gli
   eventuali domini di anteprima effettivamente utilizzati).
4. Il deploy Pages legge già questa variabile come
   `VITE_MAPBOX_ACCESS_TOKEN` (non modificare token/cron di importazione).
   Dopo il rilascio del design, il browser V1 **potrà** mostrare quote `ele`, contour v2
   e DEM opzionale, previa verifica delle richieste tile dal dominio autorizzato; il tema classico e le mappe senza token restano utilizzabili.
5. Le CI PR non usano Mapbox, per evitare traffico ripetuto e costi.
   Per QA manuale: **Actions → Validate UI and alpine data → Run workflow**
   → branch `feature/cimabecco-v1-design-system-20261201` →
   `mapbox_qa = true`. La CI manuale include la variabile nel solo processo
   di build, mai in un commit.
6. Il controllo esamina *installazione delle sorgenti*, non garantisce il
   download delle tile: se il token è limitato a `www.cimabecco.it`, il
   Playwright su `localhost` può ricevere 403. Non allentare indiscriminatamente
   le restrizioni per far passare il test. La prova finale delle tile reali
   deve essere eseguita da una origin consentita, e lo screenshot deve mostrare
   rilievo vero e quote leggibili.

## Contratti visivi
- **Indice** 39/61, mappa MapLibre topo chiara, nord in alto, 2D; testo e
  marker rimangono utilizzabili senza Mapbox. I filtri non ricreano la mappa.
- **Home / dossier geografico** 3D facoltativo quando il DEM è autorizzato;
  controllo 2D sempre accessibile, nessuna quota dichiarata per via di una
  scelta di camera. Su fallimento/assenza DEM il contenuto resta in 2D.
- **Ferrate:** punti G2 sono riferimenti del *tour*, NON l'attacco tecnico.
  I 26 documenti Cortina G0 non hanno marker. I 1243 way OSM G0, quando
  attivati esplicitamente, non diventano una linea completa o percorribile.
- **Passi:** coordinate dal catalogo G2; la ricerca filtra la lista, la mappa
  rimane sulla stessa camera e presenta le identità riconciliate.
- Crediti/fonte di tile dal controllo di attribuzione MapLibre e dalla pagina
  `/fonti-e-crediti/`. Dati originali immutati.

## Test e gate
- `npm run typecheck`, `npm run test`, build/SEO e suite Python.
- `tests/cimabecco-v1-cartography.spec.ts`: sorgenti `cbv1-contours`,
  mappa 2D, home/dossier 3D condizionato al token, classico reversibile.
- `tests/cimabecco-v1-ferrata-index.spec.ts`: G2/G0, grade filter,
  paginazione, marker/GPX source-only.
- `tests/cimabecco-v1-passi-index.spec.ts`: catalogo G2, filtro/ordina,
  foto verificate, camera persistente e permalink canonici.
- Screenshot QA in artifact `cimabecco-v1-cartography-qa` (Chromium/WebKit,
  390/1440) quando l'esecuzione raggiunge lo step.
- **Non pubblicare V1** prima di CI finale verde, verifica screenshot e
  riconciliazione PR #251 senza portare CSS legacy.

Documentazione provider: https://docs.mapbox.com/data/tilesets/reference/mapbox-terrain-v2/
e https://docs.mapbox.com/help/dive-deeper/how-to-use-mapbox-securely/

## Evidenza visiva 1/12/2026
- Pipeline baseline `46648585575` **success** anche in Chromium/WebKit.
- Screenshot desktop dell'indice rifugi con tile topo e cluster reali. Su home V1, in
  assenza di pk. nel runner il fallback iniziale satellitare Esri appariva vuoto:
  corretta la scelta automatica a **topo** per V1 senza Mapbox. Il tema classico
  conserva il satellite originale.
- La variabile GitHub è dichiarata **già configurata** dal titolare e limitata al
  dominio; non è necessario né opportuno sostituirla per fare test localhost.
- I test senza token dimostrano il fallback, **non** che le tile 3D Mapbox siano
  state scaricate da `www.cimabecco.it`. Restano due verifiche distinte.
