# Piano V1: profilo, diario e statistiche personali

**Stato: piano, nessuna modifica a schermate, visibilità o dati in produzione.** Ambito: profilo dell'utente, non dossier CAI/palestre né profili di persone dell'Atlante. Si integra con [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md) §§2, 4, 6, 7 e 9.

## Audit della base attuale

| Oggi | Problema e conseguenza |
|---|---|
| `AccountPage`, `AccountCompleted` e `atlasCompletions.ts`: diario privato di vie, sentieri e ferrate spuntati. | Sono spunte per ID, non prove di percorrenza né uno storico ripetibile. L'upsert può aggiornare la data; per le righe storiche è «Segnato il», non «Percorso il». Il consenso `count_public` contribuisce solo al totale anonimo della scheda. |
| `AccountStats`: somma distanza/dislivello delle proprie schede caricate e conta download. | Le statistiche editoriali non equivalgono a km effettivamente percorsi. Spostare download e totali pubblicazioni in «I miei contributi», senza farne KPI personali. |
| `PublicProfilePage` mappa i percorsi salvati condivisi nelle «Attività condivise» del `ProfileTemplate`, con fallback generici verso `#routes`. | Un preferito condiviso non è un'attività. Separare le raccolte, togliere il fallback e la CTA «Atlante/Esplora» interna al profilo; la navigazione globale resta accessibile. |
| Bibbia §4 documenta opt-in all'identità; la migrazione `20261130133545...` imposta invece l'identità di un nuovo account confermato pubblica, lasciando salvati e attività privati. | Non usare la visibilità dell'identità come consenso per dati personali. Non modificare la preferenza di nessuno e non riconciliare il default con una migrazione implicita in questo lavoro. |

## Profilo e feed

**Area personale: Panoramica · Diario · Statistiche · Salvati · Contributi.** Impostazioni/privacy rimangono in una voce dedicata. Prima visita: capire al volo dove sono le ultime uscite e come popolare il diario. Dal Diario, filtri per periodo, disciplina e origine; feed cronologico a gruppi mensili, paginato con «Carica altre», non feed infinito/social. Episodi sezione «Uscite», «Completamenti segnati», «Salite»; i contributi editoriali hanno stato e data propri, non sono gite. La vista «Salvati» non altera il feed né i conteggi. Voci senza dettagli non diventano link generici. Conservare il collegamento puntuale «Apri scheda» solo come azione secondaria di una riga davvero correlata; un'associazione Atlas candidata si vede solo durante la revisione/editing, non come elemento autonomo nel profilo.

**Profilo pubblico:** identità e bio ammesse dalla proiezione server; «Attività condivise», «Contributi pubblicati» e, solo se opt-in preesistente, «Raccolte condivise» come sezione separata. In assenza di contenuti nessuna lista inventata o ripiego su Esplora. Niente posizione in tempo reale, tracciati privati, contatti, date dettagliate derivate o statistiche personali esposte nella V1. La visibilità di un elemento è indipendente da quella dell'account e dal conteggio anonimo Atlas. Revoca toglie card e anteprima senza attendere un rebuild; nessun deep link a privato, pendente o revocato.

**Desktop:** shell V1 esistente, feed leggibile a sinistra e copertina/anteprima selezionata a destra, senza nascondere le statistiche dietro hover. Focus e pulsante riproducono l'anteprima; abbandonata l'anteprima, ritorno alla copertina. **Mobile:** header e filtri in colonna, KPI leggibili senza scorrimento orizzontale, tap esplicito per mappa/foto, ritorno alla stessa posizione del feed. Segnaposto sobrio, niente mappe vuote; separare dati mancanti, caricamento ed errore. Verifiche tastiera, rotazione, focus, contrasto e reduced motion.

## Cosa calcolare e attribuire

| Dato | Regola V1 |
|---|---|
| Km percorsi e dislivello positivo | Soltanto da un'`activity_record` dichiarata **effettivamente percorsa**, con geometria ammissibile e misurazione versionata. Un GPX soltanto aperto, pianificato, inoltrato, approvato o condiviso non è un'uscita. Una gita può rimanere privata anche se associata a una scheda Atlante. |
| Misura GPX | Misura geodetica per segmento, mai sommare salti fra segmenti; usare geometria finale e tagli confermati, stessi metri server e client, arrotondare solo in UI. Dislivello positivo con smoothing documentato e detector di quota mancante; non usare `0` come fallback, non sommare tratti mancanti come se fossero piatti. Mostrare per es. «124 km misurati · 7/9 uscite» e «Dislivello non disponibile» dove manca. Una bella traccia non è validazione della sicurezza. |
| Completamenti sentieri e ferrate | Contare soltanto la dichiarazione esplicita «L'ho fatto» o un'uscita con associazione confermata **e** completamento dichiarato. Conteggi «distinti» per tipo e ID canonico; «ripetizioni» solo da uscite con ID/dati sufficienti, non inferite da timestamp di import. La distanza ufficiale di una scheda spuntata, se mostrata, è lunghezza dell'itinerario non km percorsi. |
| Vie e gradi | Contare solo salite dichiarate riuscite, non tentativi/salvati; separare vie uniche da salite registrate. Distribuzione e grado più alto distinti per disciplina, scala dichiarata e stile quando noto (es. boulder/font, sportiva/francese); «senza grado» esplicito. Nessuna conversione silenziosa e nessun confronto numerico con classi ferrata; tipologia outdoor e indoor separate. |
| Attribuzione e qualità | Per ogni riga etichetta «Registrata da GPX», «Dichiarata da te» o «Dati della scheda» e fonte/versione interna. Matching automatico solo candidato: titolo simile, vicinanza o sovrapposizione non attestano la salita. Badge futuri basati su eventi idempotenti e consensi, non visite, download o proposte pendenti; niente classifiche in questa fase. |

**Deduplica:** ID attività immutabile e fingerprint geometria normalizzata per utente, conservando confini dei segmenti. Stesso file/import ritentato nello stesso episodio è idempotente; lo stesso itinerario in date distinte può indicare uscite distinte, con conferma se ambiguo. Unire spunta e uscita solo una volta per conteggio dei distinti, senza raddoppiare km né nascondere una ripetizione reale. Non confrontare fingerprint tra account. Aggregati per utente privati, con ricalcolo dopo edit, ritiro/cancellazione e aggiornamento della versione delle misure.

## Sequenza e criteri per chiudere

1. **Riorganizzare senza nuovi dati pubblici.** Separare feed, completamenti, salvati e contributi; rimuovere CTA e link Atlas generici; tenere i permalink specifici. Test visivi e tastiera a 320/390/1440 px; tre stati anonimo, proprietario, visitatore; nessuna card per salvataggi non concessi e nessun fallback errato all'indice.
2. **Statistiche private fondate sui dati.** Adattatori per tick esistenti, diario e grade; import attività esplicito separato dall'invio tracce Community. Golden test: GPX multi-segmento, quote parziali, doppio import, ripetizione su altro giorno, vista/condivisione senza percorrenza, tentativo vs salita, tick + GPX, grado mancante/scale diverse, modifiche e cancellazioni. Esiti attesi: vista e bookmark aggiungono esattamente zero; fixture con segmenti separati non somma il salto; fixture quantità ignota rende «Non disponibile», non zero.
3. **Proiezione pubblica e controlli.** Interrogazioni limitate alle righe già consentite dal server; test anonimo e utente estraneo non leggono righe private né ID interni non necessari. Revoca trasversale immediata su feed/preview e asset pubblici; account pubblico non deve aggiungere automaticamente nessuna activity, tick, foto o statistica. Nessun campo di consenso pre-selezionato per gli elementi personali; test di regressione anche con vecchi account pubblici.
4. **Rilascio futuro separato.** Misurare in staging con dataset di test, confermare i numeri a zero falsi positivi e verificare route/permessi prima di mostrare le nuove statistiche. Non riutilizzare i totali editoriali come fallback. Collegare la gamification solo dopo questo gate.

**Fuori perimetro del piano:** modifiche live, nuova migrazione dei default, monetizzazione, feed globale/follower e approvazione automatica dei correlati.
