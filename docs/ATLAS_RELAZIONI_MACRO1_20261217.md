# Cima Becco — relazioni, macrostep 1 (17 dicembre 2026)

**Esito:** inventario e triage completo delle sorgenti storiche V9, più classificazione *read-only* del grafo canonico CMS. Non è un rilascio del frontend o un'approvazione editoriale. Non modificare la tassonomia, i GPX originali o i permalink.

## Archivi recuperati e verificati

1. **V9 registry**: Actions run 48112174345, artifact 16192143480, SHA-256 72a0ae9895383a76737deb86c2eaff9d9220855195e3ddca1332fc244d5edcd7. ZIP integro da 22 voci, con person-reference-registry.json e atlas-reverse-candidates-v6.json.
2. **SQLite storico originale**: artifact upstream 16172844902, SHA-256 5558ea97c23524981f89c0bb7ba43c4f98ad96433cebfec03955446893bafed0. Database alpinismo-reconciled.sqlite, 123.199.488 byte; PRAGMA foreign_key_check senza errori.
3. Il materiale V9 ha publicationAllowed=false. L'archivio privato originale resta la fonte: **non** inserire nella repository pubblica manifest con ID storici, nominativi non approvati, cache o media.

Rilevati nel SQLite: **485 persone**, **3.353 vie candidate**, **2.853 eventi**, **12.608 relazioni di fonte**, **2.222 crosswalk**, **1.438 legami persona-evento V3**, **182 corrispondenze luogo di nascita V2**, **565 risoluzioni identità**, **10.383 prove**. Il reverse lookup dell'Atlante contiene **4.557 collegamenti candidati** su 1.136 soggetti geografici; tra questi: 1.974 vicinanze semplici, 1.267 waypoint legati alle fonti, 1.205 identificazioni candidate, 88 associazioni a cime e 23 luoghi di nascita.

## Decisioni candidate: copertura completa

Il programma di triage, eseguito sui due ZIP pinzati, ha prodotto **28.583 decisioni** con identificativi originali, stato sorgente e motivo: nessuna chiave (famiglia, ID) ripetuta; file gzip riproducibile con SHA-256 ffcde48222781ab42bca6f624a8d5c902661328e4b6cd7a4f1a45db9676c25ca. Il manifest di dettaglio è **solo privato**. Il totale conta record/candidati nelle famiglie di sorgenti sovrapposte, **non** relazioni distinte o nuove schede.

| Famiglia | Decisioni |
|---|---:|
| Relazioni originali SQLite | 12.608 |
| Collegamenti inversi V9 | 4.557 |
| Vie alpinistiche archiviate | 3.353 |
| Eventi storici | 2.853 |
| Crosswalk | 2.222 |
| Partecipazioni persona-evento V3 | 1.438 |
| Risoluzioni identità | 565 |
| Persone | 485 |
| Luoghi di nascita | 182 |
| Altri legami/snapshot/intitolazioni | 320 |
| **Totale** | **28.583** |

**Eventi:** 60 corrispondono alle bozze CMS, 939 sono ancora nell'archivio con possibile duplicazione, 1.853 sono attestazioni singole non pubblicate e 1 è bloccato. Sono presenti **444 gruppi** di possibili eventi duplicati, che comprendono 951 righe originali (12 già tra le 60 bozze). La qualifica "prima ascensione" richiede verifica storica: event_type originale non è una garanzia.

**Persone:** 213 identità QID già preparate nella filiera CMS, 272 identità legacy ancora da risolvere. **Partecipazioni:** le 1.030 originali sono preservate dall'archivio e la versione V3 ne rappresenta 1.438 candidati complessivi, con stati distinti; non attribuire automaticamente una salita a una persona solo perché compare il suo nome.

**Luoghi di nascita:** 16 collegamenti con corrispondenza esatta P635 sono nel registro SQLite V2; 23 compaiono nel reverse snapshot e come bozze CMS. Questi due inventari hanno perimetri diversi: non sommarli come 39 collegamenti distinti.

## Database CMS effettivamente verificato

Schema Supabase cima_atlas_v2_private, registro public.cima_atlas_entities e tabella entity_relations.

- **24.984 relazioni canoniche**, tutte con ID di origine/destinazione validi, metodo/evidenza valorizzati, percorso censito; nessun self-link.
- La vista privata **cima_atlas_v2_private.relation_reconciliation_v1** è stata creata e letta nuovamente senza creare copie delle relazioni. SQL versionato in docs/sql/atlas_relations_macro1_readonly.sql.
- Stati: **24.302** strutturali/servizio tra pubblicati; **494** contestuali related_to (non accesso); **78** destinazioni di cima candidate (non accesso verificato); **110** legami con almeno un endpoint in bozza, non pubblicabili.
- **84 coppie** di relazioni related_to reciproche sono da valutare come potenziali ridondanze. Sono 168 righe marcate nella vista: **non eliminarle** prima di una verifica dell'identità e della semantica.
- **60** ascension_of, **23** born_in, **9** participant_in sono fra i legami sospesi perché coinvolgono bozze CMS.
- Vista creata con security_invoker=true; revocati privilegi anon e authenticated, verificati entrambi **false**. Advisory critici di sicurezza: nessuno.
- Nessun INSERT/UPDATE/DELETE nel grafo, nessun GPX inventato, nessuna promozione di bozze. Unico cambiamento SQL: **una vista privata**, senza righe materializzate.

## Contratto dei collegamenti per il macrostep 2

1. Una **sola relazione canonica tipizzata e con fonte**: grafi inversi generati *in lettura*, non con nuove righe inverse.
2. **Mai promuovere** near → located_in, source_associated_waypoint → accessible_from, related_to → raggiungibilità, oppure first_recorded_* → prima ascensione. Una vicinanza è sempre geographic_context_only.
3. L'identità deve essere comprovata da QID/source ID canonico e prove non contraddittorie; la parità del nome non basta. I gruppi eventi duplicati non diventano eventi distinti né vengono fusi senza confronto.
4. Le bozze storiche V9 e le sorgenti esterne prive di scheda pubblicata restano in quarantena. Un link può entrare nel read-model pubblico **solo se entrambi gli endpoint hanno una scheda verificata** e la relazione supera il gate tipizzato.
5. Il publisher incrementale potrà generare JSON di relazioni o piccoli shard **a partire dal grafo canonico e dagli ID**, senza duplicare 25.000 righe e senza includere i dati storici originali nel payload pubblico.
6. Per le geometrie: soltanto le tracce di fonte già autorizzate e identificabili; caricarle lazy e distinguerle dal soggetto principale. Nessuna relazione storica autorizza una traccia ricostruita.

## Gate di chiusura macrostep 1

- [x] Due archivi originali recuperati, SHA-256 validati, SQLite verificato.
- [x] Inventario V9 completo, tutte le 28.583 decisioni assegnate, manifest riproducibile e conservato in output privato.
- [x] Analisi diretta del grafo CMS: 24.984 su 24.984 classificate con una vista *read-only*.
- [x] Doppie associazioni, casi ambigui e bozza/pubblicato separati.
- [x] Nessuna nuova tabella, nessuna duplicazione massiva di record, nessun dato storico pubblicato.
- [ ] **Macrostep 2 (separato):** riconciliazione editoriale e pubblicazione incrementale del read-model, con URL/test browser e controllo degli endpoint, senza saltare i gate precedenti.
