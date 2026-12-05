# Corpo formattato delle notizie — integrazione UI

L’editor è limitato alle nuove notizie e alle notizie già V1. La vecchia notizia continua a essere modificabile con il campo testo semplice senza promozione automatica; i campi e il corpo dei corsi non cambiano. Il testo formattato viene caricato soltanto su richiesta nella bacheca privata già autorizzata. La compilazione richiede `VITE_ORG_NEWS_RICH_EDITOR_ENABLED=true` per offrirlo; assenza, false o valori non riconosciuti lasciano la scrittura V1 OFF. Non è stato aggiunto a workflow o produzione. In OFF una bozza V1 è leggibile ma non modificabile via campo legacy; una notizia pubblica continua a essere renderizzata anche in OFF.

La UI non collega mai HTML/URL immagine. Consente i nodi news V1 di #359 senza mediaRef, usa la validazione client solo come aiuto e delega persistenza, limiti, ruoli e CAS all’RPC esistente. Dopo un update V1 confermato rilegge l’effettiva revisione dal server: se non coincide o non è disponibile, non ricostruisce ottimisticamente una copia pubblicabile, chiede di ricaricare. La lettura anonima usa solo lo snapshot pubblico con renderer React sicuro, senza Tiptap. I formati non riconosciuti non sono interpretati né perdono la versione.

Dipendenze allineate Tiptap OSS 3.31.3; lock prodotto con npm (nessun aggiornamento delle versioni preesistenti). Nel prototipo separato il chunk lazy misura 396.485 byte grezzi / 124.354 gzip; la misurazione di produzione deve venire dalla build integrata. Evitare pagine/servizi esterni, migrazioni o interruttori impliciti.

Per QA locale estendere la fixture esistente impostando `BOARD_QA_RICH=1` e un terzo origin 5497 con Bacheca ON, Rich OFF. Auth e trasporto HTTP sono simulati; PostgreSQL è reale in memoria, non il progetto Supabase live.
