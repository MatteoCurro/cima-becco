# Cima Becco — Osservatorio utility arrampicata e piano integrazioni

**Versione:** 1.4 — 30 novembre 2026 (9/9 utility, audit dei sorgenti e masterplan Miglioramenti 1–8)  
**Stato:** analisi 9/9 utility + backend complementari conclusa; masterplan operativo definito; nessuna implementazione autorizzata  
**Ambito:** falesie, settori, vie e boulder; collegamenti all'Atlante e alla Community  
**Fonti di verità vincolanti:** [MODELLO_METADATI_E_LAYOUT.md](MODELLO_METADATI_E_LAYOUT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [COMMUNITY_PROFILI_E_SOCIAL.md](COMMUNITY_PROFILI_E_SOCIAL.md), [AGENTS.md](../AGENTS.md).

> Obiettivo: assorbire funzioni e schemi UX utili senza duplicare motore mappa, design system, importer o dati canonici. La valutazione non autorizza copia di codice, contenuti o fotografie non compatibili con le relative licenze. Le scelte proposte diventano vincolanti solo dopo approvazione e allineamento al modello canonico.

## 1. Registro delle nove utility segnalate

Ordine originale, analisi di **tre repository per tranche**. I link all'organizzazione sono riferimenti aggiuntivi, non repository analizzati.

| # | Repository / riferimento | Tranche | Stato | Fuoco della valutazione |
|---|---|---:|---|---|
| 1 | [OpenBeta/sandbag](https://github.com/OpenBeta/sandbag) | 1 | Analizzato | Conversione, validazione, ordinamento e fasce dei gradi |
| 2 | [OpenBeta/open-tacos](https://github.com/OpenBeta/open-tacos) | 1 | Analizzato | Mappa, gerarchia territoriale, coordinate picker, editing, statistiche |
| 3 | [Madalaski/ClimbingTutorial](https://github.com/Madalaski/ClimbingTutorial) | 1 | Analizzato | Prototipo Unity 3D: identificare utilità reale per il portale |
| 4 | [jossi87/climbing-web](https://github.com/jossi87/climbing-web) | 2 | **Analizzato** | Architettura, funzionalità climbing e componenti riutilizzabili |
| 5 | [lucien-chastan/oblyk](https://github.com/lucien-chastan/oblyk) e [organizzazione oblyk](https://github.com/oblyk) | 2 | **Analizzato — priorità funzionale massima** | Navigazione, mappe, UX, gerarchie di contenuti: confronto funzionale dettagliato |
| 6 | [Grantismo/climbing-grade.js](https://github.com/Grantismo/climbing-grade.js) | 2 | **Analizzato** | Alternative/complementi a sandbag e preferenze di scala |
| 7 | [nandium/RouteMaker](https://github.com/nandium/RouteMaker) | 3 | **Analizzato** | Disegno dei tracciati su foto e georeferenziazione |
| 8 | [theCrag/website](https://github.com/theCrag/website) e [organizzazione theCrag](https://github.com/theCrag) | 3 | **Analizzato; snapshot 78 file inventariato** | Ricognizione storica dei branch, commit, file eliminati e repository correlati; recuperabilità e licenze |
| 9 | [p00ya/climbing_ratings](https://github.com/p00ya/climbing_ratings) | 3 | **Analizzato** | Modelli di valutazione e aggregazione responsabile |

**Criterio di lettura:** distinguere fatto verificato / proposta / rischio. I contenuti storici di theCrag sono catalogati per studio; il recupero e la disponibilità in Git **non** implicano licenza di riutilizzo. Le tre analisi sono documentate nelle sezioni successive e nei deep dive.

## 1.1 Analisi approfondita tranche 2 (30/11/2026)

**Documento verificabile:** [CLIMBING_OSS_DEEP_DIVE_TRANCHE_2_20261130.md](CLIMBING_OSS_DEEP_DIVE_TRANCHE_2_20261130.md).

- **Oblyk:** il repo `lucien-chastan/oblyk` è legacy archiviato. Il codice attuale è in `oblyk/oblyk-app` (Vue/Nuxt, Leaflet, AGPL-3.0) e `oblyk/oblyk-api` (Rails, AGPL-3.0). È il riferimento P0 per comportamento di mappa, filtri, accessi, gerarchie e schede, da realizzare **in MapLibre con codice originale**.
- **climbing-web:** applicazione React/Vite/Leaflet GPL-3.0. Editor SVG con curve e maniglie, crop, zoom/pan, annotazioni e soste; trasferire le **funzioni** nei nostri componenti `ClimbingPhotoTopos` / `ClimbingTopoDraftEditor`, non il codice.
- **climbing-grade.js:** convertitore MIT ma non aggiornato dal 2022. `@openbeta/sandbag` resta candidato principale per l'adapter di **presentazione** dei gradi; doppia validazione su corpus reale e distinzione rigorosa sport/boulder.
- **Vincolo di qualità:** Oblyk eredita lat/lon di via da settore/falesia quando manca un GPS autonomo. CB deve preservare `coordinateRole`, `method`, `confidence` e NON rappresentare il punto ereditato come l'attacco della via.
- **Licenze e API:** la visibilità di Oblyk e la disponibilità dell'API con token non equivalgono a licenza per scraping o import massivo di fotografie, topo o descrizioni. Nessun dato esterno importato da questa analisi.

**Ordine consigliato per l'esecuzione:** mappa↔lista e wizard geografico; adapter scala globale; accessi/basemap; editor SVG v2 e revisioni, seguendo i ticket CB-C01–CB-C12 dell'approfondimento.

## 1.2 Analisi approfondita tranche 3 (30/11/2026)

**Documento verificabile:** [CLIMBING_OSS_DEEP_DIVE_TRANCHE_3_20261130.md](CLIMBING_OSS_DEEP_DIVE_TRANCHE_3_20261130.md). **Ricostruzione theCrag:** [manifest 78 file con hash Git](research/thecrag/website-precleanup-2021-manifest.tsv) e [script di ripristino locale](research/thecrag/recover-thecrag-website-history.sh).

- **RouteMaker (MIT nel LICENSE / ISC nel package root, da chiarire):** editor Ionic/Konva con upload foto, box interattivi, pinch zoom e inferenza YOLOv4-tiny sulle **prese artificiali indoor**, non riconoscimento automatico delle vie outdoor. Priorità UX editor P1, ML P3.
- **theCrag/website:** il commit 7dd56cd del 28/10/2021 cancella 78 file (6.744 righe); il suo genitore a37acde conserva esattamente i 78 blob. Inventario verificato (302.394 byte) e script per clonare/ripristinare lo snapshot con cronologia ed enumerazione delle eliminazioni più antiche. **Script non eseguito**, perché il container non raggiunge GitHub via Git; nessun contenuto storico copiato in CB. Il repository è principalmente documentazione/help, non codice completo del portale; diritti misti e richieste di autorizzazione esplicite nel documento MixedCopyright.
- **climbing_ratings (Apache-2.0):** motore Whole-History Rating con prior e variabilità delle capacità nel tempo; potenziale modello **futuro** su tick riusciti *e falliti* con consenso, validità statistica, stime d'incertezza. Non è conversione delle scale, rating stelle o sostituzione del grado G1.
- **Repo collaterale utile:** theCrag/thecrag-py-runlog (MIT, 2026) per report run/heartbeat, solo se emerge un gap reale negli importatori; nessun nuovo scheduler.
- **Nuovi ticket CB-C13–C20:** ordine delle vie sulle singole foto, alias storici, merge sicuro con redirect e audit, reputazione editor, feedback separati, analytics WHR eventuale e ML indoor differito.

**Conclusione 9/9:** mappe Oblyk e adattatore Sandbag come interventi più immediati; editor fotografico con spunti climbing-web e RouteMaker; linee guida storiche theCrag per identity/revisioni/relazioni; climbing_ratings solo a community matura. Nessuna nuova dipendenza runtime in questa PR.

## 1.3 Audit effettivo del codice theCrag, formule e workflow (30/11/2026)

**Documento operativo e verificabile:** [THECRAG_CODE_ALGORITHMS_WORKFLOWS_AUDIT_V1.md](research/thecrag/THECRAG_CODE_ALGORITHMS_WORKFLOWS_AUDIT_V1.md). Audit esteso di repository, template eseguibili, formule di qualità e CPR, parsing gradi, foto-topo, merge, diritti API e codice Python MIT per monitoraggio.

**Esito delle verifiche:**
- Il repo **theCrag/website NON contiene il backend completo**: Grades contiene un client JS che chiama /api/grade, non il parser; CPR e CragKarma ricevono parametri/weight dall'applicazione. Le formule documentate sono **specifiche di prodotto**, non moduli server copiable.
- **Riutilizzo diretto teoricamente fattibile:** [thecrag-py-runlog](https://github.com/theCrag/thecrag-py-runlog) (MIT 2026): `Recorder` per JSON atomico, run stats, heartbeat; nel nostro ambiente Actions Python3.12 ha senso solo per **artifact di esecuzione**, non per heartbeat di job effimeri. Prima confrontare il costo con report già prodotti.
- **Non copiare** [thecrag-javascript/lib/theCrag.js](https://github.com/theCrag/thecrag-javascript/blob/master/lib/theCrag.js): è **LGPL-3.0+**, del 2011, jQuery Deferred/JSONP e API legacy. I template storici hanno diritti misti non equivalenti a licenza software.
- **Quality score:** 100 × somma(voti 0..6)/(6×N), almeno 3 valutazioni distinte; soglie storiche 41,7 / 58,3 / 75 per 1/2/3 stelle. Il contributo dell'editore è descritto in modo non perfettamente uniforme: il modello di aggregazione finale non va inventato. Implementazione **originale** e testabile solo su voti della community CB.
- **Progressione CPR:** principio di somma delle potenze e logaritmo in base **P=5 per passo Ewbank**, una via distinta per contributo, offset per stile, consolidamento ~3 salite, decadimento dichiarato **0,7 Ewbank/anno**. Il backend completo non è pubblico: prototipo *non ufficiale* e opzionale, non indicatore di sicurezza e non sostituto del grado G1.
- **Workflow:** merge historizzato (origin→target), snapshot immutabile al momento del tick, redirect, relazioni foto e topo, recalc idempotenti; snapping delle soste, ordine dei tracciati **per singola foto**, tag ereditati con provenienza, permessi basati su rischio dell'azione anziché punteggi non verificati.
- **Vincolo legale forte:** termini API correnti limitano caching e l'uso per costruire un altro catalogo e richiedono accordi; **nessun importer theCrag**. Esaminare eventualmente solo import manuale del **proprio** logbook, opt-in e con revisione separata dei diritti.

### Roadmap di implementazione, senza nuove infrastrutture

| Passo | Priorità | Ticket | Deliverable, riferimenti esistenti | Gate di accettazione |
|---|---|---|---|---|
| 1 | **P0** | **CB-C21** con C04 | GradeAdapter e parser contestuale in climbingTechnicalMetadata, climbingDossierMetrics e preferenze account | FR sport/Font/V/YDS/UIAA separati, dato originale intatto, range e ambiguo senza conversione |
| 2 | **P1** | **CB-C26** con C07 | Un editor topo v2: snap di soste/varianti e ordine per foto in ClimbingPhotoTopos/ClimbingTopoDraftEditor | no corruzione path v1, mobile e undo/redo, media con diritti |
| 3 | **P1** | **CB-C27/C28** | Ereditarietà tipizzata e topologia delle aree su MapLibre/GeoJSON | source/inherited distinti, niente falsa precisione GPS e no poligoni ufficiali inventati |
| 4 | **P1** | **CB-C23** | Eventi di salita privati, append-only, con nome e grado all'epoca, stile e esito | spunta v1 compatibile, RLS e storico stabile dopo merge |
| 5 | **P1** | **CB-C22** | Score qualità e stelle da soli voti CB, senza confondere grado e bellezza | N≥3, uno per utente, score e soglie testate, nessun valore se copertura insufficiente |
| 6 | **P1 alto rischio** | **CB-C25/C29** | Wizard di merge con dry-run, snapshot, tombstone/redirect, ricalcoli e audit | rollback, idempotenza, nessun tick/linea orfana, review admin |
| 7 | **P2** | **CB-C24** | Progressione personale e spike power/log **non CPR ufficiale** | dataset interno, validazione e trasparenza, nessun decadimento arbitrario di default |
| 8 | **P2 condizionato** | **CB-C30/C31/C32** | PDF falesie da fonti autorizzate; run-log importer; import personale del proprio logbook | attribuzione, nessuna nuova coda, privacy/diritti e token protetti |

**Sequenza di PR:** una PR per contratto dati/algoritmo originale e test; una per UI; una per eventuali migrazioni RLS. Le funzionalità P1/P2 non devono rallentare la coda delle release falesie e le mappe/schede P0 già in sviluppo. Tutti i ticket restano **proposte non implementate**. Prima di introdurre nuovi campi la Bibbia canonica e la Bibbia Community devono essere aggiornate, mantenendo identificativi, permalink e qualità G1.

## 1.4 Audit codice di tutti i repository e programma «Miglioramento 1» (30/11/2026)

**Fonti nuove e vincolanti per la pianificazione, non per l'architettura runtime:**
- [CLIMBING_OSS_CODE_AUDIT_FULL_20261130.md](CLIMBING_OSS_CODE_AUDIT_FULL_20261130.md) — **audit dei sorgenti delle 9 utility e delle repository backend associate**, con URL esatto dei file, licenze e mapping ai file esistenti di Cima Becco. I repository complementari realmente esaminati includono openbeta-graphql, climbing-ws, oblyk-api, oblyk-embedded e i progetti pubblici theCrag. Non sono stati eseguiti i test upstream né riesaminati i grandi asset Unity vendorizzati.
- [CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md](CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md) — piano **M1–M8**, dettaglio file-per-file Cima Becco per ciascuna operazione, dipendenze, criteri di accettazione, test, rollback, gestione PR e divieti.

**Delibera proposta al committente:**
1. **Miglioramento 1 (M1)** è *solo* un adapter per gradi contestuali e la relativa integrazione di ordinamenti/filtri/badge/form, con sorgenti raw immutate, test Vitest e nessuna migrazione/ingest. Baseline MIT: OpenBeta/sandbag.
2. **Miglioramento 2 (M2)** esperienze mappa/lista+dedup map-first; **M3** topo fotografico SVG v2 unico; **M4** ereditarietà fatti/GIS; **M5** merge governato e history; **M6** Libretto eventi e Quality Score; **M7** esportazione/statistica opzionale; **M8** diagnostica importer solo se necessaria.
3. Nessun copia-incolla inconsapevole di codice GPL/AGPL; theCrag/website principalmente doc/template, thecrag-javascript LGPL vecchio e non adottabile, thecrag-py-runlog MIT riutilizzabile solo dopo gap analysis; niente importer API theCrag.
4. Questa PR è **docs-only**. L'avvio di M1 è subordinato al prossimo via esplicito, e seguirà su PR di codice dedicate, senza toccare la coda delle release in corso.

## 2. Baseline reale di Cima Becco

Verificata sulla branch main del 30/11/2026:

- Frontend **React 18 + Vite + TypeScript**, mappa **MapLibre GL**, autenticazione e dati community **Supabase**. Non usare Next.js, MongoDB, GraphQL o Tailwind solo per importare una feature OpenBeta.
- Esistono già i moduli **ClimbingCuratedDossier**, **ClimbingPhotoTopos**, **ClimbingTopoDraftEditor**, **ClimbingContributionHistory**, **ClimbingRevisionDiff**, **ClimbingModerationPanel**, **climbingTechnicalMetadata**, **climbingSectorEnvelopes** e il motore **MapView**. Estendere quelli, senza fork di UI o doppio motore di mappe.
- La scheda visualizza attualmente i **gradi originali senza conversione** e costruisce distribuzioni per grado. È un comportamento prudente da preservare per la fonte canonica; le eventuali conversioni sono una **vista utente**.
- Il modello canonico richiede fonte, scala dichiarata, precisione, timestamp e confidenza; **grado riportato e grado visualizzato non sono lo stesso dato**. Settore, via, tiro, falesia, poligono e punto GPS restano entità distinte.
- Le proposte editoriali dei registrati, le revisioni e la moderazione devono restare separate dagli import G1 verificati. La Bibbia Community regola privacy, salite personali e profili.
- Rimangono vincolanti componenti/layout unici e proporzione dettaglio desktop **42% contenuti / 58% mappa**, con responsive e crediti centralizzati.

## 3. Analisi tranche 1 — tre repository

### 3.1 OpenBeta/sandbag — **adottare tramite adapter, dopo test**

- **Scopo reale:** libreria TypeScript/JavaScript per gradi di arrampicata, versione nel package consultato **0.0.57**. Esporta scale French, Yosemite Decimal, UIAA, Ewbank, Saxon, Norwegian, Brazilian, Font, V, Aid, WI, AI; parsing, punteggi per ordinamento, conversione e grade bands.
- **Licenza:** MIT (file LICENSE, copyright 2022 OpenBeta). Riuso ammissibile con conservazione del copyright e delle condizioni.
- **Attività rilevata:** ultimo commit sul branch develop **5 ottobre 2026** (version bump 0.0.57); repository non archiviato. Verificare versione pubblicata e bundle prima di installarlo.
- **Codice consultato:** [src/GradeParser.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeParser.ts), [src/GradeScale.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeScale.ts), [src/scales](https://github.com/OpenBeta/sandbag/tree/develop/src/scales), [package.json](https://github.com/OpenBeta/sandbag/blob/develop/package.json).
- **Punti forti:** API indipendente dal framework, nessuna dipendenza runtime dichiarata, controlli per disciplina, gestione di intervalli/mezzi gradi, riuso già presente in open-tacos.
- **Limiti da verificare:** equivalenze indicative, intervalli ambigui e gradi fuori catalogo; documentazione mostra una forma semplificata dei confronti dei punteggi che non va riprodotta senza operatori numerici espliciti. Non supporta automaticamente scale CAI/SAC/ferrate e gradi editoriali Cima Becco.
- **Valutazione:** **P0**, prova limitata in un modulo adattatore. Preferire una sola libreria scelta dopo confronto con climbing-grade.js nella tranche 2; prima si può fare una spike di compatibilità senza dipendenza definitiva.

**Proposta implementativa:**

1. Introdurre un contratto di presentazione: grado originale + sistema originale + disciplina + grado convertito proposto + sistema di destinazione + flag di approssimazione/errore, senza mutare il record Atlas o l'URL.
2. Adapter TypeScript unico per normalizzazione, conversione, sorting e fallback; nessuna conversione silenziosa se scala/discipline ignote.
3. Preferenze globali per disciplina: **sport/trad (French, UIAA, YDS...)**, **boulder (Font, V)**; eventuali ice/aid solo dove dati validi. Ospite: memoria locale; autenticato: preferenza account Supabase con fallback locale e sincronizzazione controllata. Evitare hydration mismatch.
4. Applica la scelta a **scheda via, liste falesie/settori, filtri, tooltip, istogrammi e profilo salite**, senza contaminare gradi originali, JSON d'importazione, OCR, SEO e cronologia correzioni.
5. Le preferenze di scala **non** riconvertono automaticamente difficoltà escursionistiche E/EE/EEA, SAC, ferrate o classi ironiche: domini distinti, da mappare solo con progetto e fonte specifici.

**Gate QA:** matrice di test French/UIAA/YDS e Font/V con intervalli, più e slash; risultati impossibili, ambigui e discipline diverse; locale/utente; ricarica; lista/filtri/istogramma coerenti. Mostrare sempre «equivalenza indicativa» quando opportuno.

### 3.2 OpenBeta/open-tacos — **riferimento architetturale e UX, non drop-in**

- **Scopo reale:** frontend del catalogo openbeta.io, Next.js/React/Tailwind, GraphQL backend separato; **licenza AGPL-3.0-or-later**, diversa dalla MIT di sandbag.
- **Attività rilevata:** ultimo commit sul branch develop **28 luglio 2026**; il repository non è archiviato. Questo non prova che ogni modulo sia completo.
- **Componenti studiati:**
  - [GlobalMap.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/GlobalMap.tsx): selezione/hover distinti, feature-state, livelli, camera e drawer collegato alla mappa;
  - [AreaMap.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/AreaMap.tsx): bbox e poligoni di aree, max zoom specifici;
  - [CoordinatePickerMap.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/CoordinatePickerMap.tsx): scelta coordinate cliccando sulla mappa, conferma e geolocalizzazione;
  - [MapSelector.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/MapSelector.tsx): outdoor, light, dark, satellite (la satellite è solo raster nell'esempio, **non** incorpora necessariamente strade/etichette);
  - [RecentChangeHistory.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/edit/RecentChangeHistory.tsx): changeset, operazione, autore e campo;
  - [cragTable.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/crag/cragTable.tsx): ordinamento delle vie per posizione e grado;
  - [logbook/DifficultyPyramid.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/logbook/DifficultyPyramid.tsx): statistiche di salite e grado.
- **Cautela concreta:** [nearbyCrags.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/crag/nearbyCrags.tsx) è un semplice placeholder, non una funzionalità da considerare pronta; alcune funzioni richiedono API key e backend. MapLibre è già nel nostro stack, ma renderer, tileset, backend e componenti Next non si trasferiscono direttamente.
- **Licenza:** non copiare file/componenti AGPL nel portale senza verifica di compatibilità e obblighi di rilascio del sorgente. **Replicare requisiti e interazioni con codice originale su Cima Becco**, attribuendo le ispirazioni nel documento tecnico. Le immagini e i dati hanno diritti separati dal codice.
- **Valutazione:** **P0/P1 per esperienza d'uso**, non migrazione tecnologica.

**Proposte implementative:**

1. **Mappa falesie davvero interattiva (P0):** hover su settore/via nel pannello = feature evidenziata sulla mappa; click e selection = stato persistente; aggiungere punto settore solo se coordinate verificate. Identità feature coerente tra mappa e lista.
2. **Gerarchia falesia → settore → via (P0):** fitBounds con padding per contesto, poligoni dei settori soltanto se derivabili da geometrie verificate; niente «blob» geografici fittizi attorno a punti senza precisione. Markers per vie con GPS affidabile, non inventare coordinate dalle linee disegnate sulle fotografie.
3. **Coordinate picker (P0):** prima scelta grafica del punto, geolocalizzazione opzionale, input lat/lon come modalità avanzata, conferma visiva e avviso sul livello di precisione. Riutilizzare flusso di editing già esistente.
4. **Satellite + orientamento (P1):** strato satellitare con eventuale overlay vettoriale di strade, toponimi, limiti e accessi, ma solo dopo controllo provider, licenza, disponibilità e prestazioni. Una base raster non soddisfa da sola il requisito.
5. **Editor e changeset (P1):** migliorare i nostri diff/revisioni per campo; storico navigabile per via/settore/falesia, autore, timestamp, fonte, diff, revert amministratore e stato review. Nessuna promozione automatica di un edit community a G1.
6. **Statistica climbing (P2):** distribuzioni dei gradi per falesia/settore, intervalli di lunghezza, tipo roccia; logbook privato con tentativi/salite e analisi opt-in. Non sovrapporre difficoltà canonica e valutazione soggettiva.
7. **Relazioni Atlas (P0):** dalla falesia link alle altre falesie, sentieri, rifugi, cime, paesi davvero vicini o raggiungibili secondo la rispettiva relazione; non affidarsi al componente vicino incompleto di OpenBeta.

### 3.3 Madalaski/ClimbingTutorial — **non integrare ora**

- Il repository **non** è un portale tutorial per arrampicatori o un editor di vie; contiene un **progetto Unity/C#** con scene, fisica del player, raycast delle pareti e inverse kinematics.
- **Evidenza:** [PlayerClimbing3.cs](https://github.com/Madalaski/ClimbingTutorial/blob/main/BOTWTutorial/Assets/Scripts/PlayerClimbing3.cs), [IKClimbingScript.cs](https://github.com/Madalaski/ClimbingTutorial/blob/main/BOTWTutorial/Assets/Scripts/IKClimbingScript.cs).
- **Licenza:** GPL-3.0; presenti anche cartelle di asset/terze parti, i cui diritti richiederebbero controllo separato.
- **Attività:** unico commit sul branch main rilevato **2 aprile 2022**.
- **Valutazione:** **P3 / archiviare come riferimento sperimentale**. Potenziale molto remoto per simulazione 3D didattica, ma nessun beneficio diretto a mappe, foto topo, gradi, database o contribuzioni. Non usare risorse di progetto.

## 4. Piano operativo per Cima Becco

| Lotto | Priorità | Deliverable | Riutilizzo Cima Becco | Condizione di accettazione |
|---|---|---|---|---|
| A. Grading adapter e preference spike | P0 | API interna, UI switch per disciplina, test equivalenze | climbingTechnicalMetadata, ClimbingCuratedDossier, preferenze profilo | Originali intatti; fallbacks corretti; zero modifiche ai JSON G1 |
| B. Interaction map/list | P0 | Hover/click bidirezionali, settore/waypoint, bounding box | MapLibre, climbingSectorEnvelopes, dossier e navigazione | Test su falesia multi-settore, coordinate presenti/assenti e mobile |
| C. New/edit wizard | P0 | Picker grafico di coordinate, dropdown, anteprima e revisione | ClimbingContributionPanel, ModerationPanel, editor topo | Una via proposta è una bozza versionata; non aggiorna Atlas in automatico |
| D. Basemap satellite vettoriale | P1 | Satellite con overlay strade/etichette e controllo livelli | Modulo mappe unico e stile già esistente | Licenza provider verificata; niente doppio renderer; resa 375/390/1440 |
| E. History e logbook | P1–P2 | Diff per campo, revert, activity privata e statistiche opt-in | ClimbingRevisionDiff, TickButton, tabelle Supabase | RLS, privacy, audit e rollback verificati |
| F. Oblyk deep dive | P0 ricerca | Parità funzionale per mappe, navigazione e struttura UX | Nessuna riscrittura prima di confronto | Specifica feature-by-feature con gap analysis e licenze |
| G. theCrag storico | P1 ricerca | Inventario branch/commit/oggetti raggiungibili e ripristinabilità | Area di studio separata | Catena di provenienza; nessuna incorporazione di dati protetti |

### Sequenza di lavoro e dipendenze

1. **Ora — ricerca:** pubblicare questo documento di sola analisi senza modificare produzione/importatori; valutare tranche 2 con particolare attenzione a Oblyk e confronto sandbag vs climbing-grade.js.
2. **Spike tecnica A:** introdurre adapter in feature branch isolata e test; scegliere tra dipendenza MIT, implementazione originale o alternativa dopo la comparativa. Non modificare la Bibbia con una soluzione ancora da validare.
3. **Implementazione B e C:** refactor incrementale dei componenti esistenti, con test e preview visiva; non bloccare release manager o cron in corso.
4. **Evoluzione D/E:** solo quando la UI mappe è stabile e i controlli Supabase su revisions/RLS sono dimostrati.
5. **Integrazione degli spunti Oblyk:** partire da una matrice «funzione attesa / componente corrente / adattamento / vincolo licenza / test», preservando l'identità grafica originale di Cima Becco.

### Verifiche per ogni PR applicativa

- Test TypeScript, unit test mirati, lint, build e Playwright dove applicabile; screenshot mobile/desktop confrontati.
- Nessun cambiamento indesiderato a slug, permalink 404, indice SEO, foto topo esistenti o record dei 22.888 dossier G1.
- Prestazioni: viewport falesie con molte vie, cluster, caricamento pigrizia dati e layer; cleanup di listeners mappa e nessun caricamento non necessario.
- Accessibilità: tastiera, focus, etichette del picker, feedback di hover non dipendente solo dal colore.
- Sicurezza/diritti: license manifest per dipendenze, fonti tiles e media; rate limit, RLS e storico modifiche delle proposte utente.
- Rollback: feature flag e branch/PR indipendenti, senza mutazioni massive irreversibili a record o storico.

## 5. Rischi e decisioni da confermare

| Rischio | Mitigazione |
|---|---|
| Conversioni dei gradi interpretate come fatti certi | Etichetta di equivalenza indicativa; dato original/provenance immutabile; error handling su scale incompatibili |
| Trapianto AGPL in codice proprietario o con licenza diversa | Usare open-tacos come riferimento di comportamento; eventuale copia soltanto dopo specifica verifica legale/tecnica |
| Mappe duplicate o sovraccariche | Un solo MapLibre, GeoJSON e layers contestuali; limitare draw a viewport/zoom e feature verificate |
| Fonti di immagini/tiles con licenze diverse | Inventario per media/provider; attribuzioni e termini rispettati; nessuna presunzione di riuso dal repository |
| Edizioni community che alterano il catalogo canonico | Proposte versionate, moderazione, audit, revert, separazione Atlas/community |
| Troppe feature contemporanee | Una PR per capacità indipendente; le analisi non entrano nella coda deploy applicativa |

## 6. Collegamenti di evidenza

- [OpenBeta/sandbag README](https://github.com/OpenBeta/sandbag/blob/develop/README.md) · [MIT LICENSE](https://github.com/OpenBeta/sandbag/blob/develop/LICENSE)
- [OpenBeta/open-tacos README](https://github.com/OpenBeta/open-tacos/blob/develop/README.md) · [AGPL LICENSE](https://github.com/OpenBeta/open-tacos/blob/develop/LICENSE)
- [Madalaski/ClimbingTutorial](https://github.com/Madalaski/ClimbingTutorial) · [GPL LICENSE](https://github.com/Madalaski/ClimbingTutorial/blob/main/LICENSE)

**Registro completo (9/9 analizzate):** tutte le proposte e le motivazioni di adozione/esclusione sono nei documenti delle tre tranche. Nuove utility potranno essere aggiunte mantenendo questo processo. **Non confondere proposta, implementazione, merge e deploy.**
