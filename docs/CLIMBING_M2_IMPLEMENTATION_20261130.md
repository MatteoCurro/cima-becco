# Cima Becco — Miglioramento 2: mappa/elenco e prevenzione dei doppioni

**Data:** 30 novembre 2026  
**Ambito:** M2, dal masterplan `docs/CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md` (PR #240).  
**Dipendenza:** M1-A PR #241 e M1-B PR #242, già integrate; mantenuti dati originali e filtri per grado.

## Realizzato

- `ClimbingCuratedPage`: lista e marker della **stessa selezione filtrata** (G1 + community già revisionata). Hover e focus da elenco illuminano il pin tramite il focus layer condiviso di MapLibre; hover del marker evidenzia la card; clic mantiene l'apertura del permalink documentato.
- `AlpineAtlasMap`: callback `onNaturalHover` opzionale, per tutte le pagine Atlas senza creare mappe autonome; rispettati il clustering esistente e il basemap satellitare ibrido esistente.
- `ClimbingContributionPanel`: verifica contestuale durante la creazione di falesie, settori e vie. I campi/coordinate rimangono editabili, con **scelta del punto su mappa primaria**, e revisione dei risultati prima dell'invio.
- `climbingDuplicateCheck.ts`: screening puro e deterministico per kind, nome normalizzato, parentId, prossimità e crosswalk/ID **solo se documentato**. Un'omonimia o la sola distanza produce sempre **candidato**, mai match certo. Anche un candidato richiede esplicita presa visione prima del submit; un ID certo impedisce la proposta di nuova identità e rimanda alla scheda esistente.
- `climbingDuplicateCheck.test.ts`: verifica accenti, aree distanti, candidate mappe, sibling route, stable ID e assenza di falsi match.
- CSS minimi nelle classi condivise, senza modificare il layout globale.

## Confini e sicurezza dei dati

- Screening client-side: non sostituisce una verifica di concorrenza server-side, e non legge proposte private o pendenti di terzi. L'eventuale gate server verrà definito insieme al lavoro di merge/versioning M5, senza introdurre nuovi privilegi nel presente M2.
- I candidati sono link a **schede già esistenti**; niente fusione automatica, niente geocodifica che inventi punti, niente import di G0 nel pubblico.
- Nessun mutamento a `climbing-curated-public-v1.json`, importer, migrazioni Supabase, Actions o permalinks. Le proposte usano il sistema Supabase già esistente e restano in revisione.
- La mappa dei settori usa soltanto punti propri; un punto ereditato dal sito `site_reference_not_sector` non rappresenta una posizione del settore.
- Upstream Oblyk/OpenBeta usati per analisi UX e workflow, senza copiare sorgenti AGPL.

## Gate e collaudo

1. `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` in CI; eventuali E2E Chromium/WebKit.
2. Ricerca e filtri simultanei su mappa/lista; hover reciproco da mouse; focus tastiera sulle card; zoom cluster ed evidenziazione coerenti.
3. Nuova falesia con nome identico e punto vicino -> proposta bloccata finché il contributore non dichiara di aver controllato; stesso nome geograficamente distante non viene presentato come identità certa.
4. Via omonima nello stesso settore -> candidato; via omonima in altro settore non viene fusa.
5. Schede G1 e URL invariati, nessuna contaminazione G0; verifica visuale mobile/desktop in fase di release.

**Stato:** branch M2 con PR/CI da verificare. Nessuna dichiarazione di deploy fino all'esito dei gate.
