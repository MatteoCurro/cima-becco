# Cima Becco — piano canonico dei siti di arrampicata da OSM Italia

**Data:** 29/11/2026 · **Stato:** proposta tecnica G0, non implementata né pubblicata.  
**Fonti vincolanti:** \`AGENTS.md\`, Bibbia \`docs/MODELLO_METADATI_E_LAYOUT.md\` §§1, 13–18, 30–32, PBF Geofabrik Italia e precedente audit della PR #188. Prima di implementare un nuovo \`kind\` canonico, aggiornare nella Bibbia la tassonomia sito/falesia/settore e i quality gate; nessuna migrazione della UI o cancellazione in questo documento.

## 1. Risposta al problema editoriale

L'utente cerca soprattutto il **sito di arrampicata** nel suo senso d'uso, p.es. Rocca Pendice, non il singolo elemento OSM \`climbing=crag\` che può descrivere una parete o un settore.

**Gerarchia target:**

- **Distretto/area geografica**: valle, comune o grande area; potenzialmente più siti distanti, NON coincide con un "sito a 400 m".
- **Sito di arrampicata** (\`climbing_site\`): aggregazione cercabile dotata di identità e nome documentati; comprende uno o più settori e le relative vie. Può anche comprendere più pareti.
- **Falesia/parete** (\`climbing_wall\`): unità fisica, opzionale quando le fonti non distinguono una parete dai settori.
- **Settore** (\`climbing_sector\`): sottoinsieme locale nominato/documentato; se non esiste un settore verificato, le vie si collegano al sito/falesia, senza inventare un "Settore principale".
- **Via** (\`climbing_route\`): identità individuale, indipendente dal modo in cui OSM la rappresenta; punto \`route_bottom\`, way \`route\`, eventuale marker \`route_top\` e singoli tiri espliciti sono **osservazioni**, non necessariamente vie distinte.
- **Boulder**: mantenere \`boulder_area\`/\`boulder\`/\`problem\` separati da pareti sportive; eventuale complesso misto richiede evidenza esplicita.

Un solo sito può includere più \`crag\` OSM; viceversa un \`climbing=area\` OSM può rappresentare una zona molto più ampia di un sito e deve mantenere la sua semantica originale.

## 2. Dati effettivamente disponibili e limiti

| Sorgente | Stato misurato |
| --- | --- |
| Inventario OpenClimbing derivato OSM | 6.421 osservazioni: 67 area, 3.139 crag, 3.197 route, 18 route_top |
| Indice SQLite nazionale v1 | 6.330/6.421 ID OSM esatti ritrovati; 91 assenti dall'indice (non necessariamente dal PBF) |
| Rappresentazione delle 3.119 route ritrovate | 2.774 climbing=route_bottom; 344 climbing=route; 1 climbing=abseil_route |
| Altre crag indicizzate genericamente | 1.669 come climbing_site_unclassified |
| Vie prive di padre \`crag\` esplicito nell'inventario | 559, comprese 52 con sola area: nessun genitore aggiuntivo trovato nel confronto v1 |
| OpenBeta indipendente | 64 record di via in Italia, ID UUID e informazioni tecniche; nessun padre verificato dall'export Parquet |
| Geofabrik PBF Italia | Snapshot immutabile e indice OSM nazionale con geometria way, member roles e RTree |

Non sono ancora noti i **totali di siti unici**: né 300 né 3.139 sono numeri canonici. I repertori Falesia.it e crag.guide danno un benchmark di grandezza (categorie non perfettamente omogenee), non il target da forzare. Una falesia/settore senza grado o senza nome resta nel censimento.

## 3. Mappatura normalizzata dei tag

| Tag/oggetto fonte | Classe normalizzata | Azione |
| --- | --- | --- |
| \`type=site\` + \`site=climbing\`, con nome e membership | \`source_climbing_site_relation\` | Candidato madre con membership ordinata e ruoli originali |
| \`climbing=area\` | \`source_area\` | Potenziale distretto, contenitore o sito se scala/contesto lo consentono |
| \`climbing=crag\` | \`source_crag\` | Parete, crag o settore: decidere dopo gerarchia e nomenclatura |
| \`sport=climbing\` soltanto | \`source_climbing_unclassified\` | Indizio, mai sito certo senza altra evidenza |
| \`natural=cliff\` | \`source_cliff\` | Solo geometria fisica, mai prova di itinerario |
| \`climbing=route_bottom\` | \`source_route_start\` | Potenziale rappresentazione puntuale di una via |
| \`climbing=route\` | \`source_route_line_or_point\` | Via geometrica/documentale |
| \`climbing=route_top\` | \`source_route_top\` | Marker tecnico, NON nuova via |
| \`climbing=abseil_route\` | \`source_abseil\` | Distinto da una via normale |
| \`climbing:grade:*\`, \`length\`, \`climbing:length\`, \`climbing:pitches\` | \`reported_grade/length/pitches\` | Attributo con scala, valore originale, fonte; null se non noto |
| \`name\`, \`name:it\`, \`alt_name\`, \`ref\` | \`source_labels\` | Alias documentati; non scambiare nome via/settore con nome sito |
| \`website\`, \`wikidata\`, \`wikipedia\`, URL source | \`source_external_ids\` | Riconciliazione con identità, non licenza di copia dei contenuti |

**Nota importante:** \`route_bottom\` e \`route\` che descrivono la stessa via non vanno sommati automaticamente. La prova forte è una relazione/ID fonte esplicito; nome+grado+prossimità danno solo possibile duplicato, da verificare. Conservarli entrambi nello strato sorgente.

## 4. Il raggio dei 400 metri come ipotesi di aggregazione

L'unità di calcolo è il **punto rappresentativo di crag/settore**, non ciascun punto delle vie. I 300 attacchi di altrettante vie non devono pesare 300 volte nella posizione del sito.

- **A — ancoraggio forte**: relazione OSM site/area con membri originali; catalogo esterno con ID e gerarchia madre confermata. Raggruppare anche oltre 400 m **solo** quando l'area identificata dalla fonte è realmente un unico sito; le grandi aree restano distretti.
- **B — sito candidato con nome**: crag/settori entro **400 m dal medoid/ancora del candidato**, con nome comune documentato, stessa area esplicita o toponimo confrontabile, senza conflitti. Preservare i settori distinti e collegare le vie per i loro parent esatti.
- **C — sito candidato geografico**: crag/settori entro **400 m** ma senza nome madre; suggerire raggruppamento **G0 noindex**, non etichettarlo con un nome inventato, non fonderlo irrevocabilmente.
- **D — ambiguità geografica**: nomi di falesia diversi nel raggio, diverso versante/parete, separazione per valle, dati esterni discordanti o cluster con estensione anomala => **review**.

**Vietato il concatenamento illimitato**: A entro 400m di B e B entro 400m di C NON significa che A e C siano lo stesso sito. Non usare DBSCAN a 400m come unico operatore di identità: può creare cluster lunghi chilometri. Scegliere un'ancora stabile, calcolare raggio massimo e \`max_span_m\`; unione automatica soltanto quando l'intero candidato rientra nella geometria consentita o una gerarchia esplicita giustifica l'estensione. Misurare anche la distribuzione delle distanze **reali verso parete/way**, non solo il centroide di una way lunga.

**Parametri di calibrazione (ipotesi, non verità):** generare dry-run paralleli a 150, 250, 400 e 600 m; scegliere 400 m come default solo se i casi di regressione mostrano precisione accettabile. La quota, esposizione, continuità di una \`natural=cliff\` e il comune sono indizi secondari; un dislivello o comune diverso non dimostrano da soli identità diversa.

## 5. Schema dati — separare source facts dalla verità editoriale

Evita una nuova duplicazione di importer, UI o storage PBF:

1. \`osm_source_objects(osm_type, osm_id, tags_json, geom, snapshot_sha, provenance)\`: database nazionale già disponibile, **immutabile**.
2. \`climbing_source_items(source_provider, source_id, source_kind, name, point, geom_ref, reported_facts_json)\`: proiezione minima climbing per matching; un \`source_item\` può rappresentare marker o settore.
3. \`climbing_source_edges(parent_source_key, child_source_key, relation_id, member_role, evidence_kind)\`: membership esplicita e reversibile, distinta dai match inferiti.
4. \`climbing_site_candidates(candidate_key, anchor_source_key, medoid, radius_max_m, span_max_m, evidence, score, status)\`: **proposte** da analisi spaziale/nome; niente URL indicizzabili.
5. \`climbing_entities(canonical_id, kind, name, aliases, anchor_geometry, quality, slug, version)\`: siti, pareti, settori, vie. \`canonical_id\` da registro persistente, **mai** hash dei membri perché cambierebbe alla prossima importazione.
6. \`climbing_entity_members(source_key, canonical_id, role, match_method, confidence, evidence, reviewed_at)\`: crosswalk fonte→entità e storia spostamenti; **un source item** può essere contenuto in un sito attraverso il proprio settore, ma una via canonica ha un solo parent gerarchico primario.
7. \`climbing_canonical_edges(parent_canonical_id, child_canonical_id, relation_type, evidence, reviewed_at)\`: \`contains\`, \`part_of\` e \`near\` rigorosamente distinti; \`near\` non implica \`contains\`.
8. \`climbing_review_queue(record_id, candidate_ids, reasons, source_snapshot)\`: conflitti, nomi madre non documentati, sovrapposizioni, duplicati sospetti, marker senza geometria.
9. \`climbing_publication_manifest(version, source_sha, schema_version, counts, aliases, rollback_ref)\`: pubblicazione atomica, salvando URL e alias precedenti.

Per implementazione, NON creare un nuovo servizio live: usare un derivato SQLite source-only dall'indice nazionale in GitHub Releases/runner; pipeline deterministica Python; output JSON shard pubblicati solo via gate. Una sorgente OSM/OpenClimbing va contato UNA volta.

## 6. Regole del motore di riconciliazione

**Passo 1 — normalizzare e identificare**: classificare tutti i 6.421 record senza eliminarne alcuno; correggere prima lo schema v2 dei marker; conservare 91 non indicizzati come source G0, non perderli.

**Passo 2 — edge espliciti**: OSM relation members + parentId export + gerarchie esterne documentate; i 2.638 route→crag già espliciti sono il punto di partenza. Se un crag contiene un crag figlio, verificare quale livello è settore.

**Passo 3 — proposte di sito**: trovare ancore nominate; query RTree per i crag/settori entro 400m; generare gruppi prioritari per stessa madre e nomi compatibili; preservare locali "Settore X" come settore, non sito.

**Passo 4 — fondere solo quando motivato**: site relation esplicita o classificazione di fonte affidabile => autoconsolidamento; nome comune + distanza + coerenza dei sottoelementi => candidato ad alta confidenza; sola distanza => candidato G0, non unione irreversibile. Nomi molto vicini ma diversi e senza parent => doppio sito o review.

**Passo 5 — vie**: assorbire le vie solo attraverso parent crag/settore validato; per vie orfane, distanza fino alla **geometria della parete** o attacco entro il footprint del sito e nome/grade/ID per review; mantenere campo \`siteCandidateId\` separato da \`siteId\` verificato. Nessun grado, numero spit, sosta o pitch inventato.

**Passo 6 — nomenclatura**: preferire nome di relation site madre → nome madre esplicito di catalogo affidabile → nome di crag/falesia confermato, con alias. Se il gruppo ha solo settori denominati e non un toponimo comune dimostrabile, **nome madre null** e stato G0, non creare "Falesia di X" artificiale. Per mostrare la mappa basta un'etichetta temporanea non-SEO.

**Passo 7 — dati esterni**: OpenBeta UUID e coordinate+nome per crosswalk route candidate (64 G0); indici di Falesia.it/crag.guide e fonti locali come validazione di nomi/organizzazione quando consentito, non prendere il solo totale come target né copiare contenuti protetti.

## 7. GitHub Actions: piccole iterazioni automatiche, stesso indice

- **Job iniziale unico**: correggere estrattore/classificatore nazionale v2 da snapshot PBF immutabile, con schema/test e release nuova. Non sovrascrivere v1 né scaricare ogni volta il PBF.
- **Job di prova rapido** \`climbing-site-cluster-dryrun\`: usare il derivato climbing + esistenti 6.421 records; eseguire raggio 150/250/400/600 e produrre report e geojson G0, nessuna pubblicazione.
- **Job QA**: 20–30 siti campione: Rocca Pendice, vari settori di Arco, Lumignano, Finale Ligure, siti vicini ma distinti, sparse/orfani, punti e polilinee, boulder e multipitch. Verificare precisione degli accorpamenti e completezza delle vie.
- **Job nazionale**: vista la dimensione del subset climbing (migliaia, non milioni), matching nazionale completo è sostenibile anche in un solo Action; per arricchimenti esterni dividerlo in celle da ~20 km con bordo sovrapposto >= 400m, dedup e proprietà del lotto deterministica. Niente 5 falesie per volta.
- **Checkpoint**: input snapshot hash + versione regole + catalogo source hash + stato lotto; risultato idempotente. Solo lotti falliti/delta si riprocessano; consolidamento globale finale.
- **Gate**: \(N_{raw source ids}\) invariato; nessuna via duplicata, nessun gruppo oltre raggio senza motivo esplicito, nessun sito chiamato da un settore in modo arbitrario, nessuna promozione G1/G2 solo per cluster, \`noindex\` per candidati.
- **Pubblicazione**: tenere rollback e alias URL, migrare gradualmente il consumer e solo allora eventualmente ritirare i JSON G0 ridondanti. La rete sentieri e le altre Actions non sono dipendenze di questo flusso.

## 8. Metriche di uscita (in ordine di utilità)

1. \`canonicalSitesNamed\`: quanti siti **nominati con fonte** e correttamente raggruppati.
2. \`routesAssignedConfirmed / 3197\` e \`routesAssignedCandidate / 3197\`: copertura reale e solo ipotetica.
3. \`sectorsPerSite\`, \`uniqueRoutesPerSite\`, \`distinctSourceCragsPerSite\`: **non** sommare le vie dichiarate sul crag con le vie individuali.
4. \`multipleSitesIn400m\`: falsi accorpamenti potenziali.
5. \`unnamedSites\`, \`ambiguousNames\`, \`unlinkedRoutes\`, \`conflictingParents\`: coda QA.
6. \`sourceObjectsPreserved=6421\` e \`indexedExact=6330\` sulla versione base: nessun calo silenzioso, comparazione per versione.
7. \`geometryCoverage\`, \`originalGradeCoverage\`, \`externalCatalogMatchCount\`: ricchezza reale, non conteggi cosmetici.

**Deliverable per l'utente:** un catalogo cercabile di **siti** con nome verificato, lista settori, vie uniche (nomi/gradi originali), e mappa della zona; sotto la superficie tutti gli ID e i fatti fonte rimangono auditabili e gli elementi non riconciliati non spariscono.

**Decisione:** prima dry-run, poi revisione automatici/manuali di conflitti reali, poi G1/G2. Zero cancellazioni in anticipo. La distanza di 400m è una regola di aggregazione candidata, non una prova assoluta di identità.