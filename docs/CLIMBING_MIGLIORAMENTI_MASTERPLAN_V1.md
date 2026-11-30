# Cima Becco — Masterplan operativo Miglioramenti 1–8

**Revisione:** 1.0, 30 novembre 2026. **Stato:** pronto alla revisione del committente, NON autorizzato per implementazione.
**Fondamento:** [Audit di codice OSS 9/9](CLIMBING_OSS_CODE_AUDIT_FULL_20261130.md), [roadmap delle 9 utility](CLIMBING_OPEN_SOURCE_UTILITIES_ROADMAP_V1.md), [audit theCrag](research/thecrag/THECRAG_CODE_ALGORITHMS_WORKFLOWS_AUDIT_V1.md).
**Bibbia:** [MODELLO_METADATI_E_LAYOUT.md](MODELLO_METADATI_E_LAYOUT.md), [COMMUNITY_PROFILI_E_SOCIAL.md](COMMUNITY_PROFILI_E_SOCIAL.md), [ARCHITECTURE.md](ARCHITECTURE.md), [AGENTS.md](../AGENTS.md).
**Vincoli assoluti:** nessuna alterazione automatica della fonte G1, nessun importer theCrag, nessuna fotografia GPL/AGPL copiata, un motore MapLibre/DetailLayout, ID e link stabili, niente deploy mentre si pianifica.

## 0. Backlog, ordine e dipendenze

| Operazione | Priorità | Obiettivo | Dipende da | Rischio | Rilascio |
|---|---|---|---|---|---|
| **Miglioramento 1 (M1)** | P0 | **Gradi contestuali end-to-end**: adapter unico, sort, filtri, fasce e scelta scala, senza alterare raw | Nessuno; riusa codice CB esistente | basso–medio | 1–2 PR isolate |
| M2 | P0 | Ricerca mappa/lista integrata; picker map-first; prevenzione duplicati prima di creare entità | M1 parziale per filtri grado | medio | 1–2 PR |
| M3 | P1 | Editor fotografie-topo SVG v2, multi-via, snap soste, undo/redo, touch/zoom, schema e revisioni | M2 per pagina editing, oppure indipendente nel core | alto UX | 2 PR |
| M4 | P1 | Tag/fatti ereditabili con fonte + GIS rigoroso per aree/settori/accessi | M2 per map editor | medio | 1–2 PR |
| M5 | P1 alto rischio | Merge identity-first in admin con preview read-only, dry-run, snapshot, redirect e revert verificabile | M4, audit schema, storico community | **molto alto** | schema + service + UI in PR distinte |
| M6 | P1/P2 | Libretto eventi salite, stelle/qualità, suggerimenti collaborativi e storico | M1 per grade e M5 solo per merge | alto privacy | schema+RLS, UI, analytics |
| M7 | P2/P3 | PDF personalizzati, statistiche performance/WHR solo se dati sufficienti, import volontario | M3+M6 | medio–alto | opt-in |
| M8 | P2 | Report importer, run logs, metriche ed eventuale health status | Audit current Actions | basso | solo se gap provato |

**Indicazione economica/operativa:** non reinventare route planner, MapLibre, CSS né editor; non introdurre Rails, Vue, Unity, Elastic/Typesense, AWS, workers residenti o un secondo sistema di auth per realizzare le funzioni. Dimensionamenti in T-shirt sizes sono stime relative, non tempi/promesse.

## 1. MIGLIORAMENTO 1 — gradi contestuali, scala selezionabile e ordinamento verificato

### Obiettivo utente

Una via censita come 6b+ francese rimane 6b+ **nella fonte e nel record G1**. L'utente può leggerla nella scala preferita (se esiste conversione supportata), confrontare vie **della stessa disciplina**, filtrare per range e vedere fasce coerenti. I dati sconosciuti o ambigui rimangono tali. Falesie, settori e liste usano **la stessa API TypeScript di interpretazione**; niente codice di conversione duplicato in componenti.

### Fonti upstream da consultare durante l'implementazione

- MIT [sandbag/src/GradeParser.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeParser.ts) — getScale, convertGrade, conversionGroup.
- MIT [sandbag/src/GradeScale.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeScale.ts) — punteggi scalari/intervalli, gruppi delle scale.
- MIT [sandbag/src/GradeBands.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeBands.ts) — bande sport/boulder distinte.
- MIT [sandbag/src/__tests__/GradeParser.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/__tests__/GradeParser.ts) — fixture YDS/FR/Ewbank/V.
- AGPL [openbeta-graphql/src/GradeUtils.ts](https://github.com/OpenBeta/openbeta-graphql/blob/develop/src/GradeUtils.ts) — contesto paese+disciplina come pattern, NON codice da copiare.
- GPL [climbing-web/src/features/Problems/gradeFilters.ts](https://github.com/jossi87/climbing-web/blob/main/src/features/Problems/gradeFilters.ts) — separazione dei range per ogni scala, NON codice da copiare.
- MIT [climbing-grade.js/spec/climbing-grade.spec.js](https://github.com/Grantismo/climbing-grade.js/blob/master/spec/climbing-grade.spec.js) — controprova, non dipendenza.
- AGPL [oblyk-api/app/models/grade.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/grade.rb) — normalizzazione/grade color; non importare la sua matrice 1..54 in CB.

### Moduli Cima Becco: cambi previsti file-per-file

| File CB | Stato iniziale verificato | Modifica prevista M1 |
|---|---|---|
| **src/lib/climbingGradeAdapter.ts** (NUOVO) | non esiste | API pura read-only: parseGrade(input), gradeBand, comparableScore, convertForDisplay; risposte discriminated union valid/ambiguous/unsupported/missing; nessuna conversione cross sport/boulder |
| **src/lib/climbingGradeAdapter.test.ts** (NUOVO) | non esiste | goldens fixture per scale, case, range, ordinamento, unknown, null |
| **src/lib/climbingDossierMetrics.ts** | gradeDistribution ordinalmente per localeCompare, gradeProfile solo FR per primo numero | estendere gruppi con scale+discipline, coverage, sort numerico da adapter, indici opzionali per scale; non interpretare unknown come 0 |
| **src/lib/climbingDossierMetrics.test.ts** | regressioni G1 e dedup | aggiungere test di mixed grades, per-unità e fonte immutata |
| **src/lib/climbingTechnicalMetadata.ts** | legge e rappresenta tag origine e gradi/scale | input normalizzato SOLO per display/query, senza scrivere gradeReported in dati/importer |
| **src/lib/climbingTechnicalMetadata.test.ts** | fixture technical facts e source null | mantenere invarianti di bolts, pitches, height; nuovi test scale |
| **src/lib/climbingBrowseRoutes.ts** | dati OSM+OpenBeta identificati ma searchText/grade raw | aggiungere proprietà di display/sort derivata, nessun fuzzy join di identità |
| **src/lib/climbingBrowseRoutes.test.ts** | coverage e denominatore | verificare stesso numero di routeId prima/dopo e no duplicati |
| **src/components/ClimbingCuratedDossier.tsx** | badge difficulty basato su primo carattere della stringa, filtro grado locale | usare gradeBand e gradeDisplay derivati per stile/disciplina, selector coerente e fallback source |
| **src/components/ClimbingCuratedPage.tsx** | ricerca+facet e ordinamento nome/numero vie | solo eventuale filtro grade multi-scala, riusare i componenti condivisi, non rifare layout |
| **src/components/ClimbingContributionPanel.tsx** | menu gradi francese hardcoded; picker geo già disponibile | dropdown scala coerente con disciplina; suggerimenti grade solo quando il sistema è esplicito, conservare free-text per valori non supportati |
| **src/lib/climbingCurated.ts** | parser G1 rigido/allowlist | **non cambiare schema v1 in M1**, derivare in-memory; documentare e testare nessuna alterazione serializzata |
| **src/lib/useClimbingTicks.ts** | tick booleani privati | **nessuna modifica in M1** |
| **docs/MODELLO_METADATI_E_LAYOUT.md** | grade originale/system/source già obbligatori | addendum puntuale: conversione solo display, gradeRange e disciplina, non nuove entità |
| **docs/COMMUNITY_PROFILI_E_SOCIAL.md** | logbook già descrive grado percepito separato | nessuna migrazione; allineare solo eventuali preferenze di display se necessarie |

**Dependency strategy:** verificare effettivo nome/esportazioni/versione dell'artefatto Sandbag via npm/Git e lockfile. Pinning nel package-lock obbligatorio per integrarlo; nessuna modifica a workflow prima della decisione di implementare. L'adapter deve anche poter degradare a source-grade se la libreria non supporta una scala; nessun parsing generativo.

### Interfaccia TypeScript desiderata (contratto, NON codice approvato)

- GradeInput: raw:string|null, scaleRaw:string|null, discipline:sport|trad|boulder|other|null, sourceProvider:string, sourceId:string.
- GradeParseResult: {status:'valid',canonicalScale,sourceGrade,displayGrade,score:number|[number,number],band,...} oppure {status:'ambiguous'|'unsupported'|'missing',sourceGrade,reason}; NON return 0 su errore.
- Preference: discipline-scoped display scale opzionale con stato default originale; persistenza solo se già supportata dall'account, altrimenti inizialmente session-only senza DB.
- GradeFilterState: range per canonicalScale, con gradi unknown inclusi/esclusi **esplicitamente** e conteggi di copertura; niente slider sport+boulder insieme.
- Difficoltà sport vs difficoltà ironica "merenderos/non spiana" restano sistemi distinti.

### Suddivisione consigliata delle PR

**M1-A (core, tests, documentazione):** adapter nuovo, fixture, aggiornamento metrics/technical metadata e loro test. Nessun CSS, nessun database, nessun import, nessuna azione network in nuovo modulo. Flags nelle API, regressioni a zero.
**M1-B (UI):** dossier + indice + form editing, menu scala e range, stessi componenti responsive, comportamento stabile quando un record manca di scala.
**M1-C opzionale (preferenze account):** solo dopo verifica che esista un pattern account persistente; altrimenti rimandare alla release seguente senza bloccare M1.

### Test di accettazione obbligatori M1

1. **Dati:** checksum/numero record di public/data/atlas/climbing-curated-public-v1.json invariato; stessa distribuzione ID G1; nessuna modifica agli script importatori o file di origine. Ogni gradeOriginal/systemRaw uguale prima/dopo.
2. **Golden:** YDS 5.11a → FR 6b+/6c (risultato indicativo/range), Ewbank 21 (fixture upstream); YDS→V **rifiutato**. 6a sport non equivale a 6A Font, UK 5c distinto da FR 5c, AU 12 distinto da US 5.12. Verificare output reale sulla versione pin della libreria, senza imporre conversione se non coincide.
3. **Sorting:** il confronto within French 5c < 6a < 6a+ < 6b < 7a; un record UIAA/YDS in lista French non assume scala French. Range supportato o dichiarato non supportato.
4. **Robustezza:** null, stringa vuota, 0, 'n/a', misprint, grade-suffix, "?", scale sconosciuta e discipline mancante non generano badge facile/difficile o conteggi errati. Nessun eccezione runtime per input proveniente da DB/fonte.
5. **UI:** 375/390/768/1440, lista e scheda coerenti, badge accessibile senza comunicare sicurezza, preferenza quando cambia disciplina, back/forward, filtro rimuovibile.
6. **Regressioni:** npm run typecheck, npm run lint, npm run test, npm run build, più screenshot/browser quando disponibile; workflow CI e release manager esistenti non vengono bloccati per PR non completate.
7. **SEO/permalink:** URL invariati, schema di dati SEO preservato, nessun link in 404. Fonte/credito continuano a seguire /fonti-e-crediti/.
8. **Release:** feature flag o rollout controllato per pref/filtri nuovi; revert della sola PR possibile senza cambiare schema né dati.

### Definition of Done / Gate di autorizzazione

M1 è **completato** solo quando adapter, ordinamento, badge, filtri e form mostrano la stessa semantica, i test sono verdi e l'utente ha verificato almeno alcuni dossier reali su desktop e mobile. Non attivare M2 automaticamente; ogni fase segue approvazione esplicita. Il nome **"Miglioramento 1"** si riferisce a questo pacchetto, non a una generica riscrittura del portale.

## 2. MIGLIORAMENTO 2 — map/list e nuovi contenuti senza doppioni

**Obiettivo:** navigazione unica e creazione map-first che permette di scegliere punto o geometria ma non obbliga GPS. L'utente vede possibili entità omonime nel raggio prima di salvare una proposta.

**Upstream:** [Oblyk CragForm](https://github.com/oblyk/oblyk-app/blob/master/components/crags/forms/CragForm.vue), [CragRouteForm](https://github.com/oblyk/oblyk-app/blob/master/components/cragRoutes/forms/CragRouteForm.vue), [MapInput](https://github.com/oblyk/oblyk-app/blob/master/components/forms/MapInput.vue); [OpenBeta CoordinatePickerMap](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/CoordinatePickerMap.tsx), [GlobalMap](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/GlobalMap.tsx), [SortClimbsForm](https://github.com/OpenBeta/open-tacos/tree/develop/src/app).
**Target CB:** src/components/ClimbingCuratedPage.tsx; ClimbingCuratedDossier.tsx; ClimbingContributionPanel.tsx; AlpineAtlasMap.tsx; src/lib/climbingDossierMetrics.ts; src/lib/climbingContributions.ts; src/lib/climbingRouteGeo.ts; src/lib/climbingPermalinks.mjs; relativi test.
**Spec:** hover lista↔punto della mappa bidirezionale, focus, cluster, selected state, strade sovrapposte su layer satellitare se servizio scelto lo permette/licenze; marker del settore solo per proprie coordinate. Ricerca duplicati ID/nome+zona+crosswalk con stati **match certo / candidato / non riconciliato**, nessuna fusione automatica. Coordinate opzionali o scelta mappa primaria; geocoding e reverse geocoding solo assistivi.
**Gate:** 404 zero, nessun source-only G0 esposto come G1, filtro condiviso, mobile senza doppio scroll, nessun punto GPS inventato, test keyboard, nessuna nuova mappa autonoma.

## 3. MIGLIORAMENTO 3 — editor topo fotografico unico v2

**Obiettivo:** stessa fotografia di parete può ospitare più vie e varianti selezionabili; path per via aggiornabili con curve, marker, snap soste, ordine **per foto** distinto dal catalogo, undo/redo e zoom touch. Editor v1 non va perso.

**Upstream:** [climbing-web SVG state](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/state.tsx), [SvgEdit](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/SvgEdit.tsx), [MediaSvgEdit](https://github.com/jossi87/climbing-web/blob/main/src/features/MediaSvgEdit/MediaSvgEdit.tsx), [RouteMaker Canvas](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/Canvas.vue), [open-tacos paperFunctions](https://github.com/OpenBeta/open-tacos/tree/develop/src/app), [theCrag/TopoTips](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoTips).
**Target CB:** src/lib/climbingTopoPath.ts, climbingPhotoTopos.ts, climbingUserActivity.ts; src/components/ClimbingTopoDraftEditor.tsx, ClimbingPhotoTopos.tsx, ClimbingCuratedDossier.tsx; src/components/climbingPhotoTopos.css; tests climbingTopoPath.test.ts, climbingPhotoTopos.test.ts.
**Spec:** estrarre core canvas/SVG versionato comune ai due editor; associazioni photoId↔routeId↔segmentId e anchorIds; path 0..1 in coordinate **foto**, non coordinate geografiche, con crop/version. Editor originale TypeScript; crediti Commons per asset. Draft privato, review→publish solo su allowlist G1.
**Gate:** v1 decode/encode invariati, stesso overlay su breakpoint/crop, test su due immagini diverse, contrasto, touch/pinch, keyboard, marker accessibili, no media protetto importato.

## 4. MIGLIORAMENTO 4 — classificazione, accessi e geometrie con provenienza

**Upstream:** [Oblyk API approach.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/approach.rb), [crag_routes_controller.rb](https://github.com/oblyk/oblyk-api/blob/master/app/controllers/api/v1/crag_routes_controller.rb), [theCrag Geolocation](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Geolocation), [OpenBeta area aggregation](https://github.com/OpenBeta/openbeta-graphql/blob/develop/src/db/utils/jobs/TreeUpdaters/updateAllAreas.ts).
**Target CB:** src/lib/climbingTechnicalMetadata.ts, climbingRouteGeo.ts, climbingSectorEnvelopes.ts, climbingCurated.ts; src/components/ClimbingCuratedDossier.tsx, AlpineAtlasMap.tsx; modello Bibbia e test GIS.
**Spec:** campo con valore esplicito o ereditato o unknown, fonte e inheritedFrom; non ereditare posizione attacco, grado, numero spit, ancoraggi; approccio come GeoJSON LineString solo se documentato; inviluppi UI indicativi vs boundaries verificate; contatori per figli G1 sempre distinti dai conteggi globali del source inventory.
**Gate:** nessuna area simulata ufficiale, nessuna geometria tracciata solo da fonte parent, nessun percorso = accesso garantito.

## 5. MIGLIORAMENTO 5 — cronologia, moderazione e merge governato

**Upstream:** [theCrag/Merging](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Merging), [OpenBeta ChangeLogSchema](https://github.com/OpenBeta/openbeta-graphql/blob/develop/src/db/ChangeLogSchema.ts), [climbing-ws ProblemImportService](https://github.com/jossi87/climbing-ws/blob/main/src/main/java/com/buldreinfo/service/ProblemImportService.java) con pattern preview→plan→apply.
**Target CB:** src/lib/climbingContributions.ts, climbingRevisionDiff.ts, climbingCurated.ts, climbingPermalinks.mjs; src/components/ClimbingModerationPanel.tsx, ClimbingContributionHistory.tsx, ClimbingRevisionDiff.tsx; NUOVO service merge/rollback e migration Supabase solo dopo Bibbia.
**Spec:** proposta typed merge, dry-run read-only, conflitti di identità, revision snapshot e expected_version, approve admin, trigger di ricalcolo idempotenti non bloccanti, redirects per URL precedenti, tick con snapshot grade/name at ascent.
**Gate:** impossibile fare merge senza permessi; nessun alias e media perso, collisioni slug rifiutate, rollback dimostrato quando possibile; merge irreversibile senza origine marcato revisione manuale. Test concorrenza, SQL RLS e copy backup prima di attivazione.

## 6. MIGLIORAMENTO 6 — Libretto e qualità vie distinta dai gradi

**Upstream:** [Oblyk AscentCragRoute](https://github.com/oblyk/oblyk-api/blob/master/app/models/ascent_crag_route.rb) + [AscentCragRouteForm](https://github.com/oblyk/oblyk-app/blob/master/components/ascentCragRoutes/forms/AscentCragRouteForm.vue); [OpenBeta tick logic](https://github.com/OpenBeta/openbeta-graphql/blob/develop/documentation/tick_logic.md); [theCrag/Stars](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Stars).
**Target CB:** src/lib/useClimbingTicks.ts, climbingUserActivity.ts, climbingContributions.ts; NUOVO src/lib/climbingQuality.ts e test; src/components/ClimbingTickButton.tsx, ClimbingCuratedDossier.tsx, account/Libretto; Supabase migration/RLS.
**Spec:** schema climb_tick già nella Bibbia Community: dato privato per default, sent/attempt separati, stile/data/grade perceived/multitiro e snapshot evento, retrocompatibilità con climbing_route_ticks boolean. Qualità stelle 0..100 da voti distinti e n minimo 3, uno per account, display of n e fonte, nessun consenso sul grado G1 dai voti senza revisione.
**Gate:** diritti privacy, nessun dato sensibile pubblico senza consenso, test RLS, report spam/troll, score assente != 0.

## 7. MIGLIORAMENTO 7 — esportazione, PDF e rating statistico opzionali

**Upstream:** [climbing-ws TopoGenerator](https://github.com/jossi87/climbing-ws/blob/main/src/main/java/com/buldreinfo/pdf/TopoGenerator.java), [theCrag/PDFCragGuide](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/PDFCragGuide), [climbing_ratings/whole_history_rating.py](https://github.com/p00ya/climbing_ratings/blob/main/climbing_ratings/whole_history_rating.py), [climbr/R/data_prep.R](https://github.com/p00ya/climbing_ratings/blob/main/climbr/R/data_prep.R).
**Target CB:** route dossier export UI, renderer locale/PDF nuovo a licenza compatibile, Libretto community; no servizio WHR senza dati.
**Spec:** PDF on demand da soli contenuti/immagini licenziati con crediti; import/export manuale e opt-in personale; progressione non prescrittiva su ascensioni distinte; WHR Apache-2 solo dopo N adeguato di clean/failed e validazione temporal holdout.
**Gate:** offline test, attribution in PDF, nessun record personale esposto, impossibilità di ricalcolare gradi canonici da performance utenti.

## 8. MIGLIORAMENTO 8 — run log e osservabilità importer (facoltativo)

**Upstream:** [thecrag-py-runlog/recorder.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/recorder.py), [analytics.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/analytics.py), [tests/test_analytics.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/tests/test_analytics.py).
**Target CB:** scripts/enrich_climbing_facts_g1_v1.py, scripts/audit_climbing_details_all_inventory_v1.py e loro workflow, report build/Actions; **nessun cambio scheduler**.
**Spec:** prima misurare report/artefatti già prodotti; se gap, schema JSON {runId,source,startedAt,finishedAt,processed,accepted,rejected,error,version,conclusion}, scrittura atomica, nessun segreto. MIT SHA-pinnato se utile. Heartbeat su processi effimeri Github Actions **non** rappresentativo.
**Gate:** report fail-open non può alterare dati, crash/o timeout non deve produrre falsa dichiarazione success; nessuna nuova coda concorrente con release manager.

## 9. Ciclo di delivery e qualità di ogni operazione

- **Prima:** confrontare main HEAD e coda release, leggere AGENTS/Bibbie e stato PR pertinenti, definire baseline fixture e test.
- **Branch dedicato:** nessun codice in PR #240 che contiene ricerca. Separazione tra core utility, UI e migrazioni; una PR piccola è più facile da testare e revertire.
- **CI:** npm ci, typecheck, lint, test, build; unit snapshot/fixture, integrità JSON G1, screenshot 375/390/768/1440 e keyboard accessibility, nessun dato log sensibile.
- **Feature flag:** rollout graduale, manterrà sempre modalità vecchia/grade originale; schema DB additive con rollback provato.
- **Review:** licenze/contributi terzi, source provenance per elemento, nessuna falsa coordinata, index unified e reusable CSS.
- **Deploy:** solo dopo QA e via esplicito dell'utente, tramite release manager esistente, senza impegnare l'import nazionale. Il presente masterplan NON autorizza merge/deploy applicativi.

## 10. Decisione richiesta prima del primo intervento

**Quando l'utente scriverà “via al Miglioramento 1”**: avviare **soltanto M1** (adapter grade e relativi UI/tests) seguendo M1-A e M1-B; non partire automaticamente con M2/M3, import, backend, cron o altro. Comunicare l'esito con PR numerata e risultati dei gate, non dichiarare completato ciò che è soltanto proposto o passato localmente.
