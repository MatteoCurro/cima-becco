# Prima UI della bacheca, solo fixture privata

`OrganizationPrivateBoard` non è importato dalla home, dai dossier o dal CMS. Il punto di ingresso qui è solo per prova locale. Per un eventuale montaggio privato occorrono il gate di build separato, l'abilitazione esplicita sul componente e le migrazioni reali di [#271](https://github.com/MatteoCurro/cima-becco/pull/271) e [#343](https://github.com/MatteoCurro/cima-becco/pull/343), non ancora applicate. Il pannello verifica soltanto l'incarico attivo del proprio account sul target selezionato e la presenza dello schema con letture a zero righe. Le scritture sono soggette alla RLS esistente; nessun ruolo aggiunto. Se le verifiche non rispondono, il form non si apre. Nessuna galleria, URL foto, upload, opzione di pubblicazione, feed o nuova RPC.

Il primo modulo crea una notizia o un corso privati; orari con fuso Europe/Rome (orari mancanti o ambigui al cambio d'ora richiedono correzione), prezzo in EUR e posti facoltativi (`0` esplicito, vuoto ignoto), sessioni da una a sei. In caso di errore, il corso e le sue sessioni non sono una singola transazione: il form rilegge la bozza tramite il suo identificativo di tentativo e le sessioni sullo stesso ID; propone un nuovo tentativo solo per quelle mancanti e non dichiara completato un corso senza tutte le sessioni confermate. Il tentativo vive in memoria della scheda e non si recupera automaticamente dopo averla chiusa. Non c'è un elenco delle bozze in questo primo modulo.

## Una prova locale

Dalla radice del ramo, con dipendenze npm e Chromium Playwright già disponibili:

```sh
QA="$(mktemp -d)"
(cd "$QA" && npm install --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.15)
curl -fSsL https://raw.githubusercontent.com/MatteoCurro/cima-becco/9f4ce6bdcd8b4bb9e7d080e08507dd33f8458955/supabase/migrations/20261203210601_cima_org_board_v1.sql -o "$QA/board.sql"
VITE_SUPABASE_URL=http://fixture.localhost:5412 VITE_SUPABASE_KEY=local-fixture-public \
  VITE_ORG_PRIVATE_BOARD_ENABLED=true npm run dev -- --host 127.0.0.1 --port 5491 --strictPort --open false
# In un'altra shell, riutilizzare QA e invocare:
node tests/fixtures/private-board-editor/browser-smoke.mjs "$QA/board.sql" "$QA/node_modules/@electric-sql/pglite/dist/index.js"
```

Chromium 390 px sul componente effettivo, Auth e trasporto REST simulati, SQL/RLS effettivi in PGlite isolato. Le scritture di prova sono solo sintetiche. Un altro account, lo schema non disponibile e il gate chiuso non mostrano controlli; il gestore salva news e corso. Il primo invio della sessione fallisce prima di scrivere; al tentativo successivo la sessione si salva ma la risposta alla scrittura va persa e la rilettura la conferma, senza duplicare né corso né sessione. Nessuna prova del dossier live, dell’accesso GoTrue/PostgREST nativo o della pubblicazione.
