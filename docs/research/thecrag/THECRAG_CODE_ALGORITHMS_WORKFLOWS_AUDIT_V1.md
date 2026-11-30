# Cima Becco — theCrag: audit di codice, algoritmi e workflow

**Verifica:** 30/11/2026. **Scopo:** valutare riuso effettivo di codice, calcolo e progettazione editoriale, **non** clonare il servizio. **Stato:** solo proposta/ricerca, nessuna implementazione o import da theCrag.

**Sorgenti primarie:**
- GitHub [theCrag/website](https://github.com/theCrag/website) — documentazione/template storici, snapshot completo prima della cancellazione [a37acde (07/10/2021)](https://github.com/theCrag/website/tree/a37acde75626b6c3b51ef537e1543301dc393b44); [manifest di tutti i 78 file](website-precleanup-2021-manifest.tsv).
- GitHub [theCrag/thecrag-javascript](https://github.com/theCrag/thecrag-javascript) — wrapper jQuery/JSONP del 2011 con licenza **LGPL-3.0+**, NON MIT; [codice lib/theCrag.js](https://github.com/theCrag/thecrag-javascript/blob/master/lib/theCrag.js).
- GitHub [theCrag/wp-thecrag-oembed](https://github.com/theCrag/wp-thecrag-oembed) — integrazione iframe WordPress; non adatta all'architettura Cima Becco.
- GitHub [theCrag/thecrag-py-runlog](https://github.com/theCrag/thecrag-py-runlog) — codice Python del 2026 con licenza **MIT**; [recorder.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/recorder.py), [heartbeat.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/heartbeat.py), [analytics.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/analytics.py).
- Documentazione funzionale pubblicata: [CPR](https://www.thecrag.com/en/article/cpr), [stars](https://www.thecrag.com/article/stars), [API](https://www.thecrag.com/en/article/api), [termini](https://www.thecrag.com/en/terms), [personal logbook API](https://www.thecrag.com/article/logbookreadapi). Queste pagine possono cambiare.

## 1. Risultato dell'audit: cosa è codice, cosa è specifica

| Materiale | Codice realmente pubblicato? | Stato licenza | Decisione Cima Becco |
|---|---|---|---|
| website: Grades, CPR, Stars, Merging, TopoTips, Geolocation, Tagging, IndexPermissions, API | **Soprattutto template HTML/Perl e spiegazioni**, non gli algoritmi server completi | Nessuna licenza software globale rinvenuta; diritti misti espressi in MixedCopyright | **Reimplementare i requisiti**, mai copiare in automatico |
| website: frammenti di JS nel template Grades (postAPIWithPromise) | Sì, ma invocano endpoint privati/legacy che implementano il calcolo altrove | Come sopra | Scartare il codice, salvare solo i casi d'uso |
| thecrag-javascript: lib/theCrag.js | Sì: wrapper DAO live con jQuery Deferred e JSONP, riferimenti parent/children | **LGPL-3.0+** nel file e nel package | **Non integrare**: 2011, host dev, JSONP, struttura API legacy, incompletezza e possibili bug |
| wp-thecrag-oembed | Sì, plugin per WordPress/iframe | Verifica licenze dipendenze/packaging necessaria | Non pertinente al portale React/MapLibre |
| thecrag-py-runlog | Sì: Python per log delle esecuzioni, heartbeat, healthcheck, eventi analytics | **MIT** esplicita, copyright 2026 theCrag; rispettare notice | **Riuso diretto possibile, condizionato** a compatibilità di runtime e reale vantaggio |
| Sito/API attuale e contenuti utente | Solo API e UI osservabili, **non il backend sorgente** | Termini contrattuali, contenuti e dati con diritti di terzi | **Non importare**, salvo permesso esplicito o flusso personale appositamente autorizzato |

**Pericolo di sovrainterpretazione:** nel template Grades un oggetto data contiene sistemi/contesti e invoca POST /api/grade; ciò prova l'esistenza di un parser lato server, **non** rivela l'implementazione o la tabella completa dei punteggi. Nel template CPR sono iniettati parametri e grafici; **non** c'è il codice del motore di rating. Nei file Stars e Merging ci sono regole di prodotto, non le implementazioni SQL/transazionali.

**Risultato concreto:** la parte migliore per CB è estrarre i contratti funzionali, implementare funzioni TypeScript originali testabili e riusare i componenti già presenti; il codice davvero incorporabile ora è limitato e quasi solo di supporto alle operazioni.

## 2. Analisi del calcolo: dalla documentazione all'algoritmo originale CB

### A. Quality Score e stelle, NON grado di difficoltà — P1

Fonte storica [Stars (2021)](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Stars), confrontata con [articolo attuale](https://www.thecrag.com/article/stars).

Classi qualitative **0..6**; formula descritta:
- Numero di voti validi N.
- Score = 100 × (somma valori numerici) / (6 × N).
- Se N < 3, **non mostrare** punteggio community.
- Soglie storiche: 1 stella a 41,7; 2 a 58,3; 3 a 75 su 100. Usare limiti esatti da definire per valori di bordo e rounding.
- Per più salite dello stesso utente, nel calcolo della qualità **una persona, un voto** (l'ultima valutazione, secondo il documento storico).
- Voti catalogo, voti su ascensioni e voti di editori sono **categorie diverse**. Il testo storico prima dice ponderazione uguale, poi attribuisce maggiore peso agli editori: algoritmo aggregato completo **non ricostruibile**. Non affermare di averlo copiato.

**Nota di audit:** il testo antico presenta un esempio con parentesi aritmetiche non coerenti, ma i valori (3,3,4) su scala 0..6 danno 100×10/(6×3) = 55,555… ≈56. Questa è la forma non ambigua da testare.

Proposta per CB: funzione originale pura "summarizeClimbingQuality(latestVotesByUser)" che restituisce "count, score|null, stars|null, histogram, coverage, updatedAt"; NON alterare grado G1. UI: voto qualitativo personale distinto da difficoltà percepita e ascensione, campione e provenienza espliciti. Proteggere da ripetizioni, bot, alt e gonfiaggio voti.

**Test numerici:** []→null; [3,3]→null; [3,3,4]→55,56 e soglia una stella; [6,6,6]→100/3 stelle; [0,0,0]→0/zero stelle; stesso utente che cambia voto non aumenta N; score mancante non equivale a zero qualità. Decidere formalmente inclusività delle soglie e precisione prima della PR.

### B. Climber Performance Rating (CPR) — P2 sperimentale, NON il WHR — formula pubblica

Fonti [CPR](https://www.thecrag.com/en/article/cpr), [CPRTimeline](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/CPRTimeline), [TickShift](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TickShift).

L'articolo descrive approssimativamente un modello a somma di potenze e logaritmo; per vie distinte di grado comparabile e prima delle correzioni:

~~~
R ≈ log_P( sum( P^g_i ) )
P = 5, per un passo di grado della scala Ewbank
~~~

Conseguenza intuitiva: **cinque vie al grado g-1 contribuiscono quanto una al grado g** in questa semplificazione. Calcolo numericamente stabile per implementation spike originale:

~~~
m = max(g_i)
R = m + ln( sum( exp(ln(5) * (g_i - m)) ) ) / ln(5)
~~~

Questo è un comune algoritmo numerico log-sum-exp, **non codice copiato da theCrag**; non presuppone che 0..500 dello score legacy corrisponda esattamente agli incrementi Ewbank.

Correzioni descritte pubblicamente ma NON completamente implementabili dai file Git:
- **una sola via distinta:** per ripetizioni selezione dell'ascensione con punteggio migliore secondo policy del calcolo; non moltiplicare il contributo di tentativi duplicati;
- **tipo di salita**: onsight, flash, redpoint, top-rope, pinkpoint, trad, sport, boulder devono avere coefficienti/offset separati, calibrati; non inventare mapping;
- **consolidamento del grado:** il documento parla di circa **3 salite** ad un livello prima di considerarlo consolidato, distinto dal punteggio cumulativo CPR;
- **decadimento:** il documento dichiara approssimativamente **0,7 gradi Ewbank/anno**, ma la formula completa time-decay è nel backend NON pubblicato. Non applicarlo automaticamente agli utenti CB come criterio di capacità/sicurezza.

**Decisione CB:** prima mostrare dati non presuntivi (numero vie distinte per disciplina, gradi massimi per stile, progresso mensile, piramide per grado, numero tentativi e completamenti, eventuale record personale). Dopo, prototipo **separato e trasparente** che illustra un indice di progresso, senza chiamarlo CPR ufficiale né rappresentare una prestazione atletica scientificamente verificata. Non mescolare la scala ironica Cima Becco con i gradi sport.

**Prerequisito attuale:** il hook useClimbingTicks è un flag personale booleano per (utente,via), non possiede cronologia ascensioni, tentativi e stili. Richiede schema **eventi immutabili** aggiuntivo, con RLS, privacy e assenso degli utenti. Preservare la spunta attuale come compatibilità v1.

### C. Gradi contestuali — P0 design/test, Sandbag rimane motore candidato

Fonti: [Grades storico](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Grades), [API storico prima della rimozione del 2021](https://github.com/theCrag/website/blob/0410dcab82a8330f5b4d002cb5a3867eb812ed2e/API).

Il codice/template mostra:
- sistemi distinti per Free/Trad, Boulder e altri (Aid, Ice, Mixed, Via ferrata), oltre a strutture di contesto territoriali;
- elenco grade system, parseStyles, parseSystems e varianti nascoste/alternative;
- esempi su numeri ambigui (12 può significare Ewbank AU 12 o abbreviazione YDS US 5.12); casi intervallo 5.12a–5.12c, 5.12a-b; suffissi di protezione e mix Free/Aid;
- richieste legacy /api/config/grade/system e /api/grade; il documento API parla di score interno 0..500. Il calcolo preciso **non è pubblicato**.

**Contratto CB originale:** gradeRaw (mai alterare), systemRaw?, discipline, regionHint?, gradeRange?, protectionRating?, aidRating?, source, confidence. Parse solo quando la scala è esplicita o l'identificazione è affidabile: in caso di ambiguità restituisce "needs_review", non scelta automatica. Preferenze display da Sandbag quando è compatibile; gradi multipitch espressi per tiri senza duplicare la via principale. Ordinamento di record per score interno **proprio documentato** con copertura nota, non hardcoded 0..500 del legacy.

**Test:** FR sport 6a+ vs Font boulder 6A, YDS 5.12a vs AU 12, UK 5c, range, eventuale protezione X, mixed/aid, gradi non riconoscibili, diversi alfabeti/case; no conversioni tra discipline incompatibili.

### D. Piramide doppia, stagionalità e popolarità — P1/P2

Nel file Grades è descritta la differenza tra **numero di vie catalogate** e **numero di salite registrate** per fascia di grado. Nel file API sono descritti campi pre-aggregati "grade, stars, numberAscents, popularity, seasonality" e summary geografici. **La formula legacy della popolarità 0..100 NON è nei sorgenti pubblici:** non inventarla.

Proposta: due istogrammi (offerta di vie G1 vs ascensioni proprie, quando disponibili) e valore "copertura: x/y vie con scala nota". Evitare "falesia frequentata" se si tratta solo dei tick di pochi utenti CB. Stagionalità solo con fonti documentate; esposizione non equivale a sicurezza meteorologica.

## 3. Workflow reali e cosa cambia nel design di Cima Becco

### A. Foto topo: editor multi-via con ancoraggi condivisi — P1

Fonti [TopoTips](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoTips), [TopoTutorial](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoTutorial), [TopoPhotos](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoPhotos).

Workflow: foto → associa vie già censite → disegna da base a sommità → marker/ancoraggi → salva e torna in vista. Le vie possono condividere tratti, punti di assicurazione e soste; il topo storico descrive una **funzione di snapping**. Ordine numerico dei tracciati **sulla singola foto** distinto dall'ordine canonico delle vie nel settore; varianti e diramazioni da gestire. La fotografia deve rendere riconoscibili le caratteristiche della parete, non essere solo gradevole.

**Proposta CB:** estendere ClimbingPhotoTopos e ClimbingTopoDraftEditor (non introdurre un secondo motore):
- photoTopoOrder per imageId, anchorId condivisibile con path multipli e snapping con tolleranza in pixel trasformata per zoom, senza spostare la geometria a lat/lon.
- routeId canonico e branchId della variante; un solo record via salvo identità separata verificata.
- colori linea configurati per grade band e contrasto della foto; percorso/marker provenienti da contributor con stato in review.
- imageVersion e crop normalization; nessun cambiamento silenzioso alle foto/linee già approvate.
- UX mobile pinch/pan e focus vicendevole lista↔linea; più immagini associate a settore e falesia, non copiabili da theCrag senza licenza.

### B. Merge di vie, settori e falesie — P1 con audit e reversibilità

Fonte [Merging](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Merging). Regole storiche: nodo sorgente tombstone/redirect, reparent figli, alias nome, merge descrizioni e range gradi, spostamento foto/topo/storie/contributi; ricalcolo successivo statistiche/permessi e feed. **Limitazione dichiarata:** merge storico non reversibile e alcune coordinate non vengono spostate.

**Decisione migliorativa CB:** NON copiare l'irreversibilità. Procedure transazionali in Supabase:
1. POST richiesta di merge con entityId source/target, prove di identità, motivo, autore e versioni base; dedup fondata su source IDs/crosswalk, non solo nomi vicini.
2. **Preflight dry-run**: conflitti sulle fonti, perdita dati, figli/cicli, relazioni Atlas, foto-topo, revisioni, contributi, tick, permalinks e redirect.
3. Patch/snapshot immutabili di tutti i record coinvolti; lock di concorrenza/versione; approvazione admin per entità G1.
4. Commit atomico per relazioni critiche; marker tombstone e redirect SEO 301/lookup; external IDs non cancellati.
5. Jobs post-merge **idempotenti** per indici/cache/statistiche; stato queued/running/failed/finished con retry e errore visibile, senza bloccare altre release.
6. Revert semantico solo dove lo snapshot permette ricostruzione verificabile (non fingere reversibilità senza prove).
7. **Tick storico** mantiene originalRouteId, displayedNameAtAscent e gradeAtAscent; merge può aggiornare canonicalRouteId ma non alterare la cronologia sportiva personale. Se dati già aggregati senza origine, escludere merge/revert automatici e richiedere revisione.

**Tests:** merge A→B / B→A con identità; duplicati di topo; conflitto grade e source, collisioni slug; nessun tick/orfano, nessun cycle; replay e retry identici; rollback; cache aggiornata; gate RLS.

### C. Permissioni contestuali e contributi comunitari — P1

Fonte [IndexPermissions](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/IndexPermissions), [CragKarma](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/CragKarma).

Il sistema storico distingue permessi per area e rischio dell'azione, usa contributi/karma come criterio e permette falesie bloccate. I file CragKarma ricevono una **tabella di pesi dal backend**, non contengono l'algoritmo di reputazione: numeri specifici di prodotto non trasportabili.

**Proposta CB:** mantenere l'editing tipo Wikipedia già sviluppato: chiunque registrato può **proporre**, approvazione per modifiche G1. Le funzioni pericolose (reparent/merge, eliminazione foto o geometria, cambi di identità e licenza) hanno approvazione admin/2-person review a rischio alto. Reputazione utenti basata su contributi **approvati** e contestuali alla zona; mai accesso automatico al DB editoriale perché si è accumulato karma. Eventuali falesie "protette" per ragioni di diritto, contesa identitaria o riservatezza hanno moderazione forzata.

### D. Metadati ereditabili ma non falsi — P1

Fonte [Tagging](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Tagging): tag in set raggruppati, alcuni valori discendono automaticamente dalla falesia ai figli, **solo quando non sovrascritti**.

**Contratto CB:** resolvedFact = explicitFact OR inheritedFact OR unknown, con proprietà sourceEntityId, sourceURL, inheritedFromEntityId, method, confidence, overrideReason. Nella UI ogni attributo ereditato deve apparire come "informazione della falesia", non come rilevazione autonoma del settore/via. Per roccia/approach/esposizione preferire opt-in per campo; **non ereditare GPS via, chiodatura/spit, grado, ancoraggi, tempi di avvicinamento** senza prova.

### E. Forma delle aree e identità geografica — P1

Fonte [Geolocation](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Geolocation): aree figlie all'interno dei genitori, fratelli non sovrapposti, boundaries leggermente ampi per contesto e tracciamento bottom-up.

Cima Becco deve distinguere:
- **perimetro cartografico verificato** con fonte e precisione;
- **inviluppo UI aggregato/approssimativo** etichettato come grafico, non confine ufficiale;
- **punto proprio di settore/via** vs riferimento parent (già distinto nel nostro codice);
- relazione di vicinanza vs accessibilità reale; un poligono ampio non prova accesso, proprietà o autorizzazione.

Il motore unico MapLibre può implementare queste regole, senza plugin theCrag.

### F. Identità e nomi alternativi — P1

Fonte [NamingPolicy](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/NamingPolicy), [Structure](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Structure).

Alias (altro nome, storico, variante linguistica), slug stabile e source ID sono campi distinti. Multipitch come singola via con sezioni o come sottovie identificabili secondo provenienza; evitare doppia pubblicazione delle stesse ascensioni. Nei merge mantenere alias e vecchi permalink.

### G. PDF guida personalizzata — P2

Fonte [PDFCragGuide](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/PDFCragGuide): selezione zona e produzione fascicolo stampabile, eventualmente processo asincrono.

Proposta CB: generare **solo da dati e foto con diritto di riuso documentato o propri dell'utente**, in un flusso manuale on demand con versione/crediti, include accesso, topos e legenda difficoltà; no copia della guida PDF theCrag o di editori.

## 4. API e integrazioni: tutela legale non aggirabile

**Verifica termini:** [pagina theCrag API](https://www.thecrag.com/en/article/api) e [termini del servizio](https://www.thecrag.com/en/terms). I termini pubblici attuali indicano che l'API non è un canale liberamente utilizzabile per costruire un proprio catalogo, richiede accordi/chiavi e limita caching/storing; la documentazione osservata segnala perfino la chiusura dell'API generale per nuove applicazioni non commerciali. Non usare browser, scraping o credenziali dimostrative per bypassare tali condizioni. **Cima Becco NON deve proporre un importer theCrag come dipendenza.**

**Possibile eccezione da valutare separatamente:** theCrag descrive una **Personal Logbook Read API** con chiavi emesse dal singolo utente, apparentemente legata a status supporter, che può includere note private. Solo con attivazione volontaria dall'utente, revisione dei termini effettivi e opzioni di esclusione dei dati privati; mai salvare token in localStorage o in repo. Preferire import di file esportati manualmente finché accordi/consenso non sono chiari. Non fare autosync di massa.

L'API storica documentava ottimi pattern **generici**: identità/parent IDs, children/ancestors, timestamp LastUpdated, siblingSequence, richiesta bulk dei campi, Geo Point/BoundedBox/Fence, badge/grade/star aggregati, per-element copyright, POST validate→commit. Questi sono pattern di design; non è codice backend da importare. Riusare nella **nostra** API e nei diff/importer, non chiamare endpoint theCrag per recuperare cataloghi.

## 5. Riutilizzo diretto del codice reale: decisione per repo

### thecrag-py-runlog — MIT, condizionale

Il modulo recorder.py offre:
- RunRecord (task, inizio/fine, processed/failed, errore, chiamata);
- buffer rotante per task con deque(maxlen=N) e lock;
- JSON snapshot aggiornato atomicamente con file temporaneo + os.replace;
- versione servizio, uptime e timestamp;
- heartbeat + healthcheck per processi **persistenti**;
- analytics opzionali/asincrone con configurazioni aggiuntive.

**Uso plausibile in CB:** alcune workflow climbing usano Python **3.12** su GitHub Actions. Possiamo quindi integrare lo schema run-log nei job di import per esporre conteggi, errori, ultimo successo, fonte e data ai report admin. Ma ogni job Actions è effimero: heartbeat su file /tmp non segnala correttamente l'esito dopo la terminazione. Preferire **artifact JSON finale** e GitHub run/step status, eventualmente una piccola funzione originale o dipendenza MIT SHA-pinnata. Il watchdog per processi residenti ha senso solo su servizi effettivamente persistenti, non sul release manager orario.

**Gate:** se adotto il modulo tal quale, fissare commit SHA, includere LICENSE MIT e copyright, controllare runtime, test su concorrenza, recovery after failed write, status no secrets, integrazione leggera (non nuovo schedulatore). Prima confrontare il costo con JSON già emessi dagli importer CB.

### thecrag-javascript — LGPL-3.0+, escluso

Codice effettivo di lib/theCrag.js osservato: host dev HTTP e JSONP, jQuery Deferred, oggetti DAO live, navigazione parent/children, set() e caching incompleti/TODO. Espone gli ID, ha code path che manipolano la promessa ma non completano la conversione DTO; non è adatto a TypeScript moderno e all'API corrente. Escludere dall'implementazione; ottenere la medesima UX tramite servizi CB e fetch JSON sotto il nostro dominio.

### website — nessun modulo software autonomo affidabile da copiare

Esempio concreto: nel file Grades una chiamata JavaScript invia text/context/style a /api/grade e rende il risultato con classe di fascia. È un **client dimostrativo**, non il convertitore. In CPR la pagina mostra parametri power-factor, solidify, shifts e decay ricevuti dall'applicazione. In CragKarma riceve una mappa di punteggi esterna. In Stars le regole sono scritte in prosa. **Non introdurre questi frammenti HTML/Perl o codici endpoint hard-coded nel progetto React**.

## 6. Piano operativo integrabile nella roadmap CB

Ticket proposti, **non implementati**. Le dipendenze richiamano i CB-C01..C20 della roadmap generale.

| Ticket | Ordine | Modulo candidato CB | Lavoro preciso e dipendenze | QA/gate | Dimensione |
|---|---|---|---|---|---|
| CB-C21 | **P0** | climbingTechnicalMetadata, climbingDossierMetrics + GradeAdapter C04 | Parser di gradi con contesto/discipline, range e ambiguità; score e conversione solo display, fonte invariata | fixture FR/UIAA/YDS/Font/V; indeterminati restano raw | M |
| CB-C22 | **P1** | nuovo lib/climbingQuality.ts, ClimbingCuratedDossier | QualityScore 0–100 e stelle solo su **voti CB** e n≥3; una persona/un voto, istogramma e score assente | test numerici e anti-spam/RLS | S-M |
| CB-C23 | **P1** | useClimbingTicks, climbingUserActivity, schema Supabase/Bibbia community | Evolvere flag "Fatta" in **ascent events** con snapshot nome/grado, stile, esito, data e privacy | retrocompatibilità boolean, RLS, niente duplicazioni | L |
| CB-C24 | **P2** | nuovo lib/climbingPerformance.ts + area profilo | Statistiche dei tick e **spike trasparente** di power-sum/log (non CPR ufficiale); offset e decay solo dopo validazione | test numerici e gating dati, evitare metriche senza supporto | M |
| CB-C25 | **P1 alto rischio** | contributions/moderation/history, nuovo merge service | Dry-run, snapshot, transazione, tombstone/redirect, recalc idempotenti e revert condizionale | test collisioni/slugs/ticks/rollback + RLS | XL |
| CB-C26 | **P1** | ClimbingPhotoTopos, ClimbingTopoDraftEditor | Snapping soste/punti condivisi, varianti, ordine per foto e layer via + zoom | v1 immutato, mobile, no perdita editoriale | M-L |
| CB-C27 | **P1** | climbingTechnicalMetadata, schema atlas, field definitions | Ereditarietà selettiva dei tag/facts con provenienza e override | vietata ereditarietà GPS/bolts/grado; test hierarchy | M |
| CB-C28 | **P1** | climbingSectorEnvelopes, MapLibre | Test topologico parent-child/siblings per geometrie vere e distinzione inviluppi UI | GeoJSON e provenance obbligatorie | M |
| CB-C29 | **P1** | ClimbingRevisionDiff, ContributionHistory, schema SQL | History & reconciliation di editing: per campo, autore, source, validità, restore versioni | RLS, revision conflict, no edit anonimo | M |
| CB-C30 | **P2** | nuovo export dossier, backend task on demand | PDF personalizzato di falesia con foto/topo **solo autorizzati** | attribution per asset, prova stampa, rate limits | M |
| CB-C31 | **P2 condizionato** | scripts Python3.12 + artifacts Actions | POC runlog MIT o JSON schema originale su job reali; senza daemon | non introdurre heartbeat per processi effimeri | S |
| CB-C32 | **P2 opzionale** | area privata Libretto + backend connector | Import logbook personale opt-in (prima CSV/JSON utente) con origin snapshot, dedup e privacy | diritti/consenso/no token in browser, riconciliazione verificata | L |

**Sequenza:** C21 a stretto contatto con C04, poi C26 dopo editor v2 C07; C22 quando abbiamo già tick e feedback strutturati; C23 prima di C24, C25 solo dopo migrazioni e test; C27 e C28 possono procedere indipendentemente da logbook. Non sospendere C01-C03 attuali per attendere statistiche o PDF.

### Integrazione con la Bibbia e la gestione delle release

1. Prima di scrivere schema per C23, C25, C27 e C29: approvazione in MODELLO_METADATI_E_LAYOUT.md + COMMUNITY_PROFILI_E_SOCIAL.md, senza dedurre nuovi gradi/luoghi.
2. PR separate, preferibilmente 1 feature o 1 contratto dati per PR; build/lint/test e browser 375/390/1440, feature flag e rollback.
3. Nessun importer theCrag, nessuna riscrittura di record G1/ID/slug originari, nessun merge massivo, nessuna modifica alle Actions live per una ricerca.
4. Copertura delle metriche pubblicata solo dopo n minimo e denominatore noto; le ascensioni personali rimangono private di default.
5. Se l'utente invia nuove fonti, mantenerle nel registro delle utility già analizzate anziché avviare un nuovo sottosistema.

## 7. Effetti sull'architettura esistente (verificati nel repo CB)

- Schede G1: src/lib/climbingCurated.ts valida ID, parentId, point e provenienza; **estendere** senza cambiare schema v1 in modo incompatibile.
- Grafo: src/lib/climbingDossierMetrics.ts discendenti, grado in origine e flag independentlyMapped. Ripartire da questi per C21/C27.
- Contributi: src/lib/climbingContributions.ts gestisce action edit/create/claim, patch, source_url, submit RPC, versioni, review, revert. **Non esiste un merge come action**: introdurre percorso admin distinto in C25.
- Topo: src/lib/climbingPhotoTopos.ts verifica foto/overlay e licenze Commons, src/components/ClimbingPhotoTopos.tsx e ClimbingTopoDraftEditor.tsx; **non creare un secondo editor**.
- Tick: src/lib/useClimbingTicks.ts salva solo un Set di routeId completati; C23 richiede eventi append-only senza perdita della spunta.
- Run: .github/workflows/climbing-enrich-g1-facts-v1.yml esegue Python3.12 e produce audit su build; prima di adottare thecrag-py-runlog confrontare con l'artifact audit esistente.
- Cross-cutting: accesso Supabase RLS, audit versioni, identity-first, frontend MapLibre e CSS condivisi, documenti canonici. Senza modifica delle fonti non pubblicare score/grade "certi" derivati da input insufficienti.

**Stato:** audit documentale + sorgente completato; test di esecuzione non effettuati; tutte le integrazioni sono proposte da pianificare su PR dedicate.
