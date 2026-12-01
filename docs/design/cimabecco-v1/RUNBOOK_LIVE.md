# CimaBecco V1 — runbook live e rollback

## 1. Gate prima del merge
- PR #252: controllare head esatto, mergeability, base corrente, review richieste e tutti gli status obbligatori. `verify` deve essere verde sul candidato, compresi core, indici, cartografia, dossier e regressioni classic. Controllare anche gli altri workflow falliti/annullati; non trattare un errore infrastrutturale come success.
- Esaminare artefatti Chromium/WebKit desktop/mobile; nessun difetto bloccante aperto, nessuna duplicazione di header, nessuna perdita di schede/GPX/SEO. Ripetere i test sul merge ref effettivo se main cambia.
- PR #251: resta separata, non effettuare merge integrale. Confronto documentato in RECONCILIAZIONE_PR251.md.
- Annotare SHA del candidato e del precedente deploy Pages riuscito. Non bloccare né alterare le pipeline dati/importatori.

## 2. Canary sul dominio reale
- Il deploy su main parte automaticamente dal workflow Deploy. La prima release lascia invariato il default attuale; il tema V1 è **opt-in** tramite `?design=cimabecco-v1`. Non cambiare il flag del tema di default e non pubblicare dal branch di lavoro.
- Verificare che il build Pages contenga il candidato, che il deploy sia success e che l'hostname canonico risponda 200. Controllare sitemap, feed territoriale, link canonici di rifugi, falesie/vie, ferrate, cime, laghi G2/G1, trekking/tappe e sezioni CAI.
- Aprire https://www.cimabecco.it/?design=cimabecco-v1 su desktop e smartphone: Home, Esplora fullscreen, scroll, indice/mappa, dossier, foto-topo, hover senza zoom, attività profilo pubblico. Passare a `?design=classic` e verificare ritorno completo.
- Controllare in DevTools le richieste effettive a Mapbox Terrain v2 e DEM da www.cimabecco.it, lo stato mappa e la resa delle isoipse e del 3D. Nessun token nei log/screenshot di rete, nessun cambio al dominio autorizzato. Il test CI senza token non certifica questo passaggio.
- In caso di problemi su Mapbox: mantenere V1 opt-in, usare 2D/fallback e aprire difetto circoscritto. Non abilitare V1 di default.

## 3. Promozione e rollback
- Promozione a default **separata**, dopo accettazione canary, con nuovo commit/flag di rollout V1 esplicito, non riutilizzare implicitamente il flag storico Terra Forma. Le preferenze di utenti e `?design=classic` devono continuare a funzionare.
- Se il canary fallisce, non ampliare l'attivazione; per una regressione del sito classico o dei dati, eseguire un revert mirato del merge di design, preservando i commit degli importatori, e verificare il nuovo deploy. Non usare force push o reset di main.
- Registrare esito e commit/deploy URL effettivi in PIANO_OPERATIVO.md. Non chiudere il rilascio finché la verifica sul dominio reale non è documentata.

Stato iniziale: non ancora autorizzato al merge; nessun deploy avviato da questo runbook.

## 4. Promozione a default — 1/12/2026

Autorizzata esplicitamente dal titolare dopo il primo deploy opt-in riuscito (#46726407044). Il deploy Pages imposta `VITE_CIMABECCO_V1_DEFAULT=true` salvo Repository Variable `CIMABECCO_V1_DEFAULT=false`. La variabile Terra rimane distinta. Il resolver ignora una volta la chiave storica di anteprima e persiste solo le nuove scelte esplicite su `cimabecco:design:rollout-v1`: URL valido > nuova preferenza > V1 default > flag Terra/classic. Il parametro non deve essere ripetuto in tutti i link; anche i deep link e il refresh funzionano. `?design=classic` resta rollback esplicito, dal menu classic il link V1 ripristina il nuovo tema. Nessuna modifica alle credenziali Mapbox o ai dati. Il collaudo tile reali resta aperto: il default non implica che la migrazione di tutti i componenti legacy sia completa. Una build con `CIMABECCO_V1_DEFAULT=false` ripristina il default precedente per chi non ha scelto esplicitamente un tema.
