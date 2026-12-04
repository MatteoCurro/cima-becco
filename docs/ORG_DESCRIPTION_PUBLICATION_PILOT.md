# Pubblicazione esplicita della descrizione CAI/palestre

La bozza è sempre privata. Il pannello consente a un amministratore del sito di premere **Pubblica**, controllare il numero della revisione salvata e confermare, oppure premere **Ritira** e confermare. Non si pubblicano campi contatto, storico, sorgente, account o note. Non inserire nella descrizione dettagli personali o prove di rivendicazione.

| Azione | Stato editoriale | Sul sito |
| --- | --- | --- |
| Salva prima bozza | nuova revisione privata | resta testo originale |
| Pubblica e conferma | appunta la revisione corrente | solo descrizione scelta |
| Nuova bozza o ripristino storico | aggiunge una revisione privata | resta la descrizione già pubblicata |
| Stato concorrente su bozza o pubblicazione | HTTP 409, nessun effetto | resta la decisione concorrente già confermata |
| Ritira e conferma | punta a nessuna descrizione e registra la decisione | torna il testo dell'Atlante alla successiva lettura |
| Dossier inattivo o API assente/irraggiungibile | nessuna pubblicazione letta | resta il testo dell'Atlante |

La decisione è atomica con il lock dell'editor e richiede sia la revisione corrente sia un contatore monotono dello stato pubblico. Il ritiro non cancella revisioni; un successivo ripristino non equivale a ripubblicare. La RPC anonima identifica una sola scheda canonica attiva e restituisce esclusivamente `description`. Non si usa HTML utente, né si modifica un asset o il dataset originale.

I dossier leggono il testo a runtime in una sola richiesta con timeout e fallback, gli indici non fanno richieste per scheda. HTML statico, meta description, canonicals, sitemap e fonti dell'Atlante non cambiano. Il testo nuovo è visibile agli utenti sul dossier; non si promette aggiornamento immediato in una scheda già aperta o nel crawler. L'originale verificato e le sue fonti restano conservati.

Questo passo è distinto da pubblicazione news/corsi, upload, GPX, assegnazioni di ruoli o editing di altre famiglie; nessuna modifica al progetto Supabase live. Applicare la migrazione additiva solo nella normale sequenza di release, dopo collaudo isolato, mantenendo gli schemi privati non esposti. Per disattivare una singola descrizione usare **Ritira**; per rollback operativo rimuovere l'accesso alla RPC pubblica e ripristinare il renderer precedente senza cancellare revisioni/audit.
