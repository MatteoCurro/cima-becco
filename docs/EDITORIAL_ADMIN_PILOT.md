# Pannello editoriale privato: candidato 1

Questa fetta gestisce **descrizioni** di schede CAI e palestre: elenco e ricerca del registro canonico, cronologia, confronto e ripristino come nuova revisione. Niente richieste/assegnazioni da UI, bacheca, upload, GPX, overlay pubblico o cambi a schede/sitemap. Una descrizione salvata rimane privata. I dati pubblici verificati non vengono rimpiazzati. Il backend conserva eventuali altri campi storici nel confronto completo, ma il primo editor non li modifica.

- `/amministrazione/` è una shell statica noindex/nofollow non inserita in sitemap o navigazione; non contiene record. Compare nel dist solo con `VITE_EDITORIAL_ADMIN_ENABLED=true`. Login account esistente; dopo login la UI interroga `cima_org_is_admin` prima di montare l'editor. La sicurezza reale è SQL: a ogni lettura/scrittura il server verifica l'utente nel registro admin separato, non ruolo gestore o metadati cliente. Nessun record amministratore è inserito dal repo.
- Applicare in un database dedicato di collaudo le **tre** migrazioni additive `20261203210559` (directory admin), `20261203210600` (registro e RPC ruolo organizzazioni), `20261203210700` (revisioni). Verificare che gli schemi privati non siano esposti dal Data API. Non applicare il vecchio schema sociale generale. Se è già presente una tabella con lo stesso nome, fermarsi e confrontarla: non fondere grant o dati automaticamente.
- `node scripts/prepare_org_registry_v1.mjs > registry.stage.sql` genera registro da snapshot corrente, senza assegnazioni di prova. Verificare ID e numero, poi applicarlo soltanto al database predisposto. Prima di attivare il pannello nel progetto reale, un operatore autorizzato conferma l'account admin verificato e le relative autorizzazioni tramite Supabase, in un passo separato; nessun ruolo reale creato in questo PR.
- Non attivare il flag nei workflow di release finché non è superato il test con Auth/PostgREST effettivi in un ambiente isolato. Con flag spento non viene generato il permalink statico. Per rollback usare release/flag precedente; per revocare effettivamente i permessi agire anche sulla directory server e, se necessario, sulle RPC autorizzate. Non cancellare le revisioni.

## Riproduzione locale

Costruire con credenziali **test-only**, endpoint Supabase esclusivamente loopback, e metadati canonici:

```sh
VITE_EDITORIAL_ADMIN_ENABLED=true VITE_COMMUNITY_ACCOUNTS_ENABLED=true \
VITE_SUPABASE_URL=http://127.0.0.1:38007 VITE_SUPABASE_KEY=editorial-local-only \
SITE_URL=https://www.cimabecco.it VITE_SITE_URL=https://www.cimabecco.it npm run build
CMS_PGLITE_MODULE=/percorso/isolato/pglite/dist/index.js \
CMS_CHROMIUM=/percorso/isolato/chromium node tests/fixtures/editorial-admin-local-e2e.mjs
```

La fixture usa Chromium reale, client Supabase del sito, un adapter HTTP **solo loopback** con token firmati effimeri e le stesse migrazioni in un database PostgreSQL WASM, senza account, dataset o API esterni. Prova separatamente admin, anonimo, utente confermato e gestore assegnato (UI e RPC), salvataggio, confronto, conflitto e ripristino. Non dimostra configurazione del progetto, email/password reali o semantica completa di PostgREST; rifare in stage prima del rilascio, senza abilitare registrazioni pubbliche.

## Dopo il pilota

Per vedere revisioni sul sito pubblico occorrono una pubblicazione esplicita, proiezione separata con whitelist, eventuale precedenza dei dati verificati rispetto al gestore, revoca/rollback e controllo delle pagine statiche. Per le foto serve un flusso distinto e completo: quarantena privata, ricodifica, anteprima, approvazione, derivato controllato, revoca e cronologia della copertina. Questa bozza non implementa nessuna di queste pubblicazioni.

### Conflitto tra due sessioni

Una revisione basata su una versione superata riceve HTTP 409, codice `PT409`. Non è il SQLSTATE `40001`, riservato ai fallimenti di serializzazione transitori e soggetto ai retry di PostgREST. Il server mantiene lock e confronto esatto della versione; non riscrive il vincitore e non aggiunge una versione per chi perde. L'interfaccia conserva la bozza finché l'operatore sceglie di ricaricare. Nessuna migrazione di produzione è stata applicata da questa preparazione.
