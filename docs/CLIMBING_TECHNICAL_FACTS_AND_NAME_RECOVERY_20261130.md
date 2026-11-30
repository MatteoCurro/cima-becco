# Cima Becco — Attributi tecnici delle falesie e recupero dei nomi

## Diagnosi reale, 30 novembre 2026

Rocca Pendice (release G1): 1 falesia, 17 settori, 178 vie con identità fonte confermata, 79 osservazioni in revisione. Lo snapshot originale del parser aveva **115 vie approvate con lunghezza esplicita in metri**; il filtro `curated_publication_gate` le scartava, perché l'allowlist pubblica conteneva solo ID/nome/grado. Lo snapshot NON conserva numeri di spit: non assumere "0". Il tipo di roccia trachite è confermato da due fonti esterne specifiche del sito.

**Correzione:** `scripts/enrich_climbing_facts_g1_v1.py` prende uno snapshot già acquisito, G1 vigente e attestazioni tecniche, aggiorna solo le entità esistenti, preservando G1/noindex e tutte le relazioni. Il browser `ClimbingCuratedPage` presenta i fatti con relativa citazione di fonte, e definisce **non censito** il valore sconosciuto. Verifiche unitare, TypeScript, Vitest, build e file G0 esclusi da `dist`.

## Contratto canonico per campo (valore, ambito e fonte separati)

| Campo | Entità | Origine prioritaria | Regola |
| --- | --- | --- | --- |
| `lengthReportedM` | via | crag.guide: `data-route-meta` in metri; OSM `climbing:length`; OpenBeta `length` | Intero 2..2000; **lunghezza via**, non quota/altezza parete; nessuna estrapolazione dalla geometria GPX o dai 2 tiri |
| `boltsCountReported` | via | OSM `climbing:bolts=N`; OpenBeta `boltsCount`; fonte primaria se dato esplicito | Solo numero intero 0..200, non derivato da `climbing:bolted=yes` o dicitura "Spit" |
| `boltingTypeReported` | sito/settore | sorgente che dichiara `Spit`, `Fix`, `Resinati`, `Mista` | NON implica un numero; se è dichiarato solo per sito, visualizzare "dato generale" |
| `rockTypeReported` | sito/settore | OSM `climbing:rock`; dato geologico documentato con fonti | Un tipo roccia a livello **sito** non si spaccia per l'esatta litologia di ogni tiro; visualizzare "roccia della falesia" sulle schede vie |
| `pitchesReported` | via | OSM `climbing:pitches=N`; altri dataset ove esplicito | Solo numero dichiarato 1..80, non ricavato da altezza |
| `wallHeightReportedM` | sito/settore, fase successiva | OSM `height`/dati fonte specifici | **Altezza parete** distinta dalla lunghezza via; non equiparare un dislivello alla lunghezza della via |
| `name` | via/settore | ID sorgente originale e genitore esplicito; OpenBeta/OSM solo crosswalk verificato | Mai rinominare/cancellare una via su match per sola prossimità; nomi nuovi senza UUID certo restano osservazioni private |

Ogni campo pubblicato ha `factProvenance[field]` = `sourceProvider`, `sourceUrl`, `sourceEntityId`, `method`, `corroboratingUrls` eventuali. Non inserire in quel campo reviewReason, dati personali, note private o segreti. In caso di due valori discordanti, conservare il valore originario e segnalare conflitto privato; mai media di lunghezze o numero spit.

**Altri metadati da valutare con precedenza secondaria:** esposizione (sito/settore), stile sport/trad/boulder/multipitch (via), tipo chiodatura, materiale su parete, lunghezza minima/massima (intervallo invece del singolo valore), sosta/ancoraggio se dichiarata, descrizione editoriale autonoma, fonti, ultimo controllo. Non pubblicare valutazioni di sicurezza, stato accessi, materiali necessari dedotti dal numero di spit, né nomi inventati. Media/topo richiedono diritti distinti.

## Registro fonti e gestione del riuso

1. **crag.guide**: licenza/permesso verificati dal titolare, snapshot stabile già acquisito, UUID e gerarchia prioritaria. Ingestione ricorsiva già avviata per tutti i 2.460 root. Integrare l'estrazione di tutti i dettagli tecnici realmente presenti e conservarli **prima** della quality gate, con selector HTML di provenienza.
2. **OSM / OpenClimbing**: il progetto ha già esportato inventario italiano con `originalSourceTags`, geometrie e parentEvidence. OpenClimbing è una proiezione di OSM, non prova indipendente. Recuperare `climbing:length`, `climbing:bolts`, `climbing:pitches`, `climbing:rock`, `climbing:bolted`, `climbing:sport`, `climbing:trad`; distinguere tag numerico da yes/no. Riutilizzo ODbL con attribuzione e adempimenti alla licenza.
3. **OpenBeta**: esportazione Parquet/GraphQL già prevista nei workflow; `length`, `boltsCount`, `grades`, `type`, `pathTokens`, `uuid`. Prima di associare una via a crag.guide serve una relazione `sameAs` manualmente validata o proveniente da ID esatti + parent; nessuna attribuzione basata sul nome da solo. Fonte indipendente e dati CC0 (esclusi eventuali media con diritti separati).
4. **Geologia territoriale**: scheda Rocca Pendice documentata come trachite su collieuganei.it e Falesia.it. Importare solo il fatto essenziale, senza copiare testi o foto; conservare entrambi gli URL.
5. **Falesia.it e altre guide web**: utili per ricercare settori, nomi, lunghezze e tipologia di roccia. La disponibilità pubblica non equivale a licenza per estrarre e ripubblicare integralmente la banca dati; consultare i termini del sito, ottenere autorizzazione quando necessario. Nel frattempo mantenere **link e suggerimenti di riconciliazione**, non un crawler massivo non autorizzato.
6. **Altre guide CAI/locali**: usare solo fatti/documentazione consentiti e origine verificata. Nessun recupero per automatismo di testi editoriali, PDF o fotografie protette.

## Verifica reale dei nomi provvisori: prima recuperare gli ID

Nel pilot Rocca Pendice, delle 79 osservazioni in review, **76 righe senza UUID contengono già il nome della via** e **73 contengono un grado**. Per queste non occorre copiare nomi da altre guide; bisogna recuperare l'ID stabile quando esiste nell'HTML originale. La PR #213 prova anche attributi espliciti `data-route-uuid`, `data-route-id` e link `/routes/<UUID>` o `/climbs/<UUID>`, ma solo se l'UUID è univoco. Se manca o è contraddittorio, mantiene una riga privata provvisoria; non deduce un ID da posizione in tabella, nome o grado. Il pilot diagnostico `climbing-route-uuid-fallback-pilot-v1.yml` conserva **solo contatori** nell'artifact, mai bozze.

Falesia.it conferma che esistono nomi e lunghezze per singole vie, ma [le condizioni d'uso](https://www.falesia.it/Disclaimer.html) riservano i diritti di riproduzione dei contenuti. Non avviare scraping massivo di quei record senza chiarire permesso/licenza; preferire OpenBeta CC0 e OSM ODbL per dataset sistematici, con attribuzione e crosswalk certo.

## Matching per acquisire nomi mancanti e fatti tecnici

```text
Fonte nuova (OSM/OpenBeta o guida autorizzata)
   |
   +-- ID fonte presente nel registro di equivalenze verificato?
   |     +-- SÌ e parent/settore compatibile -> aggiungi FATTI dichiarati,
   |     |  preserva valore primario e tutti gli URL
   |     +-- NO -> solo candidato di confronto, MAI sameAs automatico
   |
   +-- Via senza nome, UUID o genitore incerto?
         -> mantieni osservazione G0 in Supabase admin-private
         -> proponi nome da altra fonte con fonte URL,
            sito, settore, grado, posizione nella lista (se affidabile)
         -> admin valida identità e parent, registra nuovo crosswalk
         -> quality gate -> aggiunta via G1, con alias/permalink gestito
```

**Condizioni per promozione automatica dei fatti:** ID fonte stabile **+ parent certo** **+ entità già G1** **+ provenienza**; valore nel range e non ambiguo. Conflitti si conservano come evidenze private. Una via senza grado, una volta identificata, resta pubblicabile. Una via senza nome reale non diventa "Via 4" pubblica.

**Condizioni per promozione di un NUOVO nome:** origine utilizzabile, identità univoca, stesso sito/settore, niente omonimie/varianti conflittuali. Se rimane una sola evidenza debole, attesa in coda privata, non contatore pubblico incrementato.

## Pipeline oraria e priorità di rilascio

```text
Index 2.460 root (SHA + archive immutabile)
  → shard 0/96..95/96 con checkpoint idempotente, max 2 worker,
    rate-limit, retry per errori reali
  → parser source (ID, parent, nomi, grade, lunghezza, bolt/pitches se espliciti)
  → crosswalk strict sameAs + recupero attributi OSM/OpenBeta
  → quality gate G1: solo record con identità e posizione documentate
      ↳ incerti/mancanti -> Supabase admin-private + proposte nomi
  → ENRICHMENT technical facts per campo
  → combine globale (collisioni tra shard e parent)
  → manifest approved-only con per-field provenance
  → TypeScript, unit test, Vitest, build, deep link, zero bozze/vecchi G0
  → PR data-only, merge/deploy del release manager, verifica sito reale
```

Non riscrivere il manifest arricchito da un generatore precedente senza prima preservare i fatti/provenienze G1 già verificati. Il publisher dei batch successivi DEVE accettare gli stessi campi e rifiutare contenuti di moderazione privati, altrimenti la pipeline perderebbe di nuovo le lunghezze.

## Indicatori obbligatori per singolo shard e per release

- siti/settori/vie acquisiti, approvati, in review, scartati (con motivi privati);
- vie G1 con nome, grado, lunghezza, spit espliciti, numero tiri, tipo roccia sito;
- nuovi nomi suggeriti vs realmente validati, collisioni sameAs, conflitti attributi;
- delta in manifest e su dominio pubblico, SHA source e audit, action e PR;
- percentuale campi vuoti reale; zero valore inventato e zero draft nel build.

**Stato di questa implementazione:** recupero 115 lunghezze originali e trachite Rocca Pendice predisposto in PR tecnica. Non dichiarare recupero degli spit di Rocca Pendice: lo snapshot locale non ne registra. L'associazione ad OSM/OpenBeta rimane a zero finché non esistono crosswalk verificati; è una scelta di accuratezza, non un problema di parsing.
