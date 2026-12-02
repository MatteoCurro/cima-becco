# Ricognizione GitHub falesie e vie — iterazione G0, 29/11/2026

Vincoli: AGENTS.md; MODELLO_METADATI_E_LAYOUT.md §§1, 13–18, 30–32; ARCHITECTURE.md.
L'inventario nazionale già presente contiene 6.421 record verticali OSM
(3.139 crag, 67 area, 3.197 route, 18 route_top) e 64 vie OpenBeta.
OpenClimbing è derivato OSM, non una fonte indipendente. Conservare vie senza
nome/grado/genitore; distanza e omonimia non dimostrano appartenenza.

## Audit dei nove repository forniti

| Repository | Dati concretamente verificati | Valutazione |
| --- | --- | --- |
| [F1nnLM/Falesya](https://github.com/F1nnLM/Falesya) | Django, modelli Falesia/Percorso (roccia, stagione, esposizione, grado, soste/spit); SQLite binario e media committati. Codice Apache-2.0, licenza dei dati/media non distinta; nel DB possono esserci account. | Schema interessante, **non copiare DB/media**; privacy e riuso dei contenuti non verificati. |
| [imaluris/FalesieInItalia-Client](https://github.com/imaluris/FalesieInItalia-Client) | Client Android con modello Crag e API. | Nessun catalogo indipendente; riuso solo concettuale. |
| [imaluris/FalesieNeiDintorni-Server](https://github.com/imaluris/FalesieNeiDintorni-Server) | Sails JS, modello Falesia e controller scarno, nessun dump di falesie trovato. | Non contarne il codice come dataset aggiuntivo. |
| [Dide-ai/Falesie](https://github.com/Dide-ai/Falesie) | Spring Boot con relazioni fra Falesia/Via/Salita/Guida/Raduno; seed README dichiarato **5 falesie, 8 vie**, dati di esempio. | Non importare il seed dimostrativo come dati reali. |
| [imaluris/FalesieInItalia-Server](https://github.com/imaluris/FalesieInItalia-Server) | Dump testuale NeDB JSONL, 21 record nominati: **16 Falesia, 5 Palestra**; ID, nomi, coordinate e regione/città. Nessun LICENSE individuato nel tree. | Confronto G0 di sole 16 falesie, non palestre; nessuna pubblicazione di descrizioni/foto. |
| [bertozzir/falesie](https://github.com/bertozzir/falesie) | **45 record con coordinate**, roccia, esposizione/quota, gradi e numero vie dichiarati; ID record assenti; luoghi come Arco o Finale Ligure possono essere aree estese. Nessun LICENSE individuato. | Confronto G0, ID sintetico solo per audit, non canonico; fatti da verificare. |
| [afeiffer/GM_GuidaFalesie](https://github.com/afeiffer/GM_GuidaFalesie) | Liste JSON: Erto **88**, Dolada **44**, Frassenè **26**, Naso di Bicio **15** = **173 righe**. L'altro file dati/falesie.json contiene 8 schede candidate ma è JSON malformato; le coordinate citate sono di parcheggi. LICENSE non individuata. | Conta vie per file e gradi, ma non attribuisce parent OSM, geometrie, foto o descrizioni. |
| [proxiniano/Climbfinder1memory](https://github.com/proxiniano/Climbfinder1memory) | Un README.html con demo e vie conservate in localStorage browser. | Nessun dataset riutilizzabile. |
| [MicheleCl/FerrateFVG](https://github.com/MicheleCl/FerrateFVG) | **58 ferrate** in data/ferrate.json, importer CAI FVG/Ferrate365, matching manuale e override di coordinate. README parla di MIT, file LICENSE contiene CC0. | Pertiene alla pipeline ferrate; chiarire licenza e non mescolare con arrampicata. |

## Nuovo audit implementato

Il comando scripts/audit_climbing_github_sources_g0_v1.py scarica soltanto
gli URL raw GitHub autorizzati di bertozzir e imaluris e quattro liste GM.
Limiti ai byte, SHA-256 sorgente, controllo schema. Analizza in memoria solo
ID, nome e punto geografico; non legge né pubblica descrizioni, immagini,
profilo utente o altri campi. GM: solo conteggi aggregati delle vie e disponibilità
dei gradi, nessuna lista trasferita in public/data.

Confronta i record verso crag/area OSM senza cambiare identità. Segnala:
- nome normalizzato identico fino a 1.000 m: ipotesi, non identità confermata;
- punto entro 250 m con nome differente: sola vicinanza, non parentela.

Fino a sei candidati per tipo, overflow registrato, tutti review_only.
Nessuna promozione da crag a settore, nessuna creazione di complessi madre per
prossimità, nessun merge automatico, nessun G1/G2 o URL SEO.
Queste fonti non dimostrano una licenza dei **dati** idonea al re-publishing:
usare i risultati solo per audit con tracciabilità dei checksum.

Output: build/climbing-github-external-g0/review.json come artifact CI;
mai commit pubblico dei record delle fonti esterne. Il CI ha permessi
read-only, esecuzione manuale/PR, nessun cron né deploy.

## Test

    python -m unittest discover -s tests -p test_audit_climbing_github_sources_g0_v1.py -v
    python scripts/audit_climbing_github_sources_g0_v1.py --fetch-sources

## Prossima iterazione

Prima valutare il report reale nazionale. Poi cercare per candidati selezionati
un ID OSM esatto, URL ufficiale della stessa scheda, parent OSM esplicito o
seconda prova indipendente. Solo dopo introdurre il crosswalk canonico stabile
complesso/parete/settore/via, conservando ogni fonte e le vie incomplete. Il
caso Rocca Pendice è il test territoriale iniziale; evitare di collegare tutti
gli elementi entro un raggio come se appartenessero alla stessa falesia.
