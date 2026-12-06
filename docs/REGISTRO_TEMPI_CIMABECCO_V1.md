# Cima Becco — Registro tempi, iterazioni e allerte

Avvio del nuovo conteggio: **06/12/2026 06:42 ora italiana (05:42 UTC)**. Le prove precedenti restano nel [piano operativo](PIANO_OPERATIVO_CIMABECCO_V1.md); non le conto di nuovo e non attribuisco ore retroattive senza evidenza. La stima di riferimento è 42 lavorazioni e 32–57 ore attive per la prima passata; **non** è un conto alla rovescia di 57 ore di calendario.

## Come misurare
- **Tempo trascorso.** A ogni checkpoint: ora effettiva del controllo meno ora di avvio del lotto e meno ora dell'ultima prova nuova. Il calendario continua durante attese e pause. Segnare il motivo dominante: lavoro, attesa CI, accesso, blocco esterno o pausa senza esecuzione. Un risveglio ritardato riporta l'ora effettiva, non quella programmata.
- **Tempo attivo.** Annotare intervalli di lavoro effettivamente osservabili, arrotondati a 5 minuti, con riferimento a un checkout/job o prova. Non inferire attività dal tempo fra due messaggi o dall'esistenza di un job in attesa. Se manca la misura scrivere «non misurato»; non è zero. Un test non presidiato è attesa, non lavoro attivo. Il totale di calendario non somma i lotti in parallelo; per ore attive complessive contare un intervallo sovrapposto una sola volta, mantenendo distinte le eventuali stime di impegno per lotto.
- **Iterazioni.** Segnare `x/N` chiuse con evidence (commit/prova/dati utilizzabili, o sblocco verificabile), criterio raggiunto e prossimo passo. Tentativi senza risultato utile vanno nel registro come tentativi, non consumano una lavorazione *riuscita*, ma consumano tempo. Evitare doppi conteggi quando la stessa prova è citata in più lotti.
- **Previsione.** Confrontare prima l'esito con il criterio di consegna, poi ore attive consumate + stima aggiornata del residuo con il range, e iterazioni riuscite con quelle ancora necessarie. Non calcolare una percentuale di qualità dal numero di commit.

## Livelli e correzione di rotta
Usare il livello più alto motivato da segnali osservabili; un blocco esterno non è un via libera per sovrastimare le ore attive.

| Livello | Quando scatta | Cosa cambia subito |
| --- | --- | --- |
| **Verde** | Prossima consegna verificabile e stima nella fascia; nessun blocco scaduto. | Continuare, non ripetere verifiche inutili. Check comunque a metà, alle ultime due lavorazioni e prima dell'ultima. |
| **Giallo · correggere** | Raggiunto almeno il 70% del tetto di ore attive o due lavorazioni residue, **e** manca ancora un risultato decisivo; oppure due checkpoint consecutivi, circa 60 minuti trascorsi, senza nuova prova in un lotto segnato in lavorazione. | Registrare causa e nuova previsione. Tagliare un passaggio ripetuto, riusare un flusso collaudato, isolare il blocco o prendere una consegna indipendente. Dichiarare esattamente cosa verificare entro il prossimo checkpoint. |
| **Rosso · ripianificare** | La previsione motivata supera il tetto di ore o le iterazioni residue; oppure circa 120 minuti senza un avanzamento sbloccante sul lotto in corso, oppure una data esterna concordata è a rischio. Due tentativi consecutivi sullo stesso ostacolo senza miglioramento fanno cambiare metodo anche prima. | Niente ripetizioni alla cieca: cambiare metodo o priorità, cercare una fonte/soluzione alternativa, dividere in una consegna autenticamente utilizzabile e il residuo. Annotare stima e criterio prima/dopo, dipendenza e impatto. Chiedere a Matteo solo se serve davvero un suo accesso o una decisione non delegabile. |

Quando un lotto è in attesa legittima o non in lavorazione, indicare **pausa/attesa** e la causa, con prossimo controllo. Non chiamarla lavoro. Le soglie di calendario servono a rendere visibili i ritardi anche senza ore attive, non a inventare continuità. Un cambio di budget conserva il valore precedente e il perché.

## Registro corrente
| Avvio del conteggio | Lotto | Lavorazioni dopo baseline | Ore attive misurate dopo baseline | Ultima prova disponibile / passo successivo |
| --- | --- | ---: | --- | --- |
| 06/12 06:42 | 03 · Pannello / area utente | 3/4 | Tempo attivo specifico del checkpoint non separato | 09:23: CI verde dopo ripetizione del singolo job. Rimane il rilascio, non eseguito. |
| 06/12 06:42 | 01 · Ricerca mappa | 1/3 | Tempo separato non misurato | 09:23: raggio visivamente fisso anche in test touch a 390 px; 4 partenze candidate riscontrate, non ancora indicizzate. |

Al checkpoint scrivere: `ora | lotto | trascorso dal via / dall’ultima prova | ore attive | iterazioni x/N | evidenza | livello + motivo | correzione e nuovo residuo`. Aggiornare le righe correnti e aggiungere uno storico sintetico quando cambia prova, livello, budget o scelta. Se invariato, aggiornare solo l'ultimo check. Nei messaggi dei 30 minuti incorporare i numeri nella riga **Risultato** e la correzione nella riga **Priorità**, senza messaggi aggiuntivi.

### 06/12 · 06:51
Circa 9 minuti trascorsi dall'avvio dei contatori; prima prova utile ora. Pannello 1/4, prossimo collaudo di rilascio nel turno dedicato e consegna contatti a parte. Restano 3 lavorazioni del lotto (forchetta 3–5 ore come budget attivo, ancora su fascia iniziale; senza nuova precisione non accorciare la stima). Mappa 0/3 perché il budget del payload non è ancora una ricerca che l'utente può effettuare. Nessuna produzione o SQL toccati.

### 06/12 · 07:21
Circa 39 minuti trascorsi dall'avvio. CSS #376 supera anche la pipeline PR; non online. Backend contatti #377 verificato in ambiente isolato e resta in bozza, senza toccare la produzione. Pannello a metà lotto e 2 lavorazioni residue: **giallo** perché manca la prova intera via UI. Correzione: un'unica prova da scheda → modifica → anteprima/publish → dato pubblico → ritiro, riutilizzando l'editor; niente seconda dashboard, niente duplicazione dei test server. Modelli studiati: bozza/pubblicazione dell'editor [WordPress](https://wordpress.org/documentation/article/wordpress-block-editor/) e versioni private dei [workspace TYPO3](https://docs.typo3.org/c/typo3/cms-workspaces/main/en-us/Introduction/Index.html); non replicare una gerarchia di nuovi workspace. Stima residua del pannello ancora compatibile con 3–5 ore attive del lotto, da ricalibrare sulla prova integrata; nessun rilascio o scrittura Supabase. L'indice mappa adesso si genera in modo ripetibile, indipendentemente dal deploy.

### 06/12 · 07:52
70 min trascorsi dal via, circa 31 minuti dal precedente checkpoint. Pannello **3/4**, meno di 15 min attivi osservati cumulativi, attese escluse. [#377](https://github.com/MatteoCurro/cima-becco/pull/377): scheda → pannello → salva → pubblica → visualizza → ritira e ripristina dati Atlante verificati. Chromium: palestra a 390 px, CAI a 1440 px, HTTP/auth simulati; SQL reale in database isolato nel checkpoint precedente; TypeScript e regressione navigazione/Media OK. Riutilizzati i controlli in un unico pannello. Esce dal giallo del flusso incompleto; resta la verifica del candidato di rilascio e del gate spento. Nessuna produzione o SQL live toccati.

Mappa **0/3**: [#374](https://github.com/MatteoCurro/cima-becco/pull/374) ha misurato 1.714.142 byte gzip di geometrie legacy al primo clic a Cortina. Correzione: non trasferire interi shard per cercare; geometria locale per il filtro, completa quando richiesta. Non cambiano priorità e budget senza una misura sul pacchetto alternativo.

### 06/12 · 08:22
Circa 100 min trascorsi dal via, 30 min dal checkpoint precedente. Pannello **3/4**, meno di 20 min attivi osservati cumulativi, attese escluse. [#377](https://github.com/MatteoCurro/cima-becco/pull/377): TypeScript, 12 test gate e Chromium. OFF non mostra il tab né legge/scrive recapiti; ON pubblica e ritira per palestra e CAI. Nessuna nuova variabile GitHub. Compatibilità con CSS #376 verificata con composizione senza conflitti; base main invariata. In attesa della [CI esatta](https://github.com/MatteoCurro/cima-becco/actions/runs/47622446090); non confondere col rilascio, che non è stato eseguito. Il CSS non deve aspettare migrazione né recapiti.

Mappa **0/3**: stessa preselezione di 178 candidati a Cortina, locale 82.501 B gzip contro 1.714.142 B da shard legacy; prova riproducibile nel candidato, non è ancora traffico browser. Metodo: misurare e collegare il renderer ai frammenti, poi verificare la parità del filtro nel browser, prima di contare una lavorazione. Non ci sono dati o SQL modificati in produzione.

### 06/12 · 08:53
Circa 131 min trascorsi dal via, circa 31 min dall'ultimo checkpoint. Pannello **3/4**, meno di 25 min attivi osservati cumulativi, attese escluse. [CI #377](https://github.com/MatteoCurro/cima-becco/actions/runs/47622446090): unitari e build verdi, un test WebKit dell'altimetro del permalink fallisce nel job browser classico. Non attribuito ancora a una regressione del candidato né a instabilità. Ripetizione limitata al singolo job, in corso al checkpoint. Non toccato il test e nessun rilascio. Giallo finché manca l'esito; se si ripete, confronto esatto col base invece di rilanciare tutta la suite.

Mappa **1/3**: pilota locale con il renderer esistente, cerchio fisso, click a Cortina con 39 passaggi; 5 richieste, zero shard legacy. Zoom +1 raddoppia i pixel, non cambia il cerchio geografico né le richieste. Stessi risultati geometrici degli originali su sei centri; dati pilota e browser desktop, non copertura nazionale o produzione. Prossimi gate: mobile, partenze documentate e copertura.

### 06/12 · 09:23
Circa 161 min trascorsi dal via, 30 min dal checkpoint precedente. Tempo attivo cumulativo osservato nelle finestre del lavoro: meno di 35 min, esclusa attesa; non attribuito due volte a lotti paralleli. Pannello **3/4**, [CI #377 verde](https://github.com/MatteoCurro/cima-becco/actions/runs/47622446090): singolo job WebKit ripetuto e passato, senza cambiare il test. Il blocco QA è rientrato, non resta una ragione per altre ripetizioni. CSS #376 separato, non richiede SQL. Nessun rilascio eseguito dal checkpoint.

Mappa **1/3**: aggiornato il piano su correzione di Matteo: **dimensione fissa sullo schermo**, area geografica che si restringe con lo zoom. [#374](https://github.com/MatteoCurro/cima-becco/pull/374) verificata anche su Chromium emulato touch a 390px, scelta del punto e pulsante via tastiera. Confrontati con luoghi e geometrie quattro riferimenti Sentiero Italia CAI: candidati per partenze esplicite di tappa, non accessi da valle; non ancora presenti nei risultati. Il prossimo adapter va provato senza estendere automaticamente la classificazione alle altre tracce.
