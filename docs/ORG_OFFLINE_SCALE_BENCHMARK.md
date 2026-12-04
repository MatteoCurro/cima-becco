# Cima Becco: piccolo benchmark SQL offline
Base `7c29e068`. Proiezioni galleria/descrizione del pannello #346; paginazione bozze della bacheca candidata, **non** suo feed pubblico. Nessuna chiamata a Supabase, utenti reali, browser, API HTTP o GitHub Actions. Il probe usa PostgreSQL 17.5 WASM/PGlite in RAM; esegue le RPC vere come anon/authenticated con auth.users sintetica e claim impostato localmente. Non è un test di GoTrue, concorrenza, latenza rete, costo, quota, TTFB, cache browser o della taglia del piano Supabase.

```sh
QA_PGLITE_MODULE=/percorso/locale/pglite/dist/index.js node scripts/qa/board-offline-scale.mjs
```

Solo un'installazione locale già disponibile: lo script non scarica dipendenze né usa credenziali. Il catalogo in checkout contiene 264 palestre e 160 sezioni CAI G1/G2. Usa esclusivamente ID pubblici e nomi dei file foto già idonei nei dati (159 palestre con almeno un asset), non esegue richieste ai media. Seed: 20 revisioni sintetiche per galleria/id descrizione, 125 bozze per ciascuno dei due assegnatari di test. Scenari sequenziali: 2 identità; 10.000 senza nuovi incarichi; 10.000 con 9.998 incarichi ciascuno con una bozza su un'altra organizzazione. L'ultimo è uno stress deliberato per una distribuzione sbilanciata, non uno scenario di ruoli da distribuire normalmente. Identità, incarichi, descrizioni e bozze sono inventati, nessuna migrazione o seed permanente.

| Lettura | Righe | Byte JSON UTF-8 esclusi HTTP/compressione | Buffer hit: 2 → 10.000 soli account → 10.000 con dati fuori scope |
|---|---:|---:|---:|
| Galleria indice | 159 | 39.083 | 696 → 696 → 696 |
| Galleria dossier | 1 | 261 | 12 → 12 → 12 |
| Descrizione dossier | 1 | 747 | 15 → 15 → 15 |
| Bozze private, pagina 2 | 10 | 1.291 | 13 → 14 → 217 |

Un esempio misurato con cache calda e 0 letture di blocchi fisici. L'outer `EXPLAIN (ANALYZE, BUFFERS)` esegue la RPC stessa; gli operatori interni non compaiono dietro il confine `SECURITY DEFINER` e vengono quindi spiegati a parte sul corpo estratto dal file SQL, con i medesimi parametri. Le pagine/campi si verificano anche sul risultato reale delle RPC. L'incarico altrui e il cursore appartenente all'altro incarico sono negati. Le mediane locali sono diagnostica del singolo processo, non una previsione di throughput.

- Galleria indice: **una RPC**; 264 lookup interni indicizzati sull'ultima revisione della palestra, non 264 chiamate dal client. Il costo cresce con catalogo/asset/versioni, non con gli iscritti; non spostare file immagine nella risposta né introdurre richieste per ogni card. Dossier: un lookup sul target e uno sulla sua ultima revisione. Descrizione: tre lookup per PK/chiave composta (target, pubblicazione, revisione), nessuna tabella utenti; i 747 byte sono del testo sintetico, non un massimo.
- Bacheca candidata: con sole identità cambia l'altezza del passaggio indicizzato su auth.users (scope 7 → 8 buffer hit nell'EXPLAIN isolato). Con incarichi/bozze sbilanciati, il piano generico riproduce 217 buffer hit nella RPC contro 16 forzando il piano custom **solo nella sessione RAM**. Entrambi i piani tornano 10 bozze autorizzate. Il membership usa l'indice utente/target e PK auth (9 hit). Il piano generico usa invece l'indice tentativi `(assignment_id,attempt_id)` per risolvere il cursore (filtra 124 righe proprie anziché usare la PK) e per la lista (legge 115 bozze proprie prima di ordinare/limitare). Il piano custom cerca il cursore per PK e usa l'indice `org_board_posts_scoped_cursor_idx` per emettere 10 righe. Non è una scansione di tutti gli utenti e non serve aggiungere alla cieca un indice già esistente.
- Decisione: nessuna modifica al rilascio del pannello per il solo numero di account. Prima di attivare la bacheca per tanti assegnatari, confrontare con più distribuzioni dei post per incarico in ambiente isolato e guardare piani generici/custom; solo se il problema si replica e pesa, valutare un'ottimizzazione del cursore e del ramo di paginazione confinata alla bacheca. Definire capacità del servizio solo con test separati di concorrenza/HTTP e limiti del piano, mai da questo probe.
