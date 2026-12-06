# Recapiti pubblicati per palestre e CAI

Candidato integrato, con gate indipendente e spento come impostazione predefinita. Nulla è attivo in produzione. Scrivere una revisione privata, pubblicare la descrizione o ripristinare una revisione non attiva i recapiti. Solo la nuova azione esplicita di un amministratore legge dal contenuto corrente due campi ammessi: sito HTTPS e telefono istituzionale. Non espone email, ID revisioni, cronologia o altre informazioni nella lettura anonima. La proiezione si ritira separatamente e non tocca i valori Atlas. Una sola tabella privata conserva la storia append-only; usa la stessa serratura, lo stesso controllo versione della revisione e una versione della pubblicazione propria.

## Prova isolata
In un database usa-e-getta creare ruoli anon/authenticated e schema auth di fixture con utenti id/email/email_confirmed_at e auth.uid() dalla GUC request.jwt.claim.sub. Applicare le quattro migrazioni reali 20261203210559, 20261203210600, 20261203210700 e 20261204152000, poi il candidato e tests/sql/cima_cms_org_contacts_publication_fixture.sql. Prova svolta con PGlite 0.3.14: draft, descrizione separata, proiezione esatta di due campi, versioni vecchie rifiutate, utente non autorizzato, ritiro e target inattivo. Nessuna sessione Supabase reale.

## Flusso e rilascio
Da scheda pubblica → Modifica in amministrazione → Recapiti. La sezione riusa il salvataggio, i controlli di pubblicazione e le classi esistenti. Si pubblicano solo sito e telefono istituzionali. Bozza, descrizione, email e proposte non cambiano la vista pubblica. Il dossier torna ai dati Atlas campo per campo quando uno è omesso, o per tutti i campi al ritiro. La sezione e le letture pubbliche chiedono `VITE_EDITORIAL_ORG_CONTACTS_ENABLED=true`: il gate resta spento senza migrazione applicata e collaudo completato. Nessuna nuova dipendenza dal lotto CSS.

Il fixture browser `tests/fixtures/editorial-org-contacts.mjs` usa il Vite locale (porta 5497) e blocca qualunque richiesta a servizi reali. Completare il test browser sopra la prova SQL isolata; non collaudare con una scheda cliente in produzione.

Prova 06/12: TypeScript OK; Chromium palestra King Rock a 390 px e CAI Cuneo a 1440 px, percorso completo da scheda pubblica ad amministrazione, salvataggio, pubblicazione, verifica pubblica e ripristino Atlas al ritiro (sessione e HTTP di test). Separatamente regressione palestra a 390 e 1440 px: cambio tab conserva bozza, Media prefiltrata e ritorno alla stessa scheda, nessuna scrittura.
