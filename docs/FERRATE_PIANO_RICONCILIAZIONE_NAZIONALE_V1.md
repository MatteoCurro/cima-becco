# Cima Becco — Piano operativo di riconciliazione nazionale ferrate V1

**Data:** 29/11/2026. **Stato:** piano di attuazione, NON risultato già implementato.  
**Norme vincolanti:** AGENTS.md; MODELLO_METADATI_E_LAYOUT.md §§1, 8, 12, 30–32; ARCHITECTURE.md; FERRATE_IMPORT_RUNBOOK.md; CLASSIFICAZIONE_SENTIERI_FERRATE.md.  
**Esclusione deliberata:** Outdooractive API e tutti i relativi requisiti, credenziali, job e dipendenze; non aggiungere nessuna API commerciale.  
**Obiettivo:** un atlante nazionale di identità di ferrate/sentieri attrezzati riconciliate, con provenienza per singolo fatto, mappa geografica affidabile, collegamenti al resto di Cima Becco e copertura completa delle evidenze di fonte, senza inventare percorsi o metadati.

## 0. Baseline reale, da non sommare

- 17 ferrate G1/G2 già pubblicate in public/data/atlas/ferrata-dossiers-v1.json (9 Val Gardena, 8 Garda Trentino), con 0 geometrie tecniche verificate.
- 1.292 oggetti OSM/OpenClimbing italiani nel release G0: 1.156 way, 110 relation, 26 node/marker. Non sono 1.292 ferrate uniche; 1.154 way conservano evidenza di linea di fonte, 696 oggetti hanno un nome, 1.052 un grado OSM originale.
- VieFerrate.it: 249 documenti dai tre indici nazionali, 248 dettagli letti e 1 non recuperabile; metadati G0, senza riprodurre testi/media. Caratteristiche: avvicinamento rilevato per 238, ferrata per 212, discesa per 214.
- Cortina: 26 documenti turistici G0 (22 ferrata, 3 sentieri attrezzati, 1 itinerario misto).
- Veneto: 54 ferrate storiche Allegato C DGR 952/2016; 28 sentieri attrezzati storici Allegato B; 8 eventi normativi 2022 (3 riclassificazioni, 5 nuove voci). Il dato regionale dichiarato 2026 di 55 ferrate non equivale a un elenco nominativo attuale già riconciliato.
- Trentino: ulteriori pagine/tour ufficiali, catalogo SAT/PAT, 9 GPX di giri completi Garda Trentino in staging, dati OSM per campioni territoriali; non confondere i tour con le singole vie.
- Questi sono insiemi SOVRAPPOSTI di documenti, oggetti e itinerari: un conteggio nazionale deduplicato deve essere calcolato dopo la riconciliazione.

## 1. Ontologia: cinque entità che non si confondono

1. **Ferrata canonica** (kind=ferrata): identità fisica di una via ferrata, con ID interno stabile cb-ferrata-XXXX; nome e alias. Non coincide con ciascuna pagina turistica o relation OSM.
2. **Sentiero attrezzato canonico** (kind=equipped_trail): tipologia distinta; eventuale riclassificazione cambia validità temporale del tipo, non cancella la storia o crea automaticamente un nuovo sentiero.
3. **Segmento geometrico tecnico** (kind=technical_segment): una way OSM fisicamente taggata; più way possono appartenere a una ferrata, oppure rappresentare segmenti separati e non connessi. ID OSM way stabile; non generare segmenti da foto, nome o relation.
4. **Giro completo / variante di accesso** (kind=tour_variant): documento e, se lecito, geometria di accesso + tratto ferrata + rientro, senza assimilare distanza/durata/dislivello totale alle misure del cavo. Più tour possono riferirsi a una ferrata; un tour può citare più ferrate.
5. **Fonte documentale / marker OSM** (kind=source_document/source_marker): URL, ID, nome, prova e ruolo geografico propri. L'esistenza del documento non crea una nuova ferrata; un punto di partenza turistico non è attacco tecnico.

I cataloghi utenti, activity e GPX community restano un dominio separato: mai promuovere una ferrata ufficiale o alterare i suoi metadati da attività utenti.

## 2. Matrice di proprietà dei campi e prevalenza per CAMPO

| Campo | Fonte primaria scelta | Fonti complementari | Regola di merge |
|---|---|---|---|
| Nome canonico, local names, alias | Gestore/ente ufficiale puntuale o registro locale attuale quando identificato | VieFerrate, OSM, CAI, SAT, Cortina, Val Gardena, Garda Trentino | Conservarli tutti con lingua e sourceId; il titolo sceglie l'identità documentata più precisa e stabile |
| Identificativi, fonte, storia nomi | ID propri di ciascuna fonte | Tutti i registri | sourceIds multivalore, URL/alias esterni; nessun riuso di ID OSM come ID interno |
| Tipo normativo e variazioni | Atto regionale/competente VIGENTE nel tempo | Registri storici, gestori, OSM e guide | Interval validity; nessun 'ultimo documento vince' senza controllo di ambito e data |
| Geometria di tratti attrezzati | OSM ways esplicitamente marcate via ferrata, verificando tag/versione e diritto ODbL | Relation/membership; traccia ufficiale idonea solo come controllo | Geometria OSM è prova mappata, non attestazione di attrezzatura sicura né intera via; non includere sentieri ordinari della relation |
| Coordinate riferimento, attacco, uscita | Geometrie fisiche/waypoint espliciti con ruolo verificato | Punti documento turistico, nodi via_ferrata=start/end | Salvare geoRole; il punto di partenza tour non diventa attacco; i nodi OSM sono marker di fonte finché non corroborati |
| Grado tecnico | Classe originale di fonte specifica | OSM via_ferrata_scale e guide indipendenti | Mantenere sistema e testo originali, varianti/alternative, validità; NON convertire OSM 0–6, A–F, T o EEA fra loro |
| Sviluppo tecnico, dislivello tratto, quote | Misura dichiarata specificamente per sezione attrezzata | Misura GIS della sola polilinea OSM etichettata come derived mapped length | Non sostituire la misura tecnica con distanza del giro, proiezione topografica o sviluppo di cavo |
| Durate avvicinamento/via/discesa | Guide/schede tecniche che separano le fasi | Tour ufficiali e VieFerrate se indicatori espliciti | Provenienza + oggetto misurato; durata giro completo in campo distinto |
| Tipologia attrezzatura/esposizione | Schede descrittive documentate e gestori | VieFerrate, portali locali, OSM tag | Fatti storici/descrittivi, non stato presente; original editorial summary, niente testate o foto copiati |
| Punti appoggio, cime, sentieri e comuni | Cataloghi Atlas stabili di rifugi/shelters/summits/settlements e rete sentieristica | Toponimi e codici documentati dalle guide | ID identity linking; ruolo cited/near/connected verificato separatamente; 'vicino' non vuol dire 'raggiungibile' |
| Aperture, chiusure, obblighi, limiti | Gestore/ente amministrativamente competente, comunicazione datata | Parco, Comune, autorità | ValidFrom/Until e latestChecked; uno stato ignoto rimane null, nessun semaforo 'aperto' implicito |
| Foto e media | File con soggetto certo e licenza/permesso | Wikimedia Commons e fonti autorizzate | Singolo source+licence+credit, no reuse da VieFerrate senza verifica |
| Testi SEO | Sintesi originale dei fatti identificati | Tutte le fonti lecite | Nessun boilerplate o descrizioni importate testualmente; evidenza G2 e controllo editoriale |

Non esiste una precedenza globale tipo 'OSM batte ViaFerrate'. Prevale la fonte pertinente allo specifico fatto, con alternativa conservata se discordante.

## 3. Contratto dati operativo: fatti + crosswalk, non una nuova base parallela

Continuare con JSON release e script Python/JS già in uso. Aggiungere un layer NORMALIZZATO sotto build/via-ferrata-g0/ finché non supera i gate; non modificare i cataloghi di rifugi o sentieri.

- source_records: sourceRecordId, sourceKind (OSM way/relation/node, tour, article, legal register), provider, originalId, originalUrl, nameOriginal, region/massif/province/municipality, geoRole, sourceSnapshotId, retrievedAt, licence, quality G0.
- source_claims: sourceRecordId, factKey, rawValue, normalizedValue, unit, scale, observedObject (technical_segment/whole_tour/route_name/etc.), evidenceTextPointer, publishedAt/sourceUpdatedAt, retrievedAt, validFrom/validUntil, confidence, method. Eventuali stringhe protette restano solo nel parser volatile; nel repository salvare fatti e provenienza.
- identity_candidates: leftSourceId, rightSourceId, candidateReasons[], contraryReasons[], geographicEvidence[], exactMemberIds[], normalizedNameKeys[], status (candidate/accepted/rejected/blocked), reviewer, decisionEvidence, checkedAt. Gli scarti rimangono per impedire ritorno del duplicato.
- canonical_crosswalk: atlasId, sourceRecordIds[], sameAs[] solo identità accettate, sourceDocumentIds[], technicalWayIds[], tourVariants[], aliases[], confidence/provenance del link.
- spatial_evidence: technical geometry source, OSM node sequence, derived line length (etichetta GIS), components, bounding box, geometryQuality, ODbL credits. Punto dei tour distinto dalla via.
- graph_edges: sourceAtlasId, targetAtlasId, semanticType, sourceFacts[], verifiedIdentity, verifiedTopology, evidenceTime. Nessun arco pubblico di accessibilità per sola vicinanza.

Separare le famiglie di output suggerite:
- build/via-ferrata-g0/national-reconciliation/source-index.json
- build/via-ferrata-g0/national-reconciliation/identity-review.json
- build/via-ferrata-g0/national-reconciliation/geometry-review.json
- build/via-ferrata-g0/national-reconciliation/claims-review.json
- build/via-ferrata-g0/national-reconciliation/coverage-report.json
- public/data/atlas/ferrata-dossiers-v1.json: registro esistente, esteso con MIGRAZIONE COMPATIBILE e solo dopo QA.
- public/data/atlas/ferrata-source-census-v1.json: vista leggera noindex dei documenti di fonte, con link a ferrata canonica dove accertato.
- public/data/atlas/ferrata-map-evidence-v1.geojson: SOLO layer lecito, distinguendo linea OSM di fonte, linea ricostruita con identità verificata e marker di riferimento; non esportare GPX ufficiali senza diritti.

Qualunque nuovo campo o tipo definitivo va prima aggiunto alla Bibbia (§§1 e 12), con tipi e quality gates, e test di backward compatibility per i 17 G2.

## 4. Matching deterministico nazionale per fasi

### A. Associazioni interne alla stessa fonte

- OSM: raccogliere esattamente le membership relation -> way e ID nodali da snapshot; relazione non significa automaticamente ferrata unica, né tutte le way sono tecniche.
- Tour ufficiali: ID immutabile del fornitore; risolvere tour alternativi della stessa ferrata quando identità testuale e prove del provider lo attestano. Mai trattare due URL come due vie per definizione.
- VieFerrate: articolo con URL hash stabile; indice nazionale 3/3 e un documento non raggiungibile conservato in coverage.
- Veneto: atto storico -> evento legale -> denominazione e territorialità; 54+28 non diventano automaticamente 82 ferrate.

### B. Produzione dei candidati cross-source

Blocchi geografici per regione/provincia, gruppo montuoso e comune, senza escludere vie a cavallo di più aree; quando c'è geometria fisica usare bbox/way, mai la sola distanza dal punto di partenza turistico. Indicizzare anche nomi originali/alias italiano, ladino e tedesco; normalizzare apostrofi, diacritici e abbreviazioni conservando sempre testo integrale. I nomi generici (ad es. 'Via ferrata', 'sentiero attrezzato') non costituiscono match.

Generare una review per ogni coppia con:
1. convergenza di un identificativo originale esatto o rinvio canonico esplicito;
2. appartenenza al medesimo gruppo/valle/comune con prove specifiche;
3. vicinanza di geometria tecnica effettiva, se confrontabile, oppure compatibilità motivata di luogo; 
4. composizione dei way OSM per ID nodali coincidenti, non per snap inventato;
5. disambiguazione da altre ferrate con nome uguale o vicine;
6. conflitti di classificazione, misure e data;
7. indipendenza delle fonti: OpenClimbing e OSM sono un'unica origine, non due conferme.

Generare score solo per ORDINARE i candidati; non usarlo come regola automatica 'score >= X = stessa ferrata'. La prossimità al punto turistico, nome uguale da solo, grado uguale, stesso rifugio, stessa foto, GPX tour vicino e ruolo in una relation NON bastano al sameAs.

### C. Acceptance gate con evidenze verificabili

- AUTO-ACCEPT solo per identità esatta nella stessa famiglia documentale (ID provider/alias URL canonico), membership OSM identificata con ID esatti come relazione tra oggetti **non necessariamente identità ferrata**, e rinvii espliciti di fonte con geografia non contraddittoria.
- CROSS-SOURCE ACCEPT: richiedere due riscontri distinti di identità non nominali, tra cui un luogo/way fisico congruente e riferimento esplicito a quella specifica ferrata; mai confermare perché due fonti derivate ripetono lo stesso OSM ID. Decisione e ragioni versionate. Review umana obbligatoria per collisioni, sostanziale ambiguità, classificazione discordante, scissioni/fusioni.
- G0 source-only: anche senza match o geografia. Un record senza coordinate non crea pin fittizi.
- G1: fonte+identità riconciliata+posizione affidabile con geoRole esplicito e slug unico; eventuale linea OSM può restare source-only.
- G2: qualità editorial specifica, fatti tecnici realmente disponibili, riferimenti attribuiti, geografia appropriata, relazioni verificate e QA SEO. Non richiedere un GPX tecnico se la Bibbia consente dossier documentale basato su riferimento geografico ufficiale (17 G2 attuali).
- G3: dati operativi verificati e datati, review più profonda; non sinonimo di sicurezza.
- Se ambiguo -> quarantena con cause e nextEvidenceNeeded, non drop irreversibile né pubblicazione SEO.

Casi regressione obbligatori:
- Ra Gusela: atto 2022 di riclassificazione a sentiero attrezzato prevale come fatto storico datato, senza assumere il quadro attuale 2026.
- Ferrari alla Bujela e Ra Pegna: UNA voce amministrativa, DUE documenti turistici, identità fisiche da determinare; no merge automatico.
- Sottotenente Mario Fusetti: comune amministrativo Livinallongo del Col di Lana, non Cortina per posizione della pagina.
- Due tour Fausto Susatti e due Oskar Schuster: varianti documentali non duplicano la ferrata.
- Ferrata dell'Amicizia: start Riva è partenza tour e non posizione tecnica dell'attacco.
- Relation con sentieri ordinari: way non tecnico NON diventa linea ferrata.

## 5. Mappa: tre overlay distinti, non routing mascherato

1. **Ferrate canoniche G1/G2**: punto affidabile con etichetta del ruolo ('riferimento del tour' vs posizione tratta dalla ferrata). Pin/carte con un'unica voce per identità.
2. **Linee fisiche OSM di fonte**: layer selezionabile tratto tecnico mappato, colore e legenda 'mappatura OSM, potrebbe essere incompleta'; multi-componenti conservati; nessuna continuità interpolata, niente frecce GPS/GPX navigabile per default. ODbL e source version.
3. **Segnalazioni sorgenti G0 georeferenziate**: overlay opzionale distinto, non da confondere con la ferrata canonica; marker solo per coordinate realmente disponibili e ruolo attendibile. I 249 articoli senza posizione sono in lista documentale, NON forzati in mappa.

Per confronto GPX ufficiale in staging consentito solo come analisi d'identità quando diritti e corrispondenza fonte sono verificati; non pubblicare geometrie del giro senza licenza. Per la mappa/derivati da OSM verificare attribuzione ODbL, obblighi sul database derivato e distinguere l'insieme geodata dagli altri database editoriali.

Usare MapLibre/AlpineAtlasMap e overlay GeoJSON già esistenti, con caricamento per bounding box/zoom, cluster dei punti e semplificazione controllata dei tratti inattivi; selezione pin evidenzia la sola ferrata e i soli layer pertinenti. L'origine dei metri di distanza deve essere chiara: 'lunghezza GIS dei segmenti OSM rilevati' ≠ 'sviluppo totale attrezzato' ≠ 'distanza del tour'.

## 6. UI: mostrare TUTTO senza falsificare schede

Un'unica esplorazione /ferrate/ con filtro stato:
- Ferrate documentate G2 (schede complete pubbliche e indicizzabili);
- Ferrate identificate G1 in arricchimento (dettagli essenziali noindex dove consentito);
- Segnalazioni georeferenziate G0 'da verificare' (censimento, non 1 pin per way);
- Documenti di fonte senza posizione (249 articoli, legal history, Cortina; noindex/follow).

Filtri: regione, provincia/comune, gruppo montuoso, ferrata/sentiero attrezzato, grado originale (faceting per scala, senza conversione), quota se attestata, stato documentazione, geometria OSM disponibile, fonte e dati effettivamente disponibili. Nessuna card vuota o grado dedotto.

Scheda canonica nel DetailLayout 42/58 desktop, mobile hero -> metriche -> mappa -> sezioni:
1. Hero, tipo e nome/alias, sommario, avvisi datati, difficoltà nella scala originale.
2. Icone/metriche a gruppi SEPARATI: ferrata tecnica (grado, sviluppo, dislivello, attacchi quando noti) e giro completo (km, tempo, ascesa).
3. Descrizione specifica e caratteristiche; fonte e originalità.
4. Mappa con legenda reale, tratti fisici espliciti e ruolo della coordinata.
5. Avvicinamento e rientro, testo con fonti; geometrie solo se identificate e autorizzate.
6. Rifugi/bivacchi, cime, passi, paesi e sentieri: linked by targetAtlasId + role/evidence; vicino geografico distinto da raggiungibile.
7. Varianti/tour documentali della stessa ferrata, altre ferrate vicine (distanza in linea d'aria esplicita), sorgenti e cronologia.
8. Sicurezza e stato SOLO da fonte operativa attuale, checkedAt e collegamento alla fonte.

Pagina fonte G0 continua a usare lo stesso DetailLayout in modalità documento noindex; nessuna propria nuova identità geografica fittizia. Se source_document accettato, mostra link alla scheda canonica. Se una ferrata è presentata in più fonti, una sola scheda principale e tutti i riferimenti secondari.

Rifugi e cime devono avere backlink alla ferrata SOLO quando edge di identità/ruolo verificato; nessuna frase 'raggiungibile dal rifugio' da una semplice citazione del nome.

## 7. Sequenza di delivery in batch verificabili

**Batch 0 — Baseline e test di non regressione:** congelare checksums e count fonte; definire schema di sourceClaims/crosswalk e golden cases; verificare che 17 G2 + 26 fonti Cortina + 249 VieFerrate + 1.292 OSM restino recuperabili. Output: manifest e report iniziale, nessun cambio UI.

**Batch 1 — Universal reconciler nazionale:** ingest snapshot già esistenti, normalizzazione nativa da fonti, alias multilingue, OSM membership, estrattore candidati, blocking per area, detection duplicati, negative matches, review. Output: identity-review e coverage-report nazionali. Non creare scraper specifici per singola ferrata.

**Batch 2 — Geometry reconciliation:** recuperare/decodificare linee reali dal SQLite OpenClimbing già scaricato (o primario OSM per eccezioni), collegarle per ID di way e node reali, segmentarle senza snap, isolare tratti ferrata dagli altri way della relation, controllare ODbL. Output: geometry-review, asset GeoJSON G0 etichettato; zero GPX ufficiali re-pubblicati.

**Batch 3 — Facts enrichment:** ampliare il parser unificato VieFerrate per tempi, dislivello, sviluppo, quota, numeri di sentiero e nomi rifugi SOLO se leggibili in forma strutturata con unità e ruolo corretto; non conservare sezioni narrative. Riutilizzare registri Cortina, Val Gardena, Garda Trentino, SAT/PAT, Veneto ed eventuali dati licenziati. Audit per fonte: parse success/unknown/conflicts. Output claims-review e matrice di provenienza.

**Batch 4 — Identità + links atlas:** promuovere G1 documentate in un merge deterministico, con review per collisioni e identificativi non univoci; associare Atlas IDs esistenti, confermare edges typed (located_in vs near vs mentioned_at vs accessible_from). Output crosswalk accettate, audit rejected/blocked e nuove entità G1. Nessuna creazione automatica di rifugi.

**Batch 5 — Pubblicazione e UI:** mantenere i 17 G2; estendere in modo retrocompatibile scripts/assemble_ferrata_dossiers_v1.py, src/lib/ferrataRelease.ts, src/components/FerrataPage.tsx, AlpineAtlasMap overlay e scripts/ferrata_seo_v1.mjs, il quale oggi accetta SOLO Val Gardena/VisitTrentino e vieta geometryVerified=true. Aggiungere provider agnostic provenance gate, vista universale delle fonti noindex, responsive mobile e overlay geometrico non navigabile. Il rilascio G2 deve accettare fonti verificabili nuove mantenendo i gate e la copertura attuale.

**Batch 6 — QA, release atomica e refresh:** Python unittest per matching/misure/geo/diritti, TS/Vitest UI, SEO/sitemap/robots, Playwright mobile/desktop, 17 regression dossiers, URL alias; azionare pipeline esistente di export settimanale OSM, senza duplicate download né nuovi cron su fonti non validate. Publish fail-closed con report di diff e rollback su perdita di dati, collisioni o massificazione G2 ingiustificata.

Ogni batch procede solo se output e test precedenti sono validati. Gli importer CAI, trekking, rifugi e climbing restano indipendenti e in funzione; evitare conflitti su main con PR ordinate.

## 8. Metriche obbligatorie e criteri di completamento

La dashboard QA mostra sempre:
- recordsPerSource, distinctSourceIds, articlesFetched/Unavailable, OSM ways/relations/nodes, sourceSnapshotSha;
- candidateMatches, acceptedSameAs, negativeMatches, ambiguousCases, manualReviewPending, missingGeo, conflictByFact, sameAsCrossSource;
- canonicalFerratasG0/G1/G2, equippedTrailsG0/G1/G2, technicalSegmentsLinked, tourVariantsLinked, standaloneSourceDocuments;
- geoPointsByRole, mappedTechnicalWays, disconnectedPhysicalComponents, mapSourceOnly, publicNavigableGPX (deve restare 0 finché non autorizzato);
- verifiedAtlasRelationByType; near is not accessible_from;
- newPagesSEO, noindexDocuments, orphanSlugs, aliasRedirects, removalDiff;
- text/media licence accepted/pending; closures/status with timestamps.

**Definizione di catalogo completo:** 100% delle fonti acquisite con provenance, ogni record collegato a un'entità oppure classificato esplicitamente come candidato non risolto/duplicato documentale/segmento/fonte orfana, nessun record silenziosamente scartato, tutte le identità verificabili visibili, dati assenti segnati null, mappa senza punti fittizi. Non promettere che il 100% delle ferrate italiane esistenti sia noto o che tutti i 249 articoli diventino G2.

## 9. Test di accettazione end-to-end

- La stessa via con tre fonti e quattro way produce UNA entità, più quattro segmenti e tre sourceRecord; una relation composta non moltiplica i dossier.
- La stessa guida con due varianti produce due tour_variant e UNA ferrata.
- Il match omonimo in due vallate è bloccato e reso visibile in review.
- Nessun G0 senza posizione ha un marker o una URL canonica SEO.
- Grado OSM 3 non diventa automaticamente C; classificazione T6 o EEA non diventa grado ferrata A–F.
- Misura 4,8 km del giro ufficiale non compare mai come 'sviluppo tecnico'; lunghezza GIS di un tratto non equivale a metri di cavo.
- Relation contenente due way sentiero e una way ferrata mostra solo la way ferrata nel layer tecnico.
- Ra Gusela, Bujela/Ra Pegna, Fusetti e due varianti Fausto Susatti superano test specifici.
- MapLibre mobile e desktop evidenziano la stessa entità canonica e link bidirezionali solo a entity ID verificati.
- Tutte le 17 pagine G2 precedenti, gli alias, sitemap e i 26 documenti Cortina restano funzionanti; nessun salto G0->G2 per sola presenza in fonte.
