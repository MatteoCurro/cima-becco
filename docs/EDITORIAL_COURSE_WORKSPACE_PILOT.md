# Gestisci scheda: pilota pubblicazione corso

Il percorso del gestore è **scheda pubblica → Gestisci scheda → Nuovo corso → Pubblica → Visualizza scheda**. Usa la testata del sito e la struttura editoriale condivisa; titolo, descrizione, tipo, luogo e almeno una sessione costituiscono il percorso base. Luogo strutturato, prezzo e posti si aprono solo se servono. La palestra assegnata è proposta solo per un corso indoor. Salvare una bozza è facoltativo, non c’è un'approvazione umana per un nuovo corso del gestore.

La bozza di descrizione della scheda e la moderazione dei contributi restano distinte. La lettura dell’incarico corrente decide quali azioni si vedono, non chi può scrivere: PostgreSQL ripete i controlli dell'assegnazione e usa una singola transazione (PR #361). Un esito ignoto conserva lo stesso payload e UUID per evitare duplicazioni. Le bozze preesistenti, il ritiro, il redattore e il pubblico seguono i flussi già attivi. Modifica diretta di corsi esistenti, editor ricco per Notizie, Media e I miei contenuti non sono ancora migrati al nuovo flusso.

## Prova isolata

In una copia di lavoro, avviare Vite sulla porta 5497 con questi valori sintetici:

```sh
VITE_SUPABASE_URL=http://fixture.localhost:5412 VITE_SUPABASE_KEY=synthetic-key \
VITE_COMMUNITY_ACCOUNTS_ENABLED=true VITE_EDITORIAL_ADMIN_ENABLED=true \
VITE_ORG_DOSSIER_MANAGEMENT_ENABLED=true VITE_ORG_PRIVATE_BOARD_ENABLED=true \
VITE_ORG_BOARD_PUBLICATION_ENABLED=true VITE_ORG_DIRECT_COURSE_ENABLED=true \
npm run dev -- --host 127.0.0.1 --port 5497 --strictPort
```

Con dipendenze del repository installate, impostare `BOARD_QA_PGLITE` al modulo ESM assoluto di PGlite e facoltativamente `BOARD_QA_CHROMIUM` al browser di test. Eseguire `node tests/fixtures/editorial-course-workspace.mjs`: l'app usa percorsi reali, Auth e HTTP intercettati, SQL effettivo in memoria. La fixture verifica risultato pubblico e anonimo, percorso di 390 px, nessuna duplicazione dopo una risposta persa, e azioni non offerte al redattore. Non è un test di Safari iOS o del servizio PostgREST reale. Il candidato non modifica flag, workflow Pages, database reale, incarichi o pubblicazioni. La nuova esperienza rimane spenta finché non viene abilitata esplicitamente, dopo verifica separata.
