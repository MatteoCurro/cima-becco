# Cima Becco — audit dei sorgenti OSS climbing: 9/9 utility e backend complementari

**Data:** 30/11/2026. **Metodo:** analisi statica di albero Git, file sorgente e test selezionati per pertinanza, NON test runtime né verifica file-per-file di tutte le dipendenze vendorizzate. Nessun codice copiato o installato.
**Piano esecutivo derivato:** [CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md](CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md).
**Bibbia:** [MODELLO_METADATI_E_LAYOUT.md](MODELLO_METADATI_E_LAYOUT.md) e [COMMUNITY_PROFILI_E_SOCIAL.md](COMMUNITY_PROFILI_E_SOCIAL.md). 
**Termini:** V = letto codice effettivo, D = documentazione/template e non implementazione server; considerare sempre licenze anche di asset e dipendenze.

## 1. Inventario e delibera di riuso

| Origine | Licenza | Cosa si è letto concretamente | Delibera |
|---|---|---|---|
| 1. [OpenBeta/sandbag](https://github.com/OpenBeta/sandbag) | MIT | parser TypeScript, mappe scale, band, test di conversione | **Candidato unico di riuso diretto M1**, dietro adapter |
| 2. [OpenBeta/open-tacos](https://github.com/OpenBeta/open-tacos) | AGPL-3.0 | MapLibre/marker, edit punto, sort, batch form, photo topo, history | **Reimplementare UX**, non trasferire sorgenti |
| 2b. [OpenBeta/openbeta-graphql](https://github.com/OpenBeta/openbeta-graphql) | AGPL-3.0 | grade context, tick, changelog, mutazioni, tree aggregates, export tile | Modello dati/contratti, non DB Mongo/GraphQL |
| 3. [Madalaski/ClimbingTutorial](https://github.com/Madalaski/ClimbingTutorial) | GPL-3.0 | Unity IK e stato climbing | **Scartare** nel portale informativo |
| 4. [jossi87/climbing-web](https://github.com/jossi87/climbing-web) | GPL-3.0 | editor SVG, crop, polyline, filtri per scala, import ticks | Reimplementazione editor e filtri originale |
| 4b. [jossi87/climbing-ws](https://github.com/jossi87/climbing-ws) | GPL-3.0 | preview→plan→apply import, geoutils, grade, PDF topo | **Pattern di sicurezza**, non copiare Java |
| 5. [lucien-chastan/oblyk](https://github.com/lucien-chastan/oblyk) | licenza non verificata nel root | controller Laravel legacy mappe, grafici, CRUD topo | Solo confronto storico |
| 5b. [oblyk/oblyk-app](https://github.com/oblyk/oblyk-app) | AGPL-3.0 | Vue map UI, wizard e dedup, logbook, map editor | **Miglior riferimento UX**, non integrare Vue |
| 5c. [oblyk/oblyk-api](https://github.com/oblyk/oblyk-api) | AGPL-3.0 | Rails modelli e controller, grade, geojson, statistiche | Modello relazione e verifica limiti, non duplicare backend |
| 5d. [oblyk/oblyk-embedded](https://github.com/oblyk/oblyk-embedded) | licenza non verificata | Three.js indoor GLTF e selector gym | Differito, non M1 |
| 6. [Grantismo/climbing-grade.js](https://github.com/Grantismo/climbing-grade.js) | MIT | CommonJS universalGrades e test conversione | **Oracle secondario** per test, non secondo motore |
| 7. [nandium/RouteMaker](https://github.com/nandium/RouteMaker) | MIT LICENSE; package root ISC | canvas Konva mobile, step, box, AI YOLO, voti | UX editor M3; niente AWS/ML outdoor |
| 8. [theCrag/website](https://github.com/theCrag/website) | codice e contenuti con diritti eterogenei, licenza globale mancante | docs/template su qualità, CPR, topo, merge, permessi, API | **Reimplementare regole**, non copiare corpus |
| 8b. [theCrag/thecrag-javascript](https://github.com/theCrag/thecrag-javascript) | LGPL-3.0+ | DAO jQuery Deferred/JSONP e parent/child | **Scartare** codice legacy |
| 8c. [theCrag/thecrag-py-runlog](https://github.com/theCrag/thecrag-py-runlog) | MIT | recorder JSON atomico, heartbeat, analytics async e test | Riuso possibile su Python, **solo se utile** |
| 8d. [theCrag/wp-thecrag-oembed](https://github.com/theCrag/wp-thecrag-oembed) | MIT dichiarata nel PHP; controllare terza parte iframe-resizer | plugin di 29 righe di provider oEmbed | Scartare, portale non WordPress |
| 8e. [theCrag/ReleaseNotes](https://github.com/theCrag/ReleaseNotes) | licenza root non verificata | Perl Github milestones HTML; verifica hostname TLS disattivata | **Scartare**, pattern insicuro/obsoleto |
| 9. [p00ya/climbing_ratings](https://github.com/p00ya/climbing_ratings) | Apache-2.0 | Python/Cython WHR, clean/attempt data prep, test, cross-validation | Ricerca P3 solo con dati volontari e sufficienti |

**Limite di copertura:** 9/9 progetti iniziali coperti in termini di moduli ad alta rilevanza; non equivale a revisione di ogni riga (per esempio ClimbingTutorial include migliaia di file cache Unity e Oblyk numerosi componenti generici). I repository complementari sono stati aggiunti per indagare funzioni che il frontend non implementa. L'analisi non autorizza automaticamente dipendenze o fork. 

## 2. Conversione e interpretazione dei gradi — dossier di codice

| File upstream | Cosa implementa | Azione Cima Becco |
|---|---|---|
| [sandbag/src/GradeParser.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeParser.ts) | convertGrade controlla conversionGroup; punteggi e sort, funzioni deprecate | Unico adapter M1 e gate cross-discipline |
| [sandbag/src/GradeScale.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeScale.ts) | score number/tuple, conversion groups e interfaccia GradeScale | Risultato tipizzato, non cancellare range |
| [sandbag/src/GradeBands.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/GradeBands.ts) | fasce difficoltà diverse Free vs Boulder | Badge separati e legende fedeli |
| [sandbag/src/scales/french.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/scales/french.ts) e [font.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/scales/font.ts) | parser con case/grade slash, stessa grafia potenzialmente ambigua | Non indovinare scala da stringa |
| [sandbag/src/__tests__/GradeParser.ts](https://github.com/OpenBeta/sandbag/blob/develop/src/__tests__/GradeParser.ts) | YDS 5.11a→6b+/6c Fr e Ewbank21; YDS→V rifiutato | Fixture di regressione per libreria pin |
| [openbeta-graphql/src/GradeUtils.ts](https://github.com/OpenBeta/openbeta-graphql/blob/develop/src/GradeUtils.ts) | contesto regione/paese+disciplina prima della conversione | Origine e disciplina esplicite; no solo default Italia |
| [climbing-web/src/features/Problems/gradeFilters.ts](https://github.com/jossi87/climbing-web/blob/main/src/features/Problems/gradeFilters.ts) | un intervallo **per grade-system**, non un'unica scala per regioni miste; n/a escluso dai valori | Filtri multipli separati, unknown non è 0 |
| [climbing-ws/src/main/java/com/buldreinfo/helpers/GradeConverter.java](https://github.com/jossi87/climbing-ws/blob/main/src/main/java/com/buldreinfo/helpers/GradeConverter.java) | validazione grade dentro sistema conosciuto, sentinel «No personal grade» | Valore assente ≠ grado più facile |
| [oblyk-api/app/models/grade.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/grade.rb) | normalizzazione e matrice numerica interna 1..54; valori ambigui possono cadere su fallback | Non copiare scala numerica su Font/UIAA |
| [climbing-grade.js/climbing-grade.js](https://github.com/Grantismo/climbing-grade.js/blob/master/climbing-grade.js) e [spec](https://github.com/Grantismo/climbing-grade.js/blob/master/spec/climbing-grade.spec.js) | stringhe convertite in matrici/range; test Jasmine | Confronto semantico, senza aggiungere dipendenza |

**Decisione M1:** getGradeDisplay e compareGrade lavorano su raw+scale+discipline, mai riscrivono un record della fonte. Gli score sconosciuti vengono rappresentati da null, non da zero o dall'ultimo grade noto. La scala "merenderos/non spiana" di sentieri non è scala dell'arrampicata.

## 3. Cartografia, UX e creazione falesie — file esaminati

**OpenBeta AGPL:**
- [open-tacos/src/components/maps/CoordinatePickerMap.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/CoordinatePickerMap.tsx): **MapLibre** conferma punto, geolocation, stile e debounce; stesso motore in CB.
- [GlobalMap.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/GlobalMap.tsx) + [OBCustomLayers.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/OBCustomLayers.tsx) + [HoverCard.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/maps/TileHandlers/HoverCard.tsx): marker/hover/popover, layer crag e area, basemap satellite.
- [editArea/.../AreaLatLngForm.tsx](https://github.com/OpenBeta/open-tacos/tree/develop/src/app), [DynamicClimbInputList.tsx](https://github.com/OpenBeta/open-tacos/tree/develop/src/app), [SortClimbsForm.tsx](https://github.com/OpenBeta/open-tacos/tree/develop/src/app): map picker, aggiunta massiva in gruppi di 5 con limite 30, riordino drag/keyboard.

**Oblyk AGPL:**
- [oblyk-app/components/maps/LeafletMap.vue](https://github.com/oblyk/oblyk-app/blob/master/components/maps/LeafletMap.vue) (1912 righe): filtri per stile, quota, orientamento, fascia e map layers; map state.
- [components/forms/MapInput.vue](https://github.com/oblyk/oblyk-app/blob/master/components/forms/MapInput.vue): punto draggable su mappa e coordinate opzionali.
- [components/crags/forms/CragForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/crags/forms/CragForm.vue): visualizza falesie vicine prima del submit per prevenire duplicati.
- [components/cragRoutes/forms/CragRouteForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/cragRoutes/forms/CragRouteForm.vue): mostra vie simili, grado, settore, lunghezza/tiri, chiodatura.
- [components/crags/forms/CragMapEditForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/crags/forms/CragMapEditForm.vue): **parcheggio**, polilinea accesso, rock bar, punto sito e settore: tipi distinti.
- [oblyk-api/app/controllers/api/v1/crags_controller.rb](https://github.com/oblyk/oblyk-api/blob/master/app/controllers/api/v1/crags_controller.rb): query GeoJSON e filtri via grade/time/stile, vicino a un crag; backend necessario alla UX.
- [oblyk-api/app/models/approach.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/approach.rb): LineString ed elevation; tempo di accesso euristico non è promessa di percorribilità.
- [old oblyk/app/Http/Controllers/MapController.php](https://github.com/lucien-chastan/oblyk/blob/master/app/Http/Controllers/MapController.php): versione Laravel passata con caching dei filtri, solo storico.

**Cima Becco già possiede:** [ClimbingCuratedPage.tsx](../src/components/ClimbingCuratedPage.tsx) con mappa/lista/search/facet e picker coordinate, [ClimbingContributionPanel.tsx](../src/components/ClimbingContributionPanel.tsx) create/edit/claim, [AlpineAtlasMap.tsx](../src/components/AlpineAtlasMap.tsx), [climbingRouteGeo.ts](../src/lib/climbingRouteGeo.ts) con ruolo geocodifica e [climbingSectorEnvelopes.ts](../src/lib/climbingSectorEnvelopes.ts) con inviluppi UI evidenza-backed. **Non introdurre una nuova mappa né confondere settore con point della via**.

## 4. Fotografie-topo: stato delle soluzioni upstream

- [climbing-web/src/features/SvgEdit/SvgEdit.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/SvgEdit.tsx) e [state.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/SvgEdit/state.tsx): SVG line/curve, cubic/quadratic/arc path editing e reducer state.
- [climbing-web/src/features/MediaSvgEdit/MediaSvgEdit.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/MediaSvgEdit/MediaSvgEdit.tsx): overlays relativi a media, anchor/trad/descent, crop e zoom; [src/utils/svg-scaler.tsx](https://github.com/jossi87/climbing-web/blob/main/src/utils/svg-scaler.tsx) proporzioni/crop.
- [open-tacos/src/app/(default)/components/Topo/paperFunctions.tsx](https://github.com/OpenBeta/open-tacos/tree/develop/src/app): Paper.js disegno path/numero/ancoraggio; [TopoEditor.tsx](https://github.com/OpenBeta/open-tacos/tree/develop/src/app) usa JPG di esempio, quindi **non** editor production-ready.
- [RouteMaker/ionic_user_interface/src/components/wall-image-viewer/Canvas.vue](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/Canvas.vue), [box-layer/drawLayer.ts](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/box-layer/drawLayer.ts), [useBoundingBox.ts](https://github.com/nandium/RouteMaker/blob/main/ionic_user_interface/src/components/wall-image-viewer/box-layer/useBoundingBox.ts): Konva drag/number/tape e wizard touch.
- [RouteMaker/lambda_backend/predict_microservice/handler.py](https://github.com/nandium/RouteMaker/blob/main/lambda_backend/predict_microservice/handler.py): YOLOv4-tiny individua classe **hold artificiale** con threshold 0.3 e NMS: **non** identifica linee/attacchi su roccia.
- [theCrag storico TopoTips](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/TopoTips): **snapping** di punti/soste condivise tra vie, ordine per foto diverso dall'ordine nella falesia, varianti.

**Cima Becco già possiede:** [climbingTopoPath.ts](../src/lib/climbingTopoPath.ts), [climbingPhotoTopos.ts](../src/lib/climbingPhotoTopos.ts), [ClimbingTopoDraftEditor.tsx](../src/components/ClimbingTopoDraftEditor.tsx) **interno/non montato** e [ClimbingPhotoTopos.tsx](../src/components/ClimbingPhotoTopos.tsx) con propria edit bozza. M3 deve **unificare**, non introdurre un terzo editor. Media Commons già approvati e licenziati; non copiare foto o linee di siti esterni.

## 5. Editing, versioni, merge e importazioni: workflow verificati

**Pattern più utile:** [climbing-ws/TickImportService.java](https://github.com/jossi87/climbing-ws/blob/main/src/main/java/com/buldreinfo/service/TickImportService.java) e [ProblemImportService.java](https://github.com/jossi87/climbing-ws/blob/main/src/main/java/com/buldreinfo/service/ProblemImportService.java) distinguono **preview() read-only → plan() unico e ripetibile → commit() → apply() unica funzione write**; 500 righe max nell'import XLSX; stati duplicate, ambiguous, not found, invalid espliciti in [climbing-web/TicksImport.tsx](https://github.com/jossi87/climbing-web/blob/main/src/features/TicksImport/TicksImport.tsx). La nostra riconciliazione/merge dovrebbe usare uno schema analogo senza copiare Java GPL.

[OpenBeta/openbeta-graphql/src/db/ChangeLogSchema.ts](https://github.com/OpenBeta/openbeta-graphql/blob/develop/src/db/ChangeLogSchema.ts) conserva cambi raggruppati e metadata per utente; [open-tacos/RecentChangeHistory.tsx](https://github.com/OpenBeta/open-tacos/blob/develop/src/components/edit/RecentChangeHistory.tsx) li mostra. [oblyk-api/app/models/crag_route.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/crag_route.rb) ha versioning con PaperTrail **condizionale a ENV** e solo un elenco campi, quindi non sostituisce la history CB.

[theCrag/website/Merging](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Merging) specifica spostamento figli, foto, topos, alias, redirection e statistiche asincrone, ma dichiarava merge non sempre reversibile e coordinate non trasferite: implementare **miglioria CB** con snapshot, dry run e rollback. [IndexPermissions](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/IndexPermissions) lega permessi al rischio dell'edit; la reputazione non deve dare diritto a bypassare moderazione G1.

**Cima Becco già possiede:** [climbingContributions.ts](../src/lib/climbingContributions.ts) con submit RPC expected_version, status reviewer, source_url e revert; [ClimbingModerationPanel.tsx](../src/components/ClimbingModerationPanel.tsx), [ClimbingRevisionDiff.tsx](../src/components/ClimbingRevisionDiff.tsx), [climbingPermalinks.mjs](../src/lib/climbingPermalinks.mjs). M5 aggiunge transazione merge **solo dopo Bibbia+RLS**.

## 6. Libretto, grafici, qualità e probabilità

- [oblyk-app/AscentCragRouteForm.vue](https://github.com/oblyk/oblyk-app/blob/master/components/ascentCragRoutes/forms/AscentCragRouteForm.vue): esito/data/tentativi, tire-specific, grade perceived, commento privato; [oblyk-api/ascent_crag_route.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/ascent_crag_route.rb) serializza anche snapshot dell'ascensione e export tabular.
- [oblyk-api/log_book/outdoor/chart.rb](https://github.com/oblyk/oblyk-api/blob/master/app/models/log_book/outdoor/chart.rb): istogrammi discipline/gradi, progressione mensile ed annuale.
- [OpenBeta TickSchema.ts](https://github.com/OpenBeta/openbeta-graphql/blob/develop/src/db/TickSchema.ts) e [tick_logic.md](https://github.com/OpenBeta/openbeta-graphql/blob/develop/documentation/tick_logic.md): stile, tentativo, data/discipline; esito failed non è ascensione completata.
- [theCrag/website/Stars](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/Stars): qualityScore = 100×sum(voti 0..6)/(6×N) se N>=3; 1 persona/1 voto; distinzione stelle da grado. Algoritmo finale proprietario di peso editore non pubblicato integralmente.
- [theCrag/website/CPR](https://github.com/theCrag/website/blob/a37acde75626b6c3b51ef537e1543301dc393b44/CPR): dati di performance personale e somma potenze con parametri iniettati da backend **non incluso nel repository**, non copiare score come validazione scientifica.
- [climbing_ratings/whole_history_rating.py](https://github.com/p00ya/climbing_ratings/blob/main/climbing_ratings/whole_history_rating.py): modello Whole-History Rating con prior, varianze, drift; [bradley_terry.pyx](https://github.com/p00ya/climbing_ratings/blob/main/climbing_ratings/bradley_terry.pyx) ottimizzazione; [climbr/R/data_prep.R](https://github.com/p00ya/climbing_ratings/blob/main/climbr/R/data_prep.R) clean/attempt, drop con bassa copertura; [cross_validation.R](https://github.com/p00ya/climbing_ratings/blob/main/cross_validation.R) validazione temporal.

**Cima Becco già possiede:** [useClimbingTicks.ts](../src/lib/useClimbingTicks.ts) e [climbingUserActivity.ts](../src/lib/climbingUserActivity.ts), tick booleano privato (user_id, route_id). Bibbia Community §6 descrive già il **climb_tick** completo; non reinventare schema, estendere senza migrazioni distruttive. WHR solo con dataset volontario di tentativi riusciti e non riusciti: **non** usare per classificare sicurezza o riscrivere il grado G1.

## 7. Altri repository e riuso diretto effettivamente possibile

- [theCrag/thecrag-py-runlog/recorder.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/recorder.py): MIT, RunRecord, thread-safe deque, JSON snapshot scritto con file temporaneo e os.replace; [heartbeat.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/heartbeat.py) è pensato per processi persistenti, non GitHub Actions effimere.
- [thecrag-py-runlog/analytics.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/thecrag_runlog/analytics.py): coda limitata asincrona, fail-open e inert senza config, con [tests/test_analytics.py](https://github.com/theCrag/thecrag-py-runlog/blob/main/tests/test_analytics.py). Eventuali analytics CB devono comunque avere privacy e policy.
- [theCrag/thecrag-javascript/lib/theCrag.js](https://github.com/theCrag/thecrag-javascript/blob/master/lib/theCrag.js): LGPL-3.0+, jQuery Deferred e JSONP, vecchie API: **non adottare**.
- [theCrag/wp-thecrag-oembed/wp-thecrag-oembed.php](https://github.com/theCrag/wp-thecrag-oembed/blob/master/wp-thecrag-oembed.php): script PHP MIT di provider embed, iframeResizer terza parte; irrilevante React.
- [theCrag/ReleaseNotes/ReleaseNotes.pl](https://github.com/theCrag/ReleaseNotes/blob/master/ReleaseNotes.pl): vecchio generatore note da issue GitHub, codice con verifica host TLS disattivata; **non riutilizzare**.
- [oblyk/oblyk-embedded/src/components/gymSpaces/GymSpaceThreeD.vue](https://github.com/oblyk/oblyk-embedded/blob/main/src/components/gymSpaces/GymSpaceThreeD.vue): Three.js GLTF indoor, licenza non risolta; fuori ambito.
- [ClimbingTutorial/IKClimbingScript.cs](https://github.com/Madalaski/ClimbingTutorial/blob/main/BOTWTutorial/Assets/Scripts/IKClimbingScript.cs) + [PlayerClimbing3.cs](https://github.com/Madalaski/ClimbingTutorial/blob/main/BOTWTutorial/Assets/Scripts/PlayerClimbing3.cs): raycast/IK/Unity per gioco, **non** per il web.

Il codice Python MIT è la migliore prospettiva di riuso *tal quale* dopo Sandbag, ma va prima verificato che il formato audit JSON già presente nei nostri workflow non sia sufficiente. Niente nuova coda, job scheduler, provider, motore immagini o backend.

## 8. Mappa finale verso il codice di Cima Becco

| Módulo CB (già esistente) | Evidenza attuale | Gap/operazione |
|---|---|---|
| src/lib/climbingDossierMetrics.ts | gradeDistribution in ordine testuale, gradeProfile solo FR per primo numero; independentlyMapped | **M1** sort/range e coverage per scala |
| src/lib/climbingTechnicalMetadata.ts | fonte, gradeReported e gradeSystemReported, facts con null | **M1** integrazione read-only adapter |
| src/lib/climbingBrowseRoutes.ts | no falso join OSM e OpenBeta; grade raw nella search | **M1** confronto scale senza perdere coverage |
| src/components/ClimbingCuratedDossier.tsx | badge dato da primo carattere della stringa, filtro grado locale | **M1** badge/filtri semantici |
| src/components/ClimbingContributionPanel.tsx | crea/modifica/rivendica, picker mappa già presente, grade hints fissi French | **M1** grade dropdown contestuale e **M2** UX dedup |
| src/components/ClimbingCuratedPage.tsx | list/map, facet, ricerca e picker community già esistenti | **M2** map/list sync e dedup |
| src/components/AlpineAtlasMap.tsx | MapLibre unico | **M2/M4** evidenza e marker interattivi, no engine alternativo |
| src/lib/climbingRouteGeo.ts + climbingSectorEnvelopes.ts | prove GIS strict, parent reference distinto, hull solo illustrativo | **M4** dati vs grafica |
| src/lib/climbingPhotoTopos.ts + climbingTopoPath.ts | path foto v1 e media Commons con licenza | **M3** modello v2 compatibile |
| src/components/ClimbingTopoDraftEditor.tsx + ClimbingPhotoTopos.tsx | primitive interno e altro editor integrato, potential duplicazione | **M3** core unico |
| src/lib/climbingContributions.ts + ClimbingModerationPanel.tsx | versioni/moderazione già presenti | **M5** merge preflight senza bypass |
| src/lib/climbingPermalinks.mjs | registry ID-first | **M5** redirects/tombstone |
| src/lib/useClimbingTicks.ts + climbingUserActivity.ts | salite boolean private v1 | **M6** eventi append-only |
| scripts/enrich_climbing_facts_g1_v1.py e .github/workflows/check-build.yml | audit e CI già presenti | **M8** solo se osservabilità insufficiente |

**Test target già presenti:** src/lib/climbingDossierMetrics.test.ts, climbingTechnicalMetadata.test.ts, climbingBrowseRoutes.test.ts, climbingRouteGeo.test.ts, climbingSectorEnvelopes.test.ts, climbingPhotoTopos.test.ts, climbingTopoPath.test.ts, climbingUserActivity.test.ts; npm run typecheck/lint/test/build. **Nessun test runtime eseguito in questo audit**.

## 9. Sintesi per autorizzazione

**M1 avvia solo adapter Sandbag MIT + test e UI di scale/filtri**, senza introdurre nuovi dati né DB; il commit dell'audit non tocca il sito. Il [Masterplan M1–M8](CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md) descrive i file precisi, il gate, la suddivisione in PR, dipendenze e rollback.

**Non compresi nel Miglioramento 1:** map-first wizard, nuovi importer, nuovo editor topo, merge, migrazioni Supabase, nuove statistiche utenti, WHR, PDF, workflow, social e installazione di GPL/AGPL. Le successive operazioni richiedono via separati.
