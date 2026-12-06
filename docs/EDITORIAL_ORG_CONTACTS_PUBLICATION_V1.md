# Recapiti pubblicati per palestre e CAI

Candidato backend. Nulla è attivo in produzione. Scrivere una revisione privata, pubblicare la descrizione o ripristinare una revisione non attiva i recapiti. Solo la nuova azione esplicita di un amministratore legge dal contenuto corrente due campi ammessi: sito HTTPS e telefono istituzionale. Non espone email, ID revisioni, cronologia o altre informazioni nella lettura anonima. La proiezione si ritira separatamente e non tocca i valori Atlas. Una sola tabella privata conserva la storia append-only; usa la stessa serratura, lo stesso controllo versione della revisione e una versione della pubblicazione propria.

## Prova isolata
In un database usa-e-getta creare ruoli anon/authenticated e schema auth di fixture con utenti id/email/email_confirmed_at e auth.uid() dalla GUC request.jwt.claim.sub. Applicare le quattro migrazioni reali 20261203210559, 20261203210600, 20261203210700 e 20261204152000, poi il candidato e tests/sql/cima_cms_org_contacts_publication_fixture.sql. Prova svolta con PGlite 0.3.14: draft, descrizione separata, proiezione esatta di due campi, versioni vecchie rifiutate, utente non autorizzato, ritiro e target inattivo. Nessuna sessione Supabase reale.

## Prossimo passo
Collegare la sezione Contatti di OrganizationEditorialCms, anteprima dei due valori effettivi e due azioni esplicite; al ritiro o per un campo assente, dossier palestra/CAI torna alla fonte Atlas campo per campo. Mantenere il gate spento fino al collaudo del pannello da scheda live, dei permessi e dell'immutabilità di Descrizione e Proposte. Nessun nuovo workflow Pages o dipendenza dal lotto CSS.
