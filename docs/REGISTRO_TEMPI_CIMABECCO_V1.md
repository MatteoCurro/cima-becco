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
| 06/12 06:42 | 03 · Pannello / area utente | 0/4 | Nessun intervallo ancora registrato | #367 online; prima prova da `Il mio Becco`: riprodurre colori/stati. Flusso contatti separato dal fix se serve. |
| 06/12 06:42 | 01 · Ricerca mappa | 0/3 | Nessun intervallo ancora registrato | #374: indice e 41.460 record verificati prima della baseline; prossima prova dal punto sulla topo ai risultati. |

Al checkpoint scrivere: `ora | lotto | trascorso dal via / dall’ultima prova | ore attive | iterazioni x/N | evidenza | livello + motivo | correzione e nuovo residuo`. Aggiornare le righe correnti e aggiungere uno storico sintetico quando cambia prova, livello, budget o scelta. Se invariato, aggiornare solo l'ultimo check. Nei messaggi dei 30 minuti incorporare i numeri nella riga **Risultato** e la correzione nella riga **Priorità**, senza messaggi aggiuntivi.
