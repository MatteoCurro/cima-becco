# Cima Becco — Terra Forma, styleguide di integrazione

**Stato:** branch sperimentale `feature/terra-forma-integrated-atlas-20261130`. Non si dichiara identica all'anteprima ZIP locale senza poterla confrontare: questa è l'integrazione dei principi nella codebase reale. La fonte di verità rimane `MODELLO_METADATI_E_LAYOUT.md` e `ARCHITECTURE.md`.

## Composizione
- Atlante unico: desktop contenuti 42%, cartografia o topo fotografico 58%; su mobile due sezioni full-width, senza scroll laterale artificiale.
- Tipografia grande ma leggibile, con titoli a capo senza ellissi: `Bricolage Grotesque` per titoli, `Space Grotesk` per lettura e comandi. Non ritagliare un nome geografico lungo.
- Non introdurre bordini, tessere o piccoli badge per ogni informazione: usare tipografia, gerarchia e spazio bianco. Conservare CTA facilmente individuabili.
- Immagine **verificata**, non fotografia associata per similarità o mera prossimità, al principio della colonna editoriale; occupa tutta la larghezza della fascia, **border-radius:0** e niente padding laterale. Dove assente, il fallback topografico viene dichiarato come tale.
- Per falesie/settori/vie con **topo fotografici approvati**: il topo con le linee è la superficie principale della colonna destra, sostituisce la mappa. Il map picker compare temporaneamente solo nella modifica coordinate. La posizione GPS resta nei dati originali.
- Non inventare tracce: visualizzare soltanto geometrie GeoJSON/GPX riconciliate, con fonte e tipologia; tracce G0 distinte da itinerari verificati. Non usare linee di collegamento desunte dai punti vicini.

## Sorgenti e performance cartografiche
- **Un renderer: MapLibre GL JS**. `src/map/constants.ts` conserva la base OpenFreeMap `liberty`. `src/map/mountainBasemap.ts` gestisce, come raster sopra la stessa mappa, il basemap Mapbox Outdoors/satellite se è definito `VITE_MAPBOX_ACCESS_TOKEN` pubblico e limitato al dominio. Senza token: OpenFreeMap + raster topo (OpenTopoMap-R) / satellite Esri. Il cambio provider non esegue `setStyle`, dunque non cancella i layer dei sentieri, dei POI o delle ferrate.
- Il controllo MapLibre mantiene due decisioni distinte: **TOPO/SAT** e **Mapbox/OpenFreeMap** (Mapbox disabilitato senza chiave). Preferenza locale, reversibile senza migrare dati. Rispettare termini, attribuzioni e quote dei tile provider.
- **2D e pitch 0 di base** per l'Atlante; nessuna dipendenza obbligatoria da terrain o edifici 3D. Se WebGL non si avvia, `AlpineAtlasMap` mostra mappa raster OpenStreetMap in iframe: si perde l'overlay interattivo, non l'accesso alla posizione. Non presentare il raster come mappa di dettaglio dei tracciati.
- Un hover non può provocare `fitBounds`; la selezione geografica esplicita centra il nuovo elemento senza annullare lo zoom manuale; il tasto «Inquadra» ripristina i limiti. Nessuna selezione deve sostituire i punti del dataset: si applica uno stato visivo separato.
- Ridurre le sorgenti, caricare solo overlays rilevanti e rimanere entro i limiti del provider. Non re-inizializzare MapLibre quando cambiano filtri puramente visivi.

## Proprietà CSS
- `src/cimaWorkspace.css`: unica griglia e relativa responsive, compresa la cima.
- `src/locationProfile.css`: spaziatura dell'editoriale, full bleed delle hero e ritmo dei dossier.
- `src/components/refugeProfile.css`: gallerie dei rifugi, senza ripetere la griglia.
- `src/components/climbingCuratedDossier.css`: sole caratteristiche delle schede arrampicata.
- `src/components/climbingPhotoTopos.css`: foto e linee tracciate.
- `src/design.css`: controllo del basemap già preesistente; evitare nuovi file di override di controlli esistenti.
- `src/alpineMap.css`: fallback raster e componenti geografici locali.
- Prima di aggiungere un selettore: cercare definizioni esistenti, aggiornarne l'unico proprietario, eliminare selettori diventati morti. Non usare `!important` per stratificare un difetto. Preferire token e `--cb-detail-gutter` alle duplicazioni.

## Filtri e navigazione
- Solo `ExploreNavigation` registra le categorie; faccette proprie degli adapter, sempre collegate all'indice corrente. Non mostrare filtri di vie in pagine rifugi, né filtri di rifugi nelle vie.
- Desktop: lista/esplora da una parte e mappa dall'altra; menu Esplora ampio. Mobile: una superficie attiva per volta e controlli raggiungibili, niente sovrapposizioni sui marker, aree tap ≥44 px.
- L'elenco selezionato non modifica la serie completa di POI della mappa; cambia evidenziazione e, su navigazione esplicita, camera.

## QA e rilascio
1. Verificare `npm run typecheck`, `npm run test`, `npm run build`, `npm run css:check`; eseguire browser E2E desktop/mobile (320,375,390,768,1024,1440).
2. Verificare click su un luogo e permalink diretto, cambio scheda senza ricaricare il dataset, fitBounds solo sull'intento, visibilità di linee sentieri e dei singoli POI, switch di fonte/tema e foto-topo. Verificare che titolo e immagine non causino overflow.
3. Nessuna modifica alle tabelle o agli importatori in questa release. Le foto mancanti restano dichiarate assenti: l'acquisizione fotografica è un'attività dati distinta.

## Rilascio reversibile
- Non unire un branch sperimentale finché la CI e il confronto visivo non sono stati completati. La PR mantiene la proposta separata da `main`.
- Dopo eventuale merge, rollback per `git revert` del commit di merge o ripristino del tag/commit di `main` antecedente; non cancellare/ricreare gli archivi dati.
- Per il solo provider basta selezionare **OpenFreeMap** e, se serve, rimuovere il token pubblico dalla build successiva. Le preferenze di basemap sono nella sola localStorage e non migrano dati.
