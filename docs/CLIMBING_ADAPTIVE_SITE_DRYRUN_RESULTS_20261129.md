# Esito reale — primo dry-run nazionale siti di arrampicata (29/11/2026)

**GitHub Action verde:** https://github.com/MatteoCurro/cima-becco/actions/runs/46278002581  
**Artifact completo:** https://github.com/MatteoCurro/cima-becco/actions/runs/46278002581/artifacts/15316489401 (report JSON + GeoJSON, retention 14 giorni).  
**Codice:** `scripts/climbing_adaptive_site_candidates_g0_v1.py` e test `tests/test_climbing_adaptive_site_candidates_g0_v1.py` (7 test superati).  
**Provenienza:** inventario sorgente OpenClimbing/OSM (6.421 ID), indice nazionale SQLite G0 release `geofabrik-italy-index-g0-20261129`, file e checksum verificati dall'Action. Non ha rielaborato il PBF e non ha modificato il sito.

## Numeri misurati (nessuna estrapolazione)

| Metrica G0 | Conteggio |
| --- | ---: |
| Record fonte | 6.421 |
| Crag/pareti/settori usati per il cluster | 3.139 |
| Vie mantenute, ma non usate per falsare la densità | 3.197 |
| Siti *candidati* HDBSCAN (minClusterSize=2) | **1.238** |
| Gruppi con più di un crag | 874 |
| Singleton mantenuti | 364 |
| Candidati con nome letterale attribuito da fonte | 491 |
| Candidati con prefisso di nome originale comune, **non verificato** | 31 |
| Candidati nominati totali, compresi gli euristici | 522 |
| Gruppi con motivi di revisione, nomi discordanti / estensione / indizi | 758 |
| Gruppi con estensione >2km da esaminare (solo spia QA, non soglia di unione) | 124 |
| Relazioni type=site/site=climbing presenti nel derivato v1 | 186 |
| Relazioni di sito che contengono >=2 crag osservati | 37 |
| Vie attribuite tramite crag parent originale | 2.638 |
| Vie con sola area parent | 52 |
| Vie senza crag parent confermato | 507 |

L'input conserva le 67 aree, 3.139 crag, 3.197 route e 18 route_top; `canonicalSitesCreated=0`, `oldRecordsDeleted=0`, `routeParentsChanged=0`, `seoIndexable=false`. I candidati non sono falesie G1/G2.

## Sensibilità: non prendere 1.238 per un censimento definitivo

| HDBSCAN minClusterSize | Candidati sito |
| --- | ---: |
| 2 | 1.238 |
| 3 | 913 |
| 4 | 763 |

Solo **509 gruppi di sorgenti** risultano identici fra configurazioni 2 e 3; **235** sono identici fra tutte e tre le configurazioni. La vicinanza numerica a un catalogo nazionale esterno sarebbe fortuita, non una validazione. Il metodo identifica micro-gruppi, non ha ancora stabilito il numero corretto di siti ricercabili.

## Caso reale decisivo: Rocca Pendice, Teolo

L'audit geografico usa come riferimento **solo per ricerca** la posizione indicativa della cima (`45.3375, 11.685225`) da https://it.wikipedia.org/wiki/Rocca_Pendice; **non** è il centro di falesia, il punto di accesso o una prova di appartenenza.

Otto crag OSM si trovano nei 1.800 m del controllo:
- **7 settori nominati** tra ~177 e ~443 m dalla cima (`Settore Classiche`, `Parete Est`, `Lavagne Nere`, `Diavolo`, `Numerate Alte`, `Dinamiche`, `Palestrina`), attualmente **spezzati in due micro-cluster** `candidate:00463` e `candidate:00340`.
- `Palestra Sergio Billoro` a ~1.232 m costituisce un terzo candidato `candidate:01000`. Non unirlo ai 7 settori per mera vicinanza.
- Nessuno degli otto crag contiene il testo «Rocca Pendice» nel campo nome; la madre cercabile **non può essere ricostruita nominalmente dai soli nomi dei settori**.
- Le numerazioni dei candidati sono **effimere**, dipendono dall'algoritmo e non devono essere usate per slug, ID stabili o URL.

**Lezione:** HDBSCAN da solo *spezza un sito che l'utente cerca come unitario* e può aggregare nomi indipendenti. Il prossimo passaggio è un **secondo livello semantico**: partire dalle relazioni madre OSM e dagli ancoraggi territoriali esterni verificati (es. Rocca Pendice), raggruppare i micro-cluster di settori coerenti tramite vuoti geografici relativi, distinguere esplicitamente aree vaste, pareti indipendenti e palestre/luoghi vicini. Non usare un raggio 400m.

## Secondo livello G0 implementato e validato — run #46278471916

GitHub Action **verde**, 11 test offline complessivi (7 clustering + 4 raffinamento):
https://github.com/MatteoCurro/cima-becco/actions/runs/46278471916

Artifact aggiornato, 3 file (report.json, candidates.geojson, site-refinement.json):
https://github.com/MatteoCurro/cima-becco/actions/runs/46278471916/artifacts/15317245553

Il motore `scripts/refine_climbing_site_candidates_g0_v1.py` esamina i **micro-cluster** già prodotti e propone collegamenti fra gruppi di soli settori quando sono:
- reciprocamente i più vicini nel contesto nazionale;
- comparabili alle dimensioni interne dei gruppi (rapporto fra distanze, non soglia fissa in metri);
- separati dagli altri candidati da un salto geografico significativo;
- senza nome madre inventato o legami canonici creati automaticamente.

**Esito nazionale:** una proposta di accorpamento tra due micro-cluster di settore (**7 crag**) e **5 candidati a nome madre** presenti letteralmente nei crag accanto a settori, anch'essi da revisionare.

### Rocca Pendice: il secondo livello recupera l'aggregazione desiderata

La proposta `review-pair:candidate:00340+candidate:00463` unisce **solo come proposta G0** i sette settori Classiche, Diavolo, Dinamiche, Lavagne Nere, Numerate Alte, Palestrina, Parete Est. I centri dei due micro-cluster sono distanti **169,7 m**; il rapporto con l'estensione interna è **1,284**, e il successivo gruppo alternativo è almeno **8,25 volte più distante**. La distinta `Palestra Sergio Billoro` non viene inclusa.

Il nome **Rocca Pendice** non è presente nei campi originali di questi crag, quindi **non** è stato assegnato a un'entità canonica. Inoltre le sette schede crag non possiedono, in questa fonte G0, vie esplicitamente collegate a quelle pareti (`routeCountAlreadyLinkedBySourceCrag=0`); la prossimità di altre vie è materia di una successiva riconciliazione, non conteggio verificato.

Questo primo raffinamento è molto conservativo: **una sola coppia nazionale proposta non significa che tutti gli altri siti siano corretti**. Restano necessari: risoluzione dei toponimi delle falesie madri da fonti esterne, verifica di crag/settore non genericamente denominati, index v2 di tutte le site relation OSM e QA nazionale contro errori di accorpamento.

## Azioni successive vincolate dal QA

1. Normalizzare nel PBF v2 `climbing=route_bottom` e `route_top`; completare censimento delle relazioni `type=site/site=climbing` assenti dall'indice v1. Conservare v1 e gli ID G0 precedenti.
2. **Espandere il secondo livello, ora pilota G0 verde**: oltre al caso dei micro-cluster di soli settori, integrare i nomi madre di fonti affidabili, aree con crag diversamente nominati, geometrie della parete e regole contro i falsi accorpamenti; i sette settori di Rocca Pendice sono ora una proposta coerente ma non verificata come entità G1.
3. Risolvere nomi e conflitti senza inventare nomi: shared-prefix `Bric Scimarco` è solo un indizio, non identificazione G1.
4. Solo dopo confrontare i siti nominati col benchmark italiano, definire canonical ID stabili, migrare il frontend conservando alias e rollback; nessuna cancellazione preventiva.

**Stato:** **due passaggi di dry-run nazionale riusciti e verificati**, **secondo livello conservativo disponibile in G0**, **identità/nomi canonici e pubblicazione ancora da completare**, **nessuna promozione e nessuna cancellazione**.
