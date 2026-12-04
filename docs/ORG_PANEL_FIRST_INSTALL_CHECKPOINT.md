# #346 | Checkpoint e rientro del primo impianto Supabase Free

Questo è un **checkpoint di schema e permessi**, non una copia del database, né una garanzia di restore. Non contiene righe di account, profili, note, dichiarazioni di delega, bucket o altri dati. Non presuppone che il piano Free abbia un backup automatico. Le procedure sotto non sono state eseguite su produzione.

## Condizioni rigide

- Valido **solo** per il primo impianto del delta esatto di #346. Prima di tutto attestare che i 55 oggetti mirati sono assenti: 3 schemi privati, 14 tabelle, 2 sequenze identity e 36 funzioni. L'inventario indica definizioni delle funzioni tramite impronta, ACL dirette incluse le colonne, RLS, indici, vincoli e policy, senza leggere righe delle tabelle. Attestare separatamente ledger, configurazione Data API (schemi privati non esposti), gate di Pages OFF e ultimo artifact buono. Verificare che non ci siano proprietari/ruoli ereditati o ACL di default inattesi. In caso di oggetto omonimo, grant inatteso o ambiente diverso, **non** installare o riaprire automaticamente.
- Verificato sull’SQL esatto: le otto migrazioni creano soltanto oggetti del pannello; due `CREATE OR REPLACE` del passo 5 agiscono su funzioni introdotte nel medesimo stack. I seed scrivono soltanto i due nuovi registri. La referenza ad `auth.users` introduce otto foreign key, con 16 trigger interni sul lato referenziato; non riscrive né legge account esistenti durante il seeding, non cambia le loro ACL, RLS o ruoli. Non compare un ruolo amministrativo finché un operatore autorizzato non lo assegna separatamente nella nuova tabella.
- Non è previsto un ripristino fisico allo schema di prima: rimangono gli oggetti nuovi e le foreign key, ma senza accesso client. Il rientro è funzionale e conservativo: OFF, ACL chiuse, storico e impostazioni intatti. Non annulla una chiamata già in esecuzione: sospendere prima gli operatori/automazioni del pannello; verificare il deny dopo il commit con nuove richieste alla API. Nessuna revoca di `service_role`, proprietari o ACL legacy. Se la minaccia coinvolge una chiave privilegiata, questo gate **non** è sufficiente; serve il piano incidente Supabase distinto.

## Generazione e verbale, senza dump

Il generatore stampa SQL locale e non si collega a Supabase:

```sh
umask 077
node scripts/org_panel_first_install_checkpoint.mjs inventory > panel-inventory.sql
node scripts/org_panel_first_install_checkpoint.mjs close > panel-close.sql
node scripts/org_panel_first_install_checkpoint.mjs open > panel-open.sql
sha256sum panel-{inventory,close,open}.sql supabase/migrations/2026120*.sql
```

Per l'eventuale change autorizzato, l'operatore esegue **prima** soltanto `panel-inventory.sql` con `psql --dbname="service=${PANEL_APPROVED_SERVICE:?}" -X --csv -v ON_ERROR_STOP=1 -f panel-inventory.sql` sul servizio esplicitamente selezionato dal suo ambiente protetto. Salva il report come metadata pre-change; devono risultare tutte assenti. Non fare screenshot di chiavi, non esportare account. Conservare SHA del codice e dei semi, ledger, risultati inventario prima, dopo DDL e dopo rientro, plan Data API e riferimento dell’artifact. Non raccogliere generalità nel verbale.

## Chiusura e riapertura stretta

1. Mantenere Pages **OFF**. Solo in finestra autorizzata, applicare le otto migrazioni nello stesso ordine del runbook senza seed o admin. Ogni migrazione contiene propri confini transazionali: non dichiarare l'intera installazione atomica. Chiudere con `panel-close.sql` prima di inserire registri o amministratori. Prima della chiusura le RPC introdotte possono esistere tecnicamente, ma non hanno record, target attivi o un admin. Interrompere se DDL/ledger non corrispondono.
2. `panel-close.sql` revoca solo ACL client di oggetti nominali: `PUBLIC`, `anon`, `authenticated`, senza `CASCADE`. I controlli delle autorizzazioni effettive incluse colonne impediscono di considerare chiusa un'istanza con ACL ereditate o inattese; se falliscono il comando è annullato e serve intervento mirato, non estendere il perimetro. Il helper privato gallery mantiene il suo grant interno originale, ma entrambi i ruoli non hanno `USAGE` sullo schema. L'operazione è idempotente e tollera un impianto parziale solo per chiuderlo, a condizione di avere il checkpoint di oggetti inizialmente assenti. Le chiamate attraverso l'API del sito vengono negate finché non si riapre.
3. I seed dei due registri possono essere preparati e poi applicati dall'operatore di schema mentre gli ACL client sono chiusi. Non andare in ON né inserire un admin reale per test. Eventuale assegnazione reale è un’autorizzazione separata. Dopo validazione del backend e del destinatario, `panel-open.sql` pretende tutti gli oggetti censiti e lo stato chiuso; ripristina solo i grant del contratto client di #346, non default ACL generici, e verifica i grant effettivi. Riapertura non atomica con Pages: pubblicare soltanto in una finestra approvata. Non usare `open` per completare alla cieca un'installazione parziale. Le due RPC pubbliche a riapertura sono testo pubblicato e presentazione foto; è nuovamente leggibile anche il registro canonico attivo.
4. Per rientrare da ON: fermare operazioni, chiudere ACL, passare OFF e tornare all’artifact noto. Verificare anonimo e utente già autenticato negati, legacy operativo, record e storico conservati, assenza della shell/admin requests in OFF. Prima del ritorno a OFF una pagina già aperta può avere ancora elementi in memoria; un file foto statico precedentemente servito non viene ritirato da questo comando.

## Prova locale ripetibile e limiti

```sh
npm install --prefix /tmp/panel-proof --no-save --ignore-scripts @electric-sql/pglite@0.5.0
node scripts/prepare_org_registry_v1.mjs > /tmp/panel-org-seed.sql
node scripts/prepare_gym_gallery_registry_v1.mjs > /tmp/panel-gallery-seed.sql
PANEL_PGLITE_MODULE=/tmp/panel-proof/node_modules/@electric-sql/pglite/dist/index.js \
  PANEL_ORG_SQL=/tmp/panel-org-seed.sql PANEL_GALLERY_SQL=/tmp/panel-gallery-seed.sql \
  node tests/fixtures/org-panel-first-install-checkpoint.mjs
```

Database WASM effimero con dati legacy sintetici (account, profili, preferiti, stato arrampicata e bucket), funzione/ACL legacy e ruolo di servizio di prova. Il test copre assenza iniziale, chiusura parziale/non riapertura incompleta, seed dei registri con client chiusi, deny di anon e authenticated, riapertura con inventario ACL uguale, conservazione di uno storico pubblicato sintetico e sentinelle dati/ACL legacy invariate. Verifica anche il delta dei trigger interni FK. Non prova catalogo del progetto reale, cache PostgREST reale, backup, chiavi o identità. Il test del prodotto su GoTrue/PostgREST effettivi è distinto (run #344).

**Quando questo non basta:** un omonimo esistente, una migrazione che tocca righe legacy, un'installazione già popolata il cui storico va difeso da una perdita dati, o l’obbligo di tornare fisicamente allo schema antecedente richiedono un recovery diverso. Prima del change, se necessario e autorizzato, un operatore prepari un backup logico ristretto con `pg_dump --format=custom` e opzioni `--table=<ambito approvato>` oppure `--schema=<ambito approvato>`, elenco e dipendenze verificate con `pg_restore --list`, e una prova di `pg_restore --exit-on-error --dbname=<destinazione isolata>` sul target separato; **mai** `--clean` o restore sopra produzione da questo runbook. Un ripristino integrale richiede un dump integrale approvato o un backup verificato dal provider, strategia ruoli/ownership, schema Supabase gestito e valutazione separata dei contenuti Storage. Non si autorizza qui alcun dump di Auth o di dati riservati. Se l'assenza degli oggetti è attestata e si accetta il rientro funzionale, non serve esportare dati preesistenti per contenere questo delta additivo; se una delle condizioni non vale, fermarsi prima dell'installazione.
