# Cima Becco — Falesie: catalogo di fonte G0 operativo

**Implementazione 29/11/2026 · Bibbia canonica §§1, 13–16, 30–31.** Questa integrazione usa il censimento G0 già integrato con [PR #100](https://github.com/MatteoCurro/cima-becco/pull/100); l'ampliamento geografico della [PR #108](https://github.com/MatteoCurro/cima-becco/pull/108) è indipendente e non blocca la prima release. Nessun importer per trekking, Alte Vie, ferrate o organizzazioni CAI è stato modificato.

## Cosa si vede sul sito

- `/#falesie` e `/falesie/`: **un solo layout elenco + mappa**, i componenti già esistenti `ExploreNavigation`, `AlpineAtlasMap`, `SiteChrome` e le regole CSS 42/58; mobile elenco/mappa alternativi.
- Dati: nome, punto di fonte (node o centro geometria, non ingresso), tipo OSM area/crag/sector o OpenBeta leaf non classificata, roccia/esposizione e numero vie *esclusivamente quando dichiarati*.
- Filtri tipologia, provider, ricerca nome; cluster mappa, selezione, apertura del record del provider. **Non** contiamo OSM+OpenBeta come numero di siti fisici unici.
- I record G0 sono localizzabili, ma **non esistono URL di dossier individuali, schema.org ClimbingArea, sitemap o pagine SEO sintetiche**. `/falesie/` ha una pagina shell `noindex,follow`; i JS associano il percorso al medesimo modulo UI.
- Crediti attribuiti nel modello del record (provider, URL, licenza, timestamp); cartografia con attribuzioni già esistenti e accesso alla pagina centrale `/fonti-e-crediti/`. Nessun media senza licenza.

## Contratto pubblicazione fail-closed

`scripts/publish_climbing_source_census_g0_v1.py` produce `public/data/atlas/climbing-source-census-g0-v1.json` dalla proiezione `normalized.json` del censimento. Il dataset pubblico è **source-only**, `releaseChannel=CLIMBING_SOURCE_CENSUS_MAP_G0_V1`, `seoIndexable=false`, `individualPagesAllowed=false`, `isPublishedG1=false`, `isPublishedG2=false`; nessun entità canonica viene promossa.

Ogni record deve avere ID OSM `osm:type:id` oppure UUID OpenBeta, URL del provider coerente e HTTPS, licenza prevista, nome non vuoto, coordinate nel perimetro pilota italiano/alpino, metodo punto e `quality.gate=G0`. In caso di source mismatch, dati mancanti, anomalie numeriche, source inusuale o false flag editoriali viene scartato; troppi scarti interrompono la release. Le informazioni tecniche non vengono dedotte: spit ≠ rinvii, numero vie dichiarato ≠ vie verificate, centro del poligono ≠ accesso, posizione ≠ sicurezza.

`--previous` conserva **tutti i record già accettati**, anche quelli non presenti nel nuovo lotto; cambiamenti di fatti esistenti non sono sostituiti automaticamente ma trattenuti in `changed_source_record_requires_review`. A parità di contenuti, la rigenerazione produce lo stesso JSON byte-per-byte, senza nuovo commit. Nessuna cancellazione massiva.

## CI e pianificazione

Workflow `.github/workflows/release-climbing-source-census-g0-v1.yml`:

- PR: unit test offline e verifica della pipeline, nessuna scrittura su main.
- All'integrazione del file workflow su `main`: avvio del lotto corrente tramite trigger push mirato. Per lotti nuovi si cambia il perimetro soltanto dopo il pilot live verificato.
- Successivamente: martedì 05:17 UTC, oltre a `workflow_dispatch`; nessuna interrogazione giornaliera e nessuna fonte ricontrollata ogni ora.
- **Secondo lotto dopo il primo rilascio:** lo stesso job riusa `import_climbing_coverage_g0_v1.py` (ora in `main`) per due celle OSM verificate in live, **Arco/Sarca e Val di Mello**, e due pagine OpenBeta da 25 record con offset dichiarati (massimo 50 record richiesti, non necessariamente 50 accettati). Ogni provider è considerato completo soltanto se tutti i batch richiesti per QUEL provider sono riusciti e almeno 5 record OSM o 10 OpenBeta sono stati identificati. Una fonte indisponibile non impedisce di pubblicare l'altra fonte valida; un batch parziale non entra mai nel catalogo. Se entrambe falliscono, la pubblicazione è bloccata e il dataset precedente rimane intatto. L'espansione successiva a Cadore, Brenta e Gran Paradiso richiederà i propri controlli per cella, senza attribuire completezza geografica. Errori 429/502/timeouts → esito rosso e mantenimento dell'ultima release nel repository pubblico.
- Job di publish con `contents:write`, `actions:write` solo dopo gate, commit del **solo JSON di catalogo** se differisce, dispatch esplicito del deploy Pages tramite `gh workflow run deploy.yml --ref main` perché i push del `GITHUB_TOKEN` non avviano automaticamente altri workflow. Gli artefatti G0 audit sono conservati 14 giorni, nessun dato utente.
- In caso di variazione concorrente `main`, push non-fast-forward deve fallire senza sovrascritture. Non forzare mai.

## Prima di dichiarare G1 o G2

La pipeline precedente può produrre **evidenze di identità** OSM QID + Wikidata P31/P625 e nome verificato; restano G0 fino a slug univoco e collegamenti revisati, allora G1. Il vero G2 richiede testi specifici originali, caratteristiche specialistiche documentate, media esatto con licenza e attribuzioni, limitazioni operative aggiornate e SEO canonica rivista. Le pagine singole e la visibilità nei risultati indicizzati non vengono attivate solo perché esiste un punto sorgente.


### Resilienza effettiva dei provider (correzione dopo prima run main)

La prima release reale `#46228976339` è stata bloccata dall'indisponibilità momentanea di **entrambi** i server Overpass (502/timeout): il comportamento fail-closed ha evitato di pubblicare un catalogo incompleto, ma non deve bloccare la fonte indipendente OpenBeta. La correzione `scripts/release_climbing_sources_g0_v1.py` esegue **OpenBeta e OSM separatamente**, ciascuno con gate completo e la propria directory di staging e di audit. Se un provider è indisponibile, **tutti** i record di quel provider per il lotto fallito vengono scartati, anche se il normalizzatore ha scritto risultati parziali; i record dell'altro provider vengono pubblicati se superano la soglia. Se nessuno dei due supera il gate, la release fallisce senza modificare il JSON già pubblicato. Tutti i record G0 precedenti restano nella proiezione tramite `--previous` equivalente, senza cancellazioni o overwrite di modifiche da fonte non riviste. I report non affermano copertura nazionale né apertura o sicurezza dei luoghi.

Il workflow esegue due celle OSM (`arco_sarca,val_di_mello`) e **due pagine da 25 OpenBeta**, e accetta esclusivamente lotti completi. Il QA offline include errori di entrambe le fonti, una fonte fallita, parziali OSM non promossi, dati precedenti mantenuti, cambiamenti in review e replay idempotenti. Ogni provider conserva origine e stato nel `build/climbing-publish-source-g0/release-audit.json`, allegato CI e non indicizzabile. Questo protocollo non equivale a collegare per omonimia le due fonti.

## Test

```bash
python -m unittest discover -s tests -p 'test_publish_climbing_source_census_g0_v1.py' -v
python -m unittest discover -s tests -p 'test_import_climbing_areas_g0_v1.py' -v
python -m unittest discover -s tests -p 'test_release_climbing_sources_g0_v1.py' -v
npm run typecheck
npm run test
npm run build
```

**Rilascio completato soltanto quando:** PR verde e integrata, prima esecuzione reale del publisher con report e JSON commit, Pages deploy riuscito, `/#falesie` popolata e controllo desktop/mobile. La sola presenza del workflow e del componente non equivale a dati pubblicati.

### Terzo lotto: resilienza per cella e pilota geografico separato (29/11/2026)

Il publisher source-only tratta **ogni cella Overpass come batch completo indipendente**, senza trattare un successo parziale della stessa cella come valido. Per Arco/Sarca e Val di Mello, una cella fallita (HTTP 502, timeout, schema difforme) viene esclusa dal nuovo batch mentre l'altra, se completa, può contribuire alla proiezione. La soglia minima di record OSM vale sul totale degli ID univoci delle sole celle complete. Se la stessa identità appare in due celle, viene contata una sola volta; un conflitto dei fatti blocca l'intero contributo OSM e viene registrato in audit. I record pubblicati precedentemente non sono cancellati o sovrascritti automaticamente.

Nel `release-audit.json` si registrano `requestedOsmCells`, `successfulOsmCells`, `osmCoverageCompleteForRequestedCells`, singoli errori per `scope` e `partialProviderAvailability`, che è true anche quando entrambi i provider rispondono ma una cella OSM fallisce. `complete` sul provider significa che tutti i batch accettati erano completi, non copertura geografica esaustiva.

Il workflow read-only `.github/workflows/pilot-climbing-g0-regional-cells-v1.yml` testa separatamente `cadore`, `brenta` e `gran_paradiso` su OSM reale, con matrice `fail-fast: false`, audit e nessuna pubblicazione. **Pilot live completati:** [Actions #46232689289](https://github.com/MatteoCurro/cima-becco/actions/runs/46232689289), tutti e tre verdi dopo un retry Overpass su Cadore (prima richiesta senza batch riuscito). Campione: Cadore **1** record OSM G0, Brenta **8**, Gran Paradiso **3**. Non sono conteggi di falesie fisiche uniche; il campo `reviewCount` conserva elementi non classificati/omonimi. Dopo questi gate, il rilascio programmato prova tutte le cinque celle (`arco_sarca,val_di_mello,cadore,brenta,gran_paradiso`) con isolamento e report per ciascuna; il fallimento di una cella non pubblica risultati parziali da quella cella e non elimina gli altri dataset. L'espansione FVG via fonti ufficiali resta sorgente documentale distinta, soggetta a licenza, identità e verifiche di riuso.
