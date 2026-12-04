# Pannello editoriale CAI e palestre: rilascio o rientro

**Stato:** candidato non attivato. Perimetro #327–#344: descrizioni versionate, confronto/ripristino, proposta/revisione, pubblicazione o ritiro espliciti, richieste e assegnazioni di scheda con audit, ordine/copertina/nascondi di foto locali già approvate. Non include archivio Community, news/corsi, upload, GPX, altri campi/tipi, sostituzione diretta del responsabile, né revoca di un file statico già pubblicato. Le versioni e le note non diventano pubbliche.

Prova d'integrazione locale sul candidato: OFF uguale a main su 72.045 HTML normalizzati (solo hash bundle) e 25 XML sitemap; ON aggiunge soltanto la shell amministrativa, cambia 159 dossier palestra che avevano foto statiche senza rimuovere percorsi o modificare sitemap. Browser loopback: OFF con sessione presente non interroga il pannello e conserva la foto King Rock; ON mantiene il percorso invio/revisione/rifiuto/pubblicazione distinta. Schema + registri e ACL sono stati provati su PostgreSQL/WASM isolato; la prova Auth/PostgREST nativa del prodotto di riferimento è linkata sotto. Nessun nuovo run nativo duplicato.

Aggiornamento di integrazione: main `5297213` ha aggiunto soltanto dati di passi/laghi e metadati bacheca ufficiale CAI, senza modifiche sovrapposte al pannello. Dai dati composti il registro e l'inventario generati sono byte-per-byte invariati: SHA256 `82ab22079bc66384943c473d2ecb29d1e57eb7be7e2bc927cd645f2ac538e737` e `8deb41b0a1b4bd0fba3d0e7da1aa4c8ce3654bce07dc86d4443db68a1aad4882`. Il [checkpoint mirato per il primo impianto Supabase Free](./ORG_PANEL_FIRST_INSTALL_CHECKPOINT.md) formalizza quando si può fare rientro senza esportare dati preesistenti. Non sostituisce un backup completo e non si riusa automaticamente se gli oggetti esistono o sono già popolati.

### 0. Congelare e controllare prima di qualsiasi azione reale

- Registra SHA del candidato effettivo, SHA di main e dell’ultimo Pages deploy riuscito, ID del precedente artifact e configurazione Pages attuale **senza segreti**. La base di questo consolidamento è main `266c99d` e #344 `75f48b7`; se main avanza, riesamina diff e test prima dell’approvazione. Nessuna promozione dei rami Community.
- `Deploy` parte automaticamente solo su push a main oppure per dispatch; una bozza non pubblica, ma può avviare le normali verifiche PR. Non fare dispatch da branch candidato: il workflow pubblica su Pages. Il flag GitHub `CIMABECCO_EDITORIAL_ADMIN_ENABLED` è OFF se non vale letteralmente `true`; viene passato nel solo step build come `VITE_EDITORIAL_ADMIN_ENABLED`, per Vite **e** per il generatore statico. Per il pannello serve *anche* la configurazione account beta e il permesso admin server; non attivare signup pubblico, analytics o altri toggle. Usare lato browser soltanto la chiave publishable.
- Con OFF l’admin non ha shell o link, claim/proposta e proiezioni non fanno letture di pannello; HTML e immagini social delle palestre restano quelle del catalogo. Con ON la galleria usa il risultato a runtime (non incorpora in HTML o social una foto che potrebbe essere stata nascosta); la scheda ha OG neutro, i file statici già serviti restano accessibili per URL. Canonical, noindex delle schede già noindex, sitemap e testo di base non dipendono dal DB. La shell admin è noindex/nofollow e non in sitemap. La pubblicazione testuale cambia il testo solo a runtime e non implica invalidazione immediata di cache/SEO.

### 1. Ripetere in un ambiente effimero isolato

- Riproduzione di riferimento: [workflow e fixture con risorse usa-e-getta](https://github.com/MatteoCurro/cima-becco/blob/8459b1e3f2e23688420bda55c3391506b1b7993b/.github/workflows/test-description-review-once.yml), [run nativo verde](https://github.com/MatteoCurro/cima-becco/actions/runs/47357971468). La fixture è anche in `tests/fixtures/organization-panel-native.mjs`: non ha trigger automatico. Usare Node 22, `npm ci`, Supabase CLI 2.98.2 e Chromium Playwright 1.63.0 Noble, solo in un runner/sandbox monouso. Mai collegare la CLI o impostare credenziali remote. Il job documentato avvia DB/Auth/REST/Kong in loopback, esclude servizi non necessari, genera account `.test`, testa login reale al browser e poi esegue `supabase stop --no-backup`. La service key locale si usa solo nel seeding del job, non nel browser. Adattare il percorso della fixture nel job alla copia qui inclusa se la si esegue dal candidato.
- Ripetere typecheck e test mirati. In una build senza endpoint esterno confrontare a OFF le schede King Rock, Salewa e CAI Cuneo con l’ultima release: hero, foto/galleria, crediti e OG da HTML, non solo da JS; niente shell amministrativa. Con ON verificare shell/robots/no sitemap, gallery neutra da HTML e immagini dopo risposta anonima, e gli scenari nativi Admin/Editor/richiedente con dati sintetici. Test di grant: `tests/sql/cima_org_panel_release_acl.sql` gira con l’operatore locale, dopo l’ultima migrazione, senza leggere `auth.users`; l’esposizione degli schemi va verificata anche nella configurazione Data API.
- Per confronto riproducibile, eseguire su main di riferimento e sul candidato (prima OFF, poi ON) `npm run build` con identici metadati/sorgenti e impostazioni account. Dopo ogni build, `node scripts/verify_org_panel_release_artifacts.mjs snapshot dist <main|off|on>.json`; tenere solo i tre manifest se manca spazio. Poi `node scripts/verify_org_panel_release_artifacts.mjs compare main.json off.json on.json`. Confronta gli hash degli HTML normalizzando solo i nomi hash dei bundle e confronta i sitemap XML integralmente. Verificare anche la resa JS in Chromium con dati loopback.
- Prima della produzione, fare funzionare in staging compatibile *o* ricreare l'intero test effimero dalla revisione finale. L’esito locale non prova plan backup, config Supabase reale o accessi umani. Se non c’è un ambiente dedicato, non trasformare produzione in staging.

### 2. Preparare registro, ordine SQL e backup (solo dopo approvazione separata)

1. Operatore Supabase autorizzato identifica progetto e DNS reali senza stampare chiavi/token, controlla il ledger delle migrazioni e che i tre schemi privati non figurino in *Exposed schemas*. Se esistono tabelle/funzioni omonime con altra definizione o grant, **stop**: inventario e piano differenziale. Non eseguire `db push` generico, lo schema legacy o migrazioni di altri rami. Nessun DDL produttivo da questo documento senza approvazione.
2. Verificare che un backup ripristinabile sia disponibile sul piano reale; scegliere snapshot/checkpoint PITR solo se effettivamente disponibile, altrimenti export autorizzato degli oggetti/registri/puntatori del pannello già esistenti, cifrato, accesso minimo, data/SHA e prova di restore fuori produzione. Primo impianto: documentare assenza e backup configurazione/grant/deploy; se manca un rientro verificabile, **stop**. Per impianto realmente vuoto e additivo, il checkpoint verificato sopra può essere il rientro funzionale; non applicarlo a oggetti preesistenti. Trattare prove di delega/note come private, non allegarle a GitHub.
3. Preparare i due file SQL **dal checkout del candidato esatto** e conservare SHA dei registri; generare non esegue SQL:

   ```sh
   node scripts/prepare_org_registry_v1.mjs > org-registry.sql
   node scripts/prepare_gym_gallery_registry_v1.mjs > gym-gallery-registry.sql
   sha256sum public/data/atlas/climbing-gyms-v1.json public/data/atlas/cai-organizations-v1.json org-registry.sql gym-gallery-registry.sql
   ```

   Snapshot del candidato: 264 palestre, 160 entità CAI, 709 foto autorizzate nell’inventario. Controllare numeri e hash prima di qualunque eventuale seeding. Registry: fonte `climbing-gyms-v1.json` + `cai-organizations-v1.json` per target canonici attivi; inventario derivato solo dai file locali approvati e hash di bytes. Il seed anagrafico è un upsert, **non** disattiva target assenti o riattiva target già sospesi; inventariare difformità o target dismessi e gestirli con decisione distinta prima di usare quel target. Il seed gallery disattiva soltanto elementi non nel nuovo snapshot, non cancella revisioni; un asset ID riutilizzato con bytes diversi ferma il seed. Se target e galleria non corrispondono al dataset del build, **stop**.

4. In una finestra di change autorizzata, con feature OFF e nessuna assegnazione reale, applicare una volta e verificare ledger dopo ogni file, in quest’ordine:

   | Ordine | Migrazione |
   | --- | --- |
   | 1 | `20261203210559_cima_admin_directory_v1.sql` |
   | 2 | `20261203210600_cima_org_access_v1.sql` |
   | 3 | `20261203210700_cima_cms_editorial_v1.sql` |
   | 4 | `20261204133000_cima_gym_gallery_presentation_v1.sql` |
   | 5 | `20261204150000_cima_org_claim_review_no_replacement_v1.sql` |
   | 6 | `20261204152000_cima_cms_description_publication_v1.sql` |
   | 7 | `20261204154000_cima_org_description_proposals_v1.sql` |
   | 8 | `20261204160000_cima_org_description_review_v1.sql` |
   | 9 | seed `org-registry.sql`, poi seed `gym-gallery-registry.sql` |

   Il diff non cambia i workflow di migrazione né crea admin. Controllare grant/privilegi effettivi col test ACL: anonimo solo SELECT dei target attivi (catalogo) e due RPC pubbliche — proiezione testo singola e presentazione foto; niente note, storico, autori, claim/assegnazioni/lookup o scritture. Le RPC private richiedono identità e verificano l’autorizzazione sul server; il flag frontend e `noindex` non sono barriere di sicurezza. L'elenco amministratori va verificato/controllato da un operatore autorizzato: confermare identità, email verificata, approvazione e accesso esclusivamente necessario, senza presumere che un account conosciuto abbia già il ruolo. Eventuali nuovi grant reali richiedono decisione separata e verificata. Non esportare utenti da `auth.users` per questa prova.

### 3. Prima pubblicazione e controlli a sola lettura

- Dopo approvazione, dark deploy con flag OFF e verifica artifact reale; solo dopo prova nativa, ACL e verifica admin, scelta separata e documentata di ON e un deploy sequenziale che riusi la configurazione controllata. Nessun altro flag cambia. Registrare SHA e URL Actions.
- In una sessione pulita, aprire nell’ordine `/`, `/palestre/`, `/palestre/king-rock-verona/`, `/sezioni-cai/cai-cuneo/`, `/amministrazione/`, `/sitemap.xml`. Conservare HTTP, canonical, robots, crediti e copertina attesa, nessuna query di pannello in OFF, assenza del pannello per anonimo/non-admin in ON. Gallery ON: una proiezione anonima permette foto approvate soltanto; testo resta quello del catalogo finché non viene pubblicata una revisione. Niente login o richieste usando identità inventate su produzione; nessun invio, grant, pubblicazione o upload di prova su produzione.
- Solo il vero amministratore approvato può verificare in lettura che `cima_org_is_admin()` risponda true e che il pannello apra ricerca/scheda. Con un utente ordinario già autorizzato a provarlo, aprire solo il gate (nessuna scrittura), deve essere negato. Per la scrittura usare ambiente effimero; in produzione la prima vera operazione deve essere una decisione editoriale autorizzata, non un test.

### 4. Rientro senza cancellare la storia

1. Mettere OFF e ridistribuire l’ultimo artifact/codice noto a flag OFF se l’attivazione del flag fallisce; controllare da sessione pulita shell assente, statiche/foto/OG originali, pagine canoniche e assenza di chiamate di pannello. Un rollback di UI non revoca RPC o sessioni già aperte.
2. Se il problema è lato autorizzazioni, chiudere contestualmente la superficie server: operatore esamina lista di grant, revoca mirata di `EXECUTE` sui soli entry point interessati e dei permessi admin/assegnazioni rilevanti tramite percorso autorizzato e audit. Tenere traccia delle ACL originali, verificare PostgREST anon/authed prima di riattivare. Non applicare revoche generiche al progetto o agli account beta. Non aspettare il deploy per contenere una fuga server.
3. Testo errato singolo: ritiro esplicito o ripristino come nuova revisione e Pubblica deliberato; gallery: revisionare la presentazione o usare OFF (può rimostrare foto del dataset statico). Se una foto va rimossa **per privacy o diritti**, coordinare a parte rimozione dell'asset e cache/CDN; nascondi/rollback UI da soli non revocano byte già pubblicati.
4. Non fare `DROP`, non riscrivere audit, non cancellare revisioni o importare un vecchio snapshot sopra dati più nuovi. Backup è ultima risorsa per incidenti gravi, con restore guidato e con verifica di storico/ACL. Registra motivazione, cutoff, gli status di coda e l’esito verificato.
