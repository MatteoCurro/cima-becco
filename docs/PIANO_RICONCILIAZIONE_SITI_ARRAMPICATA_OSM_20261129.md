# Cima Becco — piano canonico dei siti di arrampicata da OSM Italia

**Data:** 29/11/2026 · **Stato:** proposta tecnica G0, non implementata né pubblicata.  
**Fonti vincolanti:** `AGENTS.md`, Bibbia `docs/MODELLO_METADATI_E_LAYOUT.md` §§1, 13–18, 30–32, PBF Geofabrik Italia e precedente audit della PR #188. Prima di implementare un nuovo `kind` canonico, aggiornare nella Bibbia la tassonomia sito/falesia/settore e i quality gate; nessuna migrazione della UI o cancellazione in questo documento.

## 1. Risposta al problema editoriale

L'utente cerca soprattutto il **sito di arrampicata** nel suo senso d'uso, p.es. Rocca Pendice, non il singolo elemento OSM `climbing=crag` che può descrivere una parete o un settore.

**Gerarchia target:**

- **Distretto/area geografica**: valle, comune o grande area; potenzialmente più siti distanti, NON coincide con un "sito a 400 m".
- **Sito di arrampicata** (`climbing_site`): aggregazione cercabile dotata di identità e nome documentati; comprende uno o più settori e le relative vie. Può anche comprendere più pareti.
- **Falesia/parete** (`climbing_wall`): unità fisica, opzionale quando le fonti non distinguono una parete dai settori.
- **Settore** (`climbing_sector`): sottoinsieme locale nominato/documentato; se non esiste un settore verificato, le vie si collegano al sito/falesia, senza inventare un "Settore principale".
- **Via** (`climbing_route`): identità individuale, indipendente dal modo in cui OSM la rappresenta; punto `route_bottom`, way `route`, eventuale marker `route_top` e singoli tiri espliciti sono **osservazioni**, non necessariamente vie distinte.
- **Boulder**: mantenere `boulder_area`/`boulder`/`problem` separati da pareti sportive; eventuale complesso misto richiede evidenza esplicita.

Un solo sito può includere più `crag` OSM; viceversa un `climbing=area` OSM può rappresentare una zona molto più ampia di un sito e deve mantenere la sua semantica originale.

## 2. Dati effettivamente disponibili e limiti

| Sorgente | Stato misurato |
| --- | --- |
| Inventario OpenClimbing derivato OSM | 6.421 osservazioni: 67 area, 3.139 crag, 3.197 route, 18 route_top |
| Indice SQLite nazionale v1 | 6.330/6.421 ID OSM esatti ritrovati; 91 assenti dall'indice (non necessariamente dal PBF) |
| Rappresentazione delle 3.119 route ritrovate | 2.774 climbing=route_bottom; 344 climbing=route; 1 climbing=abseil_route |
| Altre crag indicizzate genericamente | 1.669 come climbing_site_unclassified |
| Vie prive di padre `crag` esplicito nell'inventario | 559, comprese 52 con sola area: nessun genitore aggiuntivo trovato nel confronto v1 |
| OpenBeta indipendente | 64 record di via in Italia, ID UUID e informazioni tecniche; nessun padre verificato dall'export Parquet |
| Geofabrik PBF Italia | Snapshot immutabile e indice OSM nazionale con geometria way, member roles e RTree |

Non sono ancora noti i **totali di siti unici**: né 300 né 3.139 sono numeri canonici. I repertori Falesia.it e crag.guide danno un benchmark di grandezza (categorie non perfettamente omogenee), non il target da forzare. Una falesia/settore senza grado o senza nome resta nel censimento.

## 3. Mappatura normalizzata dei tag

| Tag/oggetto fonte | Classe normalizzata | Azione |
| --- | --- | --- |
| `type=site` + `site=climbing`, con nome e membership | `source_climbing_site_relation` | Candidato madre con membership ordinata e ruoli originali |
| `climbing=area` | `source_area` | Potenziale distretto, contenitore o sito se scala/contesto lo consentono |
| `climbing=crag` | `source_crag` | Parete, crag o settore: decidere dopo gerarchia e nomenclatura |
| `sport=climbing` soltanto | `source_climbing_unclassified` | Indizio, mai sito certo senza altra evidenza |
| `natural=cliff` | `source_cliff` | Solo geometria fisica, mai prova di itinerario |
| `climbing=route_bottom` | `source_route_start` | Potenziale rappresentazione puntuale di una via |
| `climbing=route` | `source_route_line_or_point` | Via geometrica/documentale |
| `climbing=route_top` | `source_route_top` | Marker tecnico, NON nuova via |
| `climbing=abseil_route` | `source_abseil` | Distinto da una via normale |
| `climbing:grade:*`, `length`, `climbing:length`, `climbing:pitches` | `reported_grade/length/pitches` | Attributo con scala, valore originale, fonte; null se non noto |
| `name`, `name:it`, `alt_name`, `ref` | `source_labels` | Alias documentati; non scambiare nome via/settore con nome sito |
| `website`, `wikidata`, `wikipedia`, URL source | `source_external_ids` | Riconciliazione con identità, non licenza di copia dei contenuti |

**Nota importante:** `route_bottom` e `route` che descrivono la stessa via non vanno sommati automaticamente. La prova forte è una relazione/ID fonte esplicito; nome+grado+prossimità danno solo possibile duplicato, da verificare. Conservarli entrambi nello strato sorgente.

## 4. Metodo adottato: cluster adattivo guidato dai siti, senza raggio fisso

**Decisione del 29/11/2026:** il precedente raggio di 400m era un'ipotesi di esplorazione e non va introdotto come confine costante. L'utente cerca il **sito di arrampicata**: preferire ancore e gerarchie OSM, poi identificare la discontinuità spaziale effettiva tra gruppi di pareti e settori.

### 4.1 Oggetti di clustering, pesi e ancoraggi

1. Estrarre dal PBF nazionale gli oggetti `type=site + site=climbing`, `climbing=area`, `climbing=crag` e altri contenitori documentati, compresi parent/member originali e geometrie. L'indice v1 seleziona solo alcune relation: gli OSM site senza `climbing=*`/`sport=climbing` possono ancora mancare. Verificare numericamente.
2. Usare per la segmentazione soltanto le **pareti/crag/settori** come unità spaziali, ciascuna **una sola volta**, con posizione basata sulla geometria OSM quando possibile. Le 3.197 vie e i loro marker sono child e NON entrano nell'algoritmo di densità: 300 attacchi non equivalgono a 300 siti.
3. Priorità a un *site seed* con nome verificabile: relation OSM madre; crag con nome di sito; identificativo/gerarchia esterna confermati. Un `climbing=crag` OSM può essere un settore, non è automaticamente una falesia madre. Nomi generici come 'Settore A' non danno un nome al sito.
4. Relation documentali con membri espliciti formano **must-link** per la gerarchia di fonte, quando la scala del parent è davvero un sito; una grande `climbing=area` può essere un distretto e non impone la fusione di tutti i crag. Ancore indipendenti incompatibili sono **cannot-link** fino a prova contraria.

### 4.2 Come trovare i confini naturali

5. Creare un grafo di **vicini geografici** (KNN mediante RTree/BallTree e geodistanza metrica); conservare distanza reale fra geometrie quando disponibile, non solo fra centroidi. L'ampiezza di ricerca tecnica per trovare candidati non è la soglia semantica di appartenenza.
6. Calcolare per ogni parete/settore le distanze ai vicini e una scala locale robusta, distinguendo regioni dense e punti isolati. Elaborare gerarchie a densità variabile con **OPTICS** (reachability e tagli sulle discontinuità) o **HDBSCAN** (gerarchia e mutual reachability MST); nessun epsilon nazionale fisso. Confrontare le due formulazioni sul campione reale, non fissare in anticipo quella vincente.
7. Individuare **gap salienti**: un collegamento tra due sottogruppi è sospetto quando è molto più lungo dei collegamenti interni *di entrambi* e non esistono parent espliciti che li uniscano. Non basta che ogni punto abbia un vicino: impedire il single-link chaining di una sequenza di pareti per chilometri.
8. Per ogni cluster naturale, valutare appartenenza ad ancore di sito, omogeneità di toponimi e parent documentali, dispersione massima, barriere/versanti con geometria disponibile e conflitti fra nomi. Un cluster spaziale **non è ancora un sito canonico**; gli anchor espliciti possono motivare un'estensione maggiore del gap locale.
9. I crag isolati non vengono scartati come rumore: un singolo crag può essere un sito valido. Un elemento vicino a due ancore differenti genera ambiguità/review; la distanza più corta non decide da sola.

### 4.3 Esempio e quality gate

Quattro settori separati tra loro da 30, 70 e 120m, con il successivo gruppo a 900m: il salto netto suggerisce due siti. Se i due gruppi fossero collegati da una relation documentale che rappresenta *davvero* un solo sito, prevale l'evidenza di fonte; se l'area è un vasto distretto, restano siti diversi figli dello stesso distretto.

- Dry-run G0: numero di `climbing_site` candidati, singleton, gruppi a parent esplicito, gruppi solo spaziali, cluster multi-anchor, punti ambiguamente vicini a due siti, distribuzione gap intra/inter, max span e percentuale di crag assegnati senza invenzioni.
- Sensibilità: confrontare min_samples/xi (OPTICS), min_cluster_size/min_samples (HDBSCAN), K del grafo e differenze di geometria. **Non** confrontare raggio 150/250/400/600 come selettore automatico del sito; questi numeri possono soltanto aiutare a interpretare i risultati.
- Quality gate: stesso algoritmo+snapshot produce stesso esito; tutte le 6.421 source observations conservate; sito canonico solo con nome e motivazione; 20–30 casi di controllo con siti contigui, multi-settore e singleton; nessun merge per sola vicinanza e nessun G1/G2 non verificato.

**Riferimenti metodi:** https://scikit-learn.org/stable/modules/generated/sklearn.cluster.OPTICS.html ; https://scikit-learn.org/stable/modules/generated/sklearn.cluster.HDBSCAN.html ; https://wiki.openstreetmap.org/wiki/Tag:climbing%3Dcrag .

## 5. Schema dati — separare source facts dalla verità editoriale

Evita una nuova duplicazione di importer, UI o storage PBF:

1. `osm_source_objects(osm_type, osm_id, tags_json, geom, snapshot_sha, provenance)`: database nazionale già disponibile, **immutabile**.
2. `climbing_source_items(source_provider, source_id, source_kind, name, point, geom_ref, reported_facts_json)`: proiezione minima climbing per matching; un `source_item` può rappresentare marker o settore.
3. `climbing_source_edges(parent_source_key, child_source_key, relation_id, member_role, evidence_kind)`: membership esplicita e reversibile, distinta dai match inferiti.
4. `climbing_site_candidates(candidate_key, anchor_source_key, medoid, nearest_gap_m, local_density_scale, span_max_m, evidence, score, status)`: **proposte** da analisi spaziale/nome; niente URL indicizzabili.
5. `climbing_entities(canonical_id, kind, name, aliases, anchor_geometry, quality, slug, version)`: siti, pareti, settori, vie. `canonical_id` da registro persistente, **mai** hash dei membri perché cambierebbe alla prossima importazione.
6. `climbing_entity_members(source_key, canonical_id, role, match_method, confidence, evidence, reviewed_at)`: crosswalk fonte→entità e storia spostamenti; **un source item** può essere contenuto in un sito attraverso il proprio settore, ma una via canonica ha un solo parent gerarchico primario.
7. `climbing_canonical_edges(parent_canonical_id, child_canonical_id, relation_type, evidence, reviewed_at)`: `contains`, `part_of` e `near` rigorosamente distinti; `near` non implica `contains`.
8. `climbing_review_queue(record_id, candidate_ids, reasons, source_snapshot)`: conflitti, nomi madre non documentati, sovrapposizioni, duplicati sospetti, marker senza geometria.
9. `climbing_publication_manifest(version, source_sha, schema_version, counts, aliases, rollback_ref)`: pubblicazione atomica, salvando URL e alias precedenti.

Per implementazione, NON creare un nuovo servizio live: usare un derivato SQLite source-only dall'indice nazionale in GitHub Releases/runner; pipeline deterministica Python; output JSON shard pubblicati solo via gate. Una sorgente OSM/OpenClimbing va contato UNA volta.

## 6. Regole del motore di riconciliazione

**Passo 1 — normalizzare e identificare**: classificare tutti i 6.421 record senza eliminarne alcuno; correggere prima lo schema v2 dei marker; conservare 91 non indicizzati come source G0, non perderli.

**Passo 2 — edge espliciti**: OSM relation members + parentId export + gerarchie esterne documentate; i 2.638 route→crag già espliciti sono il punto di partenza. Se un crag contiene un crag figlio, verificare quale livello è settore.

**Passo 3 — proposte di sito**: trovare ancore nominate e relation madre; usare RTree/KNN + gerarchie OPTICS/HDBSCAN per distinguere gruppi a densità variabile e tagliare solo i gap territoriali motivati; preservare "Settore X" come settore, non sito.

**Passo 4 — fondere solo quando motivato**: relation di sito esplicita e scala corretta => relazione forte; toponimo comune e cluster naturale => candidato ad alta confidenza; solo algoritmo geografico => candidato G0, mai unione irreversibile. Nomi molto vicini ma diversi e senza parent => doppio sito o review.

**Passo 5 — vie**: assorbire le vie solo attraverso parent crag/settore validato; per vie orfane, distanza fino alla **geometria della parete** o attacco entro il footprint del sito e nome/grade/ID per review; mantenere campo `siteCandidateId` separato da `siteId` verificato. Nessun grado, numero spit, sosta o pitch inventato.

**Passo 6 — nomenclatura**: preferire nome di relation site madre → nome madre esplicito di catalogo affidabile → nome di crag/falesia confermato, con alias. Se il gruppo ha solo settori denominati e non un toponimo comune dimostrabile, **nome madre null** e stato G0, non creare "Falesia di X" artificiale. Per mostrare la mappa basta un'etichetta temporanea non-SEO.

**Passo 7 — dati esterni**: OpenBeta UUID e coordinate+nome per crosswalk route candidate (64 G0); indici di Falesia.it/crag.guide e fonti locali come validazione di nomi/organizzazione quando consentito, non prendere il solo totale come target né copiare contenuti protetti.

## 7. GitHub Actions: piccole iterazioni automatiche, stesso indice

- **Job iniziale unico**: correggere estrattore/classificatore nazionale v2 da snapshot PBF immutabile, con schema/test e release nuova. Non sovrascrivere v1 né scaricare ogni volta il PBF.
- **Job di prova rapido** `climbing-site-cluster-dryrun`: usare il derivato climbing + gli esistenti 6.421 record; confrontare OPTICS e HDBSCAN con sensibilità dei parametri e produrre report/GeoJSON G0, senza pubblicazione.
- **Job QA**: 20–30 siti campione: Rocca Pendice, vari settori di Arco, Lumignano, Finale Ligure, siti vicini ma distinti, sparse/orfani, punti e polilinee, boulder e multipitch. Verificare precisione degli accorpamenti e completezza delle vie.
- **Job nazionale**: vista la dimensione del subset climbing (migliaia, non milioni), matching nazionale completo è sostenibile anche in un solo Action; per arricchimenti esterni dividerlo in celle da ~20 km con bordo sovrapposto commisurato al massimo raggio di ricerca tecnico del KNN e riconciliazione dei candidati di confine, dedup e proprietà del lotto deterministica. Niente 5 falesie per volta.
- **Checkpoint**: input snapshot hash + versione regole + catalogo source hash + stato lotto; risultato idempotente. Solo lotti falliti/delta si riprocessano; consolidamento globale finale.
- **Gate**: \(N_{raw source ids}\) invariato; nessuna via duplicata, nessun collegamento attraverso gap incoerenti o cluster multi-anchor senza revisione, nessun sito chiamato da un settore in modo arbitrario, nessuna promozione G1/G2 solo per cluster, `noindex` per candidati.
- **Pubblicazione**: tenere rollback e alias URL, migrare gradualmente il consumer e solo allora eventualmente ritirare i JSON G0 ridondanti. La rete sentieri e le altre Actions non sono dipendenze di questo flusso.

## 8. Metriche di uscita (in ordine di utilità)

1. `canonicalSitesNamed`: quanti siti **nominati con fonte** e correttamente raggruppati.
2. `routesAssignedConfirmed / 3197` e `routesAssignedCandidate / 3197`: copertura reale e solo ipotetica.
3. `sectorsPerSite`, `uniqueRoutesPerSite`, `distinctSourceCragsPerSite`: **non** sommare le vie dichiarate sul crag con le vie individuali.
4. `nearbyDistinctSites` e `multiAnchorCandidateCount`: falsi accorpamenti potenziali, indipendentemente da un raggio fisso.
5. `unnamedSites`, `ambiguousNames`, `unlinkedRoutes`, `conflictingParents`: coda QA.
6. `sourceObjectsPreserved=6421` e `indexedExact=6330` sulla versione base: nessun calo silenzioso, comparazione per versione.
7. `geometryCoverage`, `originalGradeCoverage`, `externalCatalogMatchCount`: ricchezza reale, non conteggi cosmetici.

**Deliverable per l'utente:** un catalogo cercabile di **siti** con nome verificato, lista settori, vie uniche (nomi/gradi originali), e mappa della zona; sotto la superficie tutti gli ID e i fatti fonte rimangono auditabili e gli elementi non riconciliati non spariscono.

**Decisione:** prima dry-run del raggruppamento adattivo, poi verifica dei conflitti reali, infine eventuale promozione G1/G2. Zero cancellazioni in anticipo. I confini dei siti derivano da parent OSM, ancore nominali e discontinuità geografiche, non da un raggio costante.