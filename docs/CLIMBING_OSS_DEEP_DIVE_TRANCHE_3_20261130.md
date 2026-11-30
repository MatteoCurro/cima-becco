# Cima Becco — Utility climbing: analisi approfondita tranche 3/3

**Data di verifica:** 30/11/2026. **Stato:** audit sorgenti pubbliche e roadmap, nessun intervento runtime.
**Progetti:** [nandium/RouteMaker](https://github.com/nandium/RouteMaker), [theCrag/website](https://github.com/theCrag/website) con [organizzazione theCrag](https://github.com/theCrag), [p00ya/climbing_ratings](https://github.com/p00ya/climbing_ratings).
**Regole sovraordinate:** MODELLO_METADATI_E_LAYOUT.md, COMMUNITY_PROFILI_E_SOCIAL.md, ARCHITECTURE.md, AGENTS.md.
**Contesto delle tranche precedenti:** [registro e roadmap](CLIMBING_OPEN_SOURCE_UTILITIES_ROADMAP_V1.md), [deep dive Oblyk / climbing-web / gradi](CLIMBING_OSS_DEEP_DIVE_TRANCHE_2_20261130.md).

## 1. Decisione executive

- **RouteMaker — P1 UX fotografica, P3 modello AI:** è un editor foto principalmente per **prese artificiali indoor**, non un sistema per rilevare automaticamente vie outdoor o coordinate GPS. Riprendere pinch zoom, selezione target, annotazione e pubblicazione draft; non installare infrastruttura AWS/YOLO solo per questo.
- **theCrag — P0 research, P1 architettura editoriale:** recuperato l'albero storico PRE-cancellazione generale, con **78 file e 302.394 byte** e i loro hash Git. Sono soprattutto **testi/documentazione/help, NON il codice completo del portale**. Ripristino vero della storia Git riproducibile con script in questa PR; esecuzione locale non verificata per assenza di rete Git nel runtime. Diritti non risolti: fonte di studio, non corpus da importare.
- **climbing_ratings — P2/3, solo dopo dati community adeguati:** motore probabilistico Whole-History Rating con prior e variabili di incertezza; non è il sistema di stelle/like e non è un convertitore di scale. Ha bisogno di cronologia salite **riuscite E NON riuscite** e di sufficiente densità statistica; oggi non è una dipendenza prioritaria di CB.
- **Non cambiare la base G1 o le regole editoriale:** risultati community, punteggi, foto e tracciati restano attributi distinti, versionati e moderati; mai sostituire grado catalogo con rating auto-calcolato.
- **Nessun deploy** in questa tranche: documentazione, manifest degli oggetti Git e script di ricostruzione locale.

## 2. RouteMaker — cosa è effettivamente

### Identità, licenza, architettura

Repository [nandium/RouteMaker](https://github.com/nandium/RouteMaker), ultimo push osservato 12/11/2026. **File LICENSE MIT** (copyright Yar Khine Phyo); il package.json radice dichiara invece ISC: chiarire questa discrepanza prima di copiare codice o vendorizzare. Le dipendenze/asset e i pesi del modello richiedono comunque verifica delle proprie condizioni.

Componenti principali:
- [ionic_user_interface](https://github.com/nandium/RouteMaker/tree/main/ionic_user_interface): Ionic Vue 3 + TypeScript + Capacitor Android, editor basato su Konva, upload camera;
- [wall-image-viewer/Canvas.vue](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/Canvas.vue): canvas, box delle prese, numerazione, modalità visibilità, tape, undo/reset, export, invio;
- [wall-image-viewer/stageListeners.ts](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/stageListeners.ts): pinch zoom due dita e drag;
- [getBoundingBoxes.ts](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/getBoundingBoxes.ts): invio foto a un endpoint di inferenza, ritorno box x/y/w/h/class;
- [lambda_backend](https://github.com/nandium/RouteMaker/tree/main/lambda_backend): AWS Lambda/Serverless, Cognito, S3, DynamoDB; microservizi predict/user/route;
- [predict_microservice/handler.py](https://github.com/nandium/RouteMaker/blob/main/lambda_backend/predict_microservice/handler.py): **YOLOv4-tiny / OpenCV DNN**, confidence threshold 0.3 e NMS 0.4, classe effettiva nella configurazione mostrata **hold**;
- [model_training](https://github.com/nandium/RouteMaker/tree/main/model_training): notebook e training locale; gli esperimenti citano mAP@0.50 0,82 in un contesto specifico, NON prestazione dimostrata sulle falesie naturali;
- [gradeRoute.ts](https://github.com/nandium/RouteMaker/blob/main/lambda_backend/route_microservice/src/gradeRoute.ts): contributi di grado per utente, aggregazione **media aritmetica troncata verso il basso** dei voti. Non adottare questa aggregazione per gradi reali senza robusta validazione.

### Cosa è utile per Cima Becco

| Capacità RouteMaker | Valore CB | Decisione |
|---|---|---|
| Foto caricata e zoom touch | Alto: il nostro editor topo deve essere realmente mobile-first | Riprendere interazione in **ClimbingTopoDraftEditor** già esistente |
| Selezione, visibilità, numerazione dei box | Medio: per indoor/boulder, basso per le vie rocciose outdoor | Facoltativo editor indoor, non sovrapporre alla polilinea della via |
| Disegno manuale dove AI non rileva prese | Alto come principio UX: editing manuale sempre disponibile | Obbligatorio fallback, senza dipendenza inferenza |
| Esportazione foto con segni e condivisione | Medio | Usare dato SVG/versionato come fonte, raster export solo complementare |
| YOLOv4-tiny per prese artificiali | Basso outdoor, sperimentale indoor | NON avviare pipeline di ML su rocce naturali |
| Serverless backend AWS/Cognito/S3/Dynamo | Basso; infrastruttura parallela | NON integrare, mantenere Supabase/React/MapLibre |
| Voti sul grado e upvote della via | Medio, ma algoritmo fragile | Solo suggerimenti community separati dal grado G1 |

La fotointerpretazione del modello non riconosce in modo affidabile roccia/attacchi della singola via naturale. Un bounding box di **hold** non è un tracciato di via; un crop fotografico non è una posizione GPS.

**Progetto approvabile su CB:** seguire la linea già delineata nella tranche 2, preferendo editor SVG v2 con coordinate normalizzate e zoom/pan, stili di tracciato, marker, layers per via, salvataggio draft e versione media. Konva NON è indispensabile se SVG corrente soddisfa i requisiti.

**Gate QA:** foto orientate verticali/orizzontali, pinch mobile e drag, path 0..1, undo/redo e salvataggio bozza offline/online, foto con diverse proporzioni, zero slittamento dei topos. Nessun uso di AI a monte della conferma umana.

## 3. theCrag — indagine storica Git e ricostruzione

### 3.1 La cancellazione è reale e reversibile a livello Git

Repository [theCrag/website](https://github.com/theCrag/website): la HEAD master ora contiene **solo README.md** con indicazione issue/ideas. Non è il sorgente completo dell'attuale sito.

Verificati via GitHub API:
- **master** è l'unico branch HEAD attualmente pubblicato nella risposta dell'API branches.
- **tag annotato v53** è presente e punta al commit b997fddc669f7f29240f0cb10932e864cd255f25; non confonderlo con una release software completa.
- Commit **a37acde75626b6c3b51ef537e1543301dc393b44** (07/10/2021) è il genitore immediato del cleanup e conserva **78 file blob**, verificati con tree ricorsivo **1a104bd2648b7968fc7afbb2b8d45d627618a14d** (79 entry inclusa directory old/).
- Commit **7dd56cd1d3c3200c08d751249e2d841ed50ea73b**, 28/10/2021, messaggio **clean up: delete all files**, rimuove **78 file, 6.744 righe**.
- Commit **b7b89a39ec36bde4c51dc1ca5973e998c0dbf5dc**, 28/10/2021, reintroduce solo README.
- Prima della pulizia ci furono almeno **altre tre cancellazioni nel 2021**: App-CountyGuide (30/09), API (07/10), old/Donate (07/10). Molte rimozioni/rename storici dal 2010 non sono incluse nel solo manifest 78: lo script raccoglie l'intera storia *raggiungibile dai ref pubblici*, senza dichiarare un totale non verificato.

**Ripristino riproducibile** (non eseguito automaticamente):
- [Manifest TSV dei 78 file](research/thecrag/website-precleanup-2021-manifest.tsv): nome, SHA blob, dimensioni (somma **302.394 bytes**).
- [Script Shell per clonare la storia Git, creare branch locale pre-cleanup ed enumerare TUTTE le cancellazioni storiche](research/thecrag/recover-thecrag-website-history.sh).
- URL nativo GitHub per consultazione immediata: [snapshot a37acde](https://github.com/theCrag/website/tree/a37acde75626b6c3b51ef537e1543301dc393b44).
- Esecuzione quando Git è disponibile: bash docs/research/thecrag/recover-thecrag-website-history.sh /cartella/temporanea/thecrag-recovery; controlla 78 nomi del cleanup; produce file all-deletion-events.txt e all-ever-deleted-paths.txt.

**Definizione di completo:** lo snapshot del 7/10/2021 è interamente inventariato (78/78) via GitHub Git tree. L'enumerazione di tutte le cancellazioni risalendo fino all'initial commit 25/08/2010 è **implementata nel comando git log dello script**, ma la sua esecuzione locale e il numero di nomi unici del periodo 2010–2021 restano NON verificati in questo ambiente. Oggetti rimossi da ref non più raggiungibili non possono essere garantiti.

### 3.2 Cosa contengono davvero i file storici

Il recovery non svela una codebase completa: sono soprattutto contenuti **help, documentazione di prodotto, template di articoli e specifiche**. Alcuni includono frammenti HTML/Perl e collegamenti a asset del sito, ma non il server completo né il database delle vie.

File ad alto valore per prodotto Cima Becco:

| File storico | Tema verificato | Cosa fare in CB |
|---|---|---|
| [TopoPhotos](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoPhotos) | Qualità della foto topo: parete riconoscibile, attenzione a prospettiva/occlusioni | Criteria di selezione delle foto e copertine, non copiare il testo/immagini |
| [TopoTutorial](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoTutorial) | Workflow scegli foto→associare vie→tracciare→salva | Onboarding editor in 3–4 passi |
| [TopoTips](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoTips) | Ordine sinistra-destra sulle **singole foto**, varianti e vie sovrapposte | Distinguere photoTopoOrder e routeCatalogueOrder, gestire varianti |
| [Grades](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Grades) | Sistemi internazionali, comparabilità, grade band e contesti | Verifica semantica dell'adapter Sandbag, mai convertire dati sorgente |
| [Geolocation](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Geolocation) | Parent/child area e geometrie | Geometrie verificate; no parent e child con contorno inventato |
| [Structure](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Structure) | Suddivisione aree con molte vie; multipitch modellato in modo esplicito | Non duplicare tiri e via, mantenere identità |
| [NamingPolicy](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/NamingPolicy) | Alias, nomi storici/lingue, relazioni nomi→identità | Alias separati da slug e ID, versione e provenienza |
| [Merging](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Merging) | Merge aree/vie e perdita di provenienza per certi tick | Migrazione controllata, alias e redirect; con audit e reversibilità |
| [IndexPermissions](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/IndexPermissions) | Permessi crescenti con contributi/karma, maggiori controlli su azioni irreversibili | Ruoli e reputazione solo come segnale, non autoconferma |
| [Stars](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Stars) | Qualità percepita e valori aggregati di comunità | Distinguere stelle/voto da grado e apprezzamento difficoltà |
| [MixedCopyright](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/MixedCopyright) | Diritti misti: testo/foto/topo/mappe; richiesta di permesso | NON usare come data source automatico |
| [DocumentingACrag](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/DocumentingACrag) | Contributi incrementali e import bulk sotto controllo | Wizard, dedup, bozze, validazione |

**Cautela essenziale:** il documento MixedCopyright cita CC BY-NC-SA 3.0 **per alcuni contenuti** e diritti propri di editori/terzi per altri, segnalando che occorre chiedere permesso per riutilizzare i loro materiali. Non è presente una licenza globale open-source dei 78 file nel tree pre-cleanup. Cima Becco non deve copiare testi, foto, diagrammi o cataloghi storici nei propri asset senza consenso/titolo idoneo. Lo script serve a studiare/ripristinare localmente la copia Git storicamente resa pubblica, non a ripubblicarla.

### 3.3 Repository nell'organizzazione theCrag

Ricerca GitHub effettuata nel namespace theCrag:
- [website](https://github.com/theCrag/website): documentazione storica + issues; non codice attuale del sito.
- [thecrag-javascript](https://github.com/theCrag/thecrag-javascript): wrapper JavaScript/bozza API **molto vecchia**, ultimo push 2011; non fare affidamento su endpoint o autenticazione attuale.
- [wp-thecrag-oembed](https://github.com/theCrag/wp-thecrag-oembed): plugin WordPress per incorporare contenuti tramite oEmbed, ultimo push 2019; soluzione embed non equivalente a licenza di ingest.
- [thecrag-py-runlog](https://github.com/theCrag/thecrag-py-runlog): **MIT, push settembre 2026**, utility Python per run log, heartbeat e healthcheck. **Possibile ispirazione indipendente** per monitoraggio importatori/Actions CB, ma evitare di introdurre un altro job manager se l'attuale release manager è sufficiente.

Nota: la ricerca nell'org può non includere repository privati, cancellati o non indicizzati. Non provare a recuperare contenuti privati o a eludere controlli d'accesso.

### 3.4 Decisione sulla «ricostruzione della repository»

**Realizzata la parte verificabile con gli strumenti disponibili:** identificazione del commit originale di 78 file, verifica tree e hash, manifest e script di ripristino locale. **Non dichiarare di aver clonato fisicamente il repository:** Git verso github.com non raggiungibile nel container. Ripristino del workspace è una procedura ancora da eseguire su macchina con rete. Anche quando completato, il corpus non diventa liberamente riutilizzabile.

Obiettivo pratico: utilizzare le **idee** su foto topo, geolocalizzazione, autorizzazioni e merge per aggiornare i nostri requisiti; no trasporto automatico dei testi nel database o delle immagini in pubblico.

## 4. climbing_ratings: rating probabilistico, non voto a stelle

### Architettura e teoria

[Repository](https://github.com/p00ya/climbing_ratings), licenza **Apache-2.0**, package v**4.2.3**, ultimo push osservato 15/11/2025. Codice Python 3.9+ e Cython/Numpy, parte R per preprocessing/cross-validation. Basato su modello **Whole-History Rating**: climbers come giocatori, vie come avversari con difficoltà statica, singole salite come risultati, capacità climber variabile nel tempo, stile a volte separato, prior bayesiane.

Fonti:
- [README e formula](https://github.com/p00ya/climbing_ratings/blob/main/README.md)
- [whole_history_rating.py](https://github.com/p00ya/climbing_ratings/blob/main/climbing_ratings/whole_history_rating.py)
- [CLI e tracciati CSV](https://github.com/p00ya/climbing_ratings/blob/main/climbing_ratings/__main__.py)
- [paper del modello applicato all'arrampicata](https://arxiv.org/abs/2001.05388)

Interpretazione: se la capacità climber ha valore positivo gamma_i e la difficoltà della via gamma_j, la probabilità stimata di salita clean è gamma_i/(gamma_i+gamma_j). Il rating interno usa anche il log della variabile gamma. **Non** rappresenta un grado francese/UIAA, un voto di qualità o una probabilità di sicurezza dell'itinerario.

### Dati necessari, input e output

Input documentati:
- **ascents.csv** con indice route, page temporalizzata, outcome **clean 1/0**, eventuale pagina stile;
- **routes.csv** con identificativi di vie e rating prior;
- **pages.csv** con serie temporale dei climber; **style_pages.csv** opzionale;
- uscite route_ratings.csv, page_ratings.csv, style_page_ratings.csv, varianze e covarianze.

Il progetto ha un ponte per **esportazioni logbook theCrag** oppure JSON API, ma ciò **non costituisce licenza per acquisire i dati degli utenti di theCrag**. L'analisi statistica richiede consenso, compatibilità dei diritti, minimizzazione dati e protezione profili.

**Stato CB:** la funzione attuale «Fatta» identifica il completamento, ma non raccoglie una popolazione comparabile di tentativi falliti, numero di tentativi, stile, date affidabili e precisione delle identità delle vie. Con sole salite riuscite il modello è parziale/biased e non va lanciato come rating pubblico.

### Proposta a fasi

- **P0 adesso:** conservare tick semplici/privati; predisporre attributi opzionali per tipo di tentativo e salita, stile (a vista / flash / lavorata / top rope / progetto) e esito, senza cambiare Atlas o rendere obbligatoria la condivisione.
- **P1 quando esiste community sufficientemente numerosa:** mostrare **separatamente** «grado catalogato», «grado percepito dichiarato» e «qualità stelle», campione e natura della votazione. Anti-spam per utente e per via; evitare la media troncata di RouteMaker; trattare le scale con GradeAdapter.
- **P2 quando i dati lo consentono:** provare WHR su dataset *interno e consensuale*, training offline/versionato, holdout temporale e split per disciplina/stile, bias di autoselezione, intervalli di confidenza, drift e validazione del rapporto successo/fallimento.
- **P3 eventuale:** grafici progressi personali opt-in e indicazione **non prescrittiva** di difficoltà percepita, MAI come «questa via è sicura per te» e mai sostituzione automatica del grado G1.

**Gate di adozione**: densità per via/utente sufficiente misurata sui nostri dati, presenza di fallimenti attendibili, validazione temporale, comparazione con baseline statistica banale, incertezza esplicita, GDPR e consenso; soglie non inventate prima di conoscere la copertura.

## 5. Relazione con le tranche precedenti e roadmap concreta

| Ticket | Priorità | Cosa aggiunge tranche 3 | Dipende da / riusa | Gate |
|---|---|---|---|---|
| CB-C07 | P1 | UX RouteMaker: pinch, drag, selezione, numerazione, export nelle foto; **non ML** | Editor topo v2 proposto da climbing-web | compatibilità v1, no perdita draft |
| CB-C13 | P1 | Ordine vie per **singola foto** distinto dall'ordine nella falesia, varianti e sovrapposizioni | ClimbingPhotoTopos e dossier | correggere layout senza riordinare ID |
| CB-C14 | P1 | Alias/nomi storici multilingua delle vie e URL redirect controllati | Curated entity/slug rules | link permanenti e provenance |
| CB-C15 | P1 | Merge proposal con redirect, tombstone, origin/dest history e revert ragionato | ModerationPanel, History, Supabase | idempotenza, no tick orfani, prova rollback |
| CB-C16 | P1–P2 | Reputazione contributor e privilegi proporzionali al rischio dell'azione | Community Wiki e ruoli esistenti | nessun auto-edit canonico tramite karma |
| CB-C17 | P2 | Qualità stelle, grado percepito e feedback per via distinti | TickButton, grading adapter, account | privato default, n campione, anti-spam |
| CB-C18 | P2–P3 | Esperimento WHR offline, se dataset lo consente | storage tick e reporting anonimizzato | campioni riusciti/non riusciti, valida incertezza |
| CB-C19 | P2 | Health report degli importatori su run/errori/heartbeat, solo se gap reale | Actions/importer e release manager esistenti | non creare nuovo scheduler o dipendenze non necessarie |
| CB-C20 | P3 | Visione artificiale indoor per riconoscere prese, facoltativa | editor e future palestra | dataset con diritto, test qualità, niente auto-pubblicazione |

### Sequenza di esecuzione raccomandata

1. **Non ritardare C01–C04 delle tranche precedenti:** interazione mappa↔lista, wizard map-first e preferenze gradi sono la massima utilità immediata.
2. **Evolvere C07 in un'unica PR editor foto v2** che includa UX RouteMaker e capacità SVG climbing-web, senza due engine.
3. **Aggiungere C13/C14** con schema metadati e versioning nel documento canonico prima di modificare il catalogo.
4. **C15 solo dopo test migrazioni/revert:** è più pericoloso delle normali correzioni di grado e immagine.
5. **C17 prima di C18:** raccogliere dati di qualità; rating predittivo WHR solo con dataset sufficiente e consenso.
6. **Ricostruzione theCrag di ricerca resta esterna alla produzione**, niente import, cron o asset derivati.

### Test trasversali e misure

- Schede G1 e permalink canonici intatti; nessun batch di merge di identità senza conflitti risolti e rollback.
- Editor 375/390/1440, multitouch, zoom indipendente pagina, path ancorati a versione foto e crop.
- List↔mappa senza punti non verificati, zero accoppiamento GPS↔coordinate foto.
- Per ogni feature editoriale: fonte/licenza per elemento, audit utente, revisioni, RLS Supabase, moderation, permalink e attribution.
- Rating: separare qualità, difficoltà e prestazione; visualizzare copertura, campione e incertezza; sopprimere output con supporto insufficiente.
- Per l'archivio theCrag: 78/78 file e rispettivi blob SHA attestati dalla API, commit a37... e 7dd... conservati; record di tutti i precedenti deleted paths da git log generabile, ma non dichiarato già prodotto localmente.

## 6. Risultato finale delle 3 tranche — sintesi per implementazione

**Nove utility analizzate (3+3+3)**. Priorizzazione consolidata:
- **P0 esperienza climbing:** Oblyk (mappe, schede, filtri, accessi, editing) + **OpenBeta/sandbag** come possibile grade adapter MIT.
- **P1 editor:** climbing-web (SVG evoluto) + RouteMaker (mobile interaction e foto editor), in **un solo componente editor Cima Becco**.
- **P1 governance/relazioni:** le specifiche storiche di theCrag su topos, multipitch, nomi, merge, permessi, copyright; ispirazione, nessun riuso di materiale protetto.
- **P2/3 community analytics:** climbing_ratings solo con logbook ricco e attendibile.
- **Non prioritari / esclusi:** ClimbingTutorial Unity per animazioni; il monolite OpenBeta/open-tacos AGPL come dipendenza; eventuale ML indoor RouteMaker sul catalogo outdoor; nuovo backend o nuovo motore mappa.

**Documenti ancora vincolanti:** questa roadmap è una proposta verificata sui sorgenti, non una sostituzione della Bibbia. Una PR separata dovrà tradurre le decisioni in ticket reali, dipendenze testate, regole schema e feature flags. Prima di ogni release applicativa eseguire typecheck/lint/tests/build, prove browser e verifica RLS; evitare di bloccare la coda delle release in corso.
