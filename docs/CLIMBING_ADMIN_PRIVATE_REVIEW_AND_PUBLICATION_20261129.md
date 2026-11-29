# Falesie e vie — coda privata di revisione e pubblicazione selettiva

**Implementazione iniziale:** 29/11/2026, database Supabase progetto cimabecco (già usato per gli account) e PR #188. **Non confondere la predisposizione di una coda privata con l'avvenuta importazione o pubblicazione.**

## Decisione del titolare

Obiettivo: **catalogo curato con copertura significativa, orientativamente 60–80% delle risorse delle fonti nazionali**, non 100% a costo di fusioni/posizioni false. Per identità, sito padre o coordinate dubbi, non pubblicare. Conservare in bozza accessibile **solo all'amministratore**, non eliminare in modo distruttivo. Le vie con grado nullo possono essere pubblicate se identificate e collocate correttamente.

### Flusso di stato

`source snapshot` → normalizzazione → matching cross-provider → quality gate → `approved` oppure `pending` / `needs_more_data` / `rejected`. Le entità `approved` entrano in una manifest **allow-list pubblica** solo dopo build, CI, antiregressione di link/mappe, dataset/crediti e release manager. Il passaggio `published` viene registrato solo dopo deploy verificato. Rifiuto significa esclusione dal sito, non cancellazione del dato sorgente.

**Qualità minima sito:** nome affidabile; coordinate/posizione della falesia o di un settore attribuite a una fonte e non a un parcheggio; corretta identità (non distretto scambiato per sito, non due falesie confluite); fonte/URL; nessun grave conflitto. **Via:** source key univoco, sito e settore accertati, nome o ID discriminante, grado e lunghezza soltanto quando esplicitamente riportati. HDBSCAN non autorizza un merge canonico.

## Stato infrastrutturale realmente verificato

- Repo **pubblico** GitHub Pages. Mai inserire una bozza o un campo di moderazione in `public/`, `dist/`, bundle JS, sourcemap o JSON statico: un URL non linkato e `noindex` non garantiscono privacy.
- Il progetto Supabase effettivo è `cimabecco`; prima di modificare conteneva solo tabelle account/profili/preferiti. Confermato **un solo account col ruolo applicativo admin** in `auth.users.raw_app_meta_data`.
- La migrazione `climbing_private_admin_review_queue_v1` è stata **applicata con successo** al database reale via connettore Supabase. Create tabelle `public.climbing_review_queue`, `public.climbing_review_events`.
- `climbing_review_queue` ha source_key univoca, provider, sourceUrl, kind, nome, parent, coordinate, metodo, fatti/evidenze JSON, motivi, confidenza, status, note, revisionatore, timestamp, digest snapshot e indici status/provider. `climbing_review_events` registra source_key/status precedente/nuovo, actor e nota.
- Le **due tabelle hanno RLS attivata**. Privilegi anon PUBLIC/anon revocati, SELECT e INSERT autenticati soltanto attraverso policy basate su `auth.jwt().app_metadata.cimabecco_role=admin` e `cimabecco_owner=true` (non user_metadata mutabile). UPDATE consentito solo sulle colonne decisionali, revoca DELETE dal browser, eventi audit admin-only. SQL test transazionale ha verificato che una sessione non-admin non vede la fixture mentre una sessione admin la vede, e ha fatto ROLLBACK. Nessuna fixture persistente.
- La nuova UI `src/components/AdminClimbingReviewPage.tsx`, collegata ad `#admin/falesie` e visibile dall'account se admin, usa le policy Supabase: gruppi pending/needs_more_data/approved/rejected/published; fonte/coordinate/parent/confidence, nota, approva/rimanda/escludi. Controllo client per UX **non** sostituisce RLS server.
- **Coda iniziale vuota**: gli importer non alimentano ancora le tabelle; attivare solo dopo che ingestion, chiave server-only e test idempotenza sono implementati. Nessuna bozza deve essere trasferita nel repo pubblico per alimentare la UI.
- Security advisor Supabase: nessun problema RLS rilevato sulle due tabelle; un warning globale preesistente su password trapelate disabilitato ([guida password Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)), da correggere prima dell'apertura delle registrazioni pubbliche, attualmente non abilitata.

## Schedulazione e responsabilità

ChatGPT Tasks supporta massimo **una esecuzione all'ora per singola attività**. Attivata `Import falesie e vie selettivo` **ogni ora al minuto :05**, e conservato `Release e merge Cima Becco` **ogni ora al minuto :40**; import e release sono distinti. Per il limite di cinque attività attive è stato disattivato il controllo ridondante `Prima scheda CAI da testare`, restando attivo il task principale nazionale CAI. Nessun'altra automazione ferrate/CAI è sospesa.

**Frequenza tecnica eventuale**: GitHub Actions può fare check di un manifest e delta fino a 4 volte/ora (es. `*/15`) **solo dopo** che sono pronti il parser ricorsivo, i segreti server-side per scrivere la coda, il filtro pubblico allow-list e i quality gate CI. Non programmare un publisher che carica indiscriminatamente tutti i G0 del sito o espone il database. A ogni job usare concurrency, SHA snapshot, lease/checkpoint e rollback; il release manager mantiene l'unico merge/deploy.

## Prossimo pacchetto per raggiungere il catalogo curato

1. Import crag.guide **ricorsivo nazionale** (2.460 root, tutti i child e route leaf) via workflow sharded, con URL e parent source e senza duplicazioni dei contatori delle vie.
2. Matching site→sector→route e label `approved` solo con evidenze forti; tutti i candidati ambigui a coda privata (chiave servizio esclusivamente in secret GitHub Actions o scrittura autorizzata server-side, mai `VITE_`).
3. Manifest pubblico **whitelist** che contiene soltanto schede approvate e rispettivi campi pubblicabili, con audit di assenza di source_facts/review_reasons/draft dal build. Non rompere le URL esistenti di schede già affidabili: alias/redirect e fallback motivato per i link non approvati.
4. E2E: anon non legge queue, autenticato non-admin non legge/edita, admin vede/decide, 100% record source resta, G0 noindex se non risolto, G1 sito autentico e G2 editorialmente ricco. Verifica pubblicazione sul sito e aggiornamento dei contatori.
5. Report per fase: **root censiti / site approved / sector approved / routes approved / draft / rejected / conflitti / delta pubblicato**, senza confondere conteggi fonte con copertura reale nazionale.

**Stato complessivo:** backend della coda privata esistente e protetto; admin UI in PR; catalogo esterno approvato dal titolare; parser completo e manifest pubblico selettivo **ancora da realizzare**. Non dichiarare il 60–80% raggiunto.
