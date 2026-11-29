# Cima Becco — runbook vie ferrate (pilota G0)

**Norme vincolanti:** Bibbia [§§1, 8, 12, 30–32](MODELLO_METADATI_E_LAYOUT.md), [specifica classificazione](CLASSIFICAZIONE_SENTIERI_FERRATE.md), [fonti escursionistiche](FONTI_ESCURSIONISTICHE.md), [Piano importatori](PIANO_IMPORTATORI.md). La via ferrata è già una tipologia canonica. Questo runbook non cambia i quality gate e non attribuisce certificazioni di sicurezza.

## Separazione e riuso

La pipeline riusa il parser e la topologia esatta dei nodi OSM del grafo fisico già sviluppato. Una way fisica, una relation OSM e un dossier di ferrata **non sono lo stesso oggetto**. La relation non prova da sola la classificazione delle sue way, né l'accessibilità di un rifugio o di una vetta. Nessuna chiamata o modifica a importatore trekking, GPX, cron esistente, catalogo pubblico o SEO.

## Fonte e ambito del pilota

**OSM/Overpass ODbL 1.0**; bbox limitata Val di Fassa: [46.38, 11.68, 46.45, 11.79], già usata nel progetto per l'audit SAT↔OSM. La query acquisisce way con tag esplicito di ferrata, scala specifica o denominazione ferrata/Klettersteig, con geometria, nodi, versione e timestamp; per le relation ferrata esplicite o nominate scarica **soltanto tag e membri**, mai le geometrie dei membri lontani. Non amplia automaticamente il raggio e non scarica tutte le way del Trentino.

**SAT 2025**: lo snapshot locale di 1.081 record nominali storici può generare un *candidato di codice* in revisione. Una categoria storica VF o una difficoltà EEA non prova né categoria VF attuale, né identità OSM, né condizioni della ferrata. Nessuna attribuzione dei 69 record VF storici a segmenti geografici per sola vicinanza. Le ulteriori fonti da incrociare sono SAT/PAT, DIGIWAY FC1/FC2, CAI/INFOMONT e il gestore della specifica ferrata, dopo verifica di ID, geometrie, data e diritti.

## Matrice di classificazione

| Evidenza | Ammesso in G0 | Vietato dedurre |
| --- | --- | --- |
| Via ferrata dichiarata da tag originale sulla way | segmento candidato con tag, nodi e URL | certificazione CAI o sicurezza |
| Way appartenente a relation ferrata, senza tag proprio | segmento solo candidato di relation | che tutto il segmento sia una ferrata |
| Nome ferrata / Klettersteig | coda review nominale | categoria accertata |
| Semplice EE/EEA o «sentiero attrezzato» | mantenere itinerario escursionistico, fuori VF | classificazione ferrata |
| Scala tecnica OSM originale | valore, scala originale, fonte ODbL, timestamp | conversione automatica CAI/SAC |
| Codice SAT storico corrispondente | suggerimento con anno 2025, identità non verificata | VF corrente o crosswalk |
| Estremità con coordinate uguali ma ID nodi diversi | due nodi distinti | connessione percorribile |
| Relation con way fuori campione | ID mancanti e geometria itinerary=null | colmare il vuoto con una linea |
| Tag access=no/foot=private | trascrizione datata della fonte | status attuale verificato |
 
Tutti gli oggetti sono G0, seoIndexable=false, safetyVerified=false, routingAllowed=false, canonicalIdentityVerified=false. Dati operativi, attrezzature, ingressi/uscite, avvicinamenti, discese, cime raggiunte, rifugi d'appoggio e panorami rimangono null/non collegati senza prova diretta.

## Esecuzione

Da radice progetto:

~~~bash
python -m unittest discover -s tests -p 'test_import_via_ferrata_g0_v1.py' -v

# Pilota live esclusivamente manuale o su ramo isolato:
python scripts/import_via_ferrata_g0_v1.py --fetch

# Replay offline dell'originale, con timestamp di acquisizione conosciuto:
python scripts/import_via_ferrata_g0_v1.py \
  --source build/via-ferrata-g0/raw/ORIGINAL_SHA256.json \
  --captured-at 2026-11-29T05:00:00+00:00
~~~

Output esclusivamente nella cartella build/via-ferrata-g0:

- raw/ORIGINAL_SHA256.json: fonte originale canonica immutabile, mai rimpiazzata con uno snapshot discordante;
- via-ferrata-candidates-g0-v1.json: segmenti e relation separati, tipologia di evidenza, geometria soltanto per le way, scala e provenienza, code SAT storiche review-only;
- via-ferrata-audit-g0-v1.json: conteggi, checksum, bbox e stato G0.

Il workflow test-via-ferrata-g0-v1.yml esegue test offline su PR e un pilota Overpass su push al ramo ferrata; archivia il campione reale per 14 giorni. Non introduce schedule. Errori HTTP/Overpass, input incompleto o troppo grande, duplicati e mancanza di candidati fermano il pilota. Qualunque output sotto public/ o data/ è rifiutato.

## Gate per la successiva pubblicazione

1. Verificare il primo risultato live e i falsi positivi (scala, nome, way relation, EEA, tratti misti). Conservare originale e report con SHA.
2. Riconciliare le identità OSM/SAT/PAT/DIGIWAY/CAI con prove esplicite di **stessa ferrata** e versioni temporali, isolando i casi ambigui. Non interpretare un codice storico come corrente.
3. Creare la nuova entità canonica G1 con ID stabile indipendente da OSM, slug parlante e alias, solo dopo conferma di nome, identità e posizione; nessun URL G2 derivato automaticamente da questo G0.
4. Scrivere il dossier G2 con descrizione originale e documentata, avvicinamento e rientro verificati, scala tecnica originale, eventuali avvisi datati, riferimenti a cime e strutture documentati; elementi mancanti restano assenti.
5. Riutilizzare **l'unico DetailLayout** e la mappa, applicare QA media/licenze, test build/SEO/URL/mobile e indice noindex per schede incomplete. Solo dopo questi controlli, valutare una release incrementale separata e una cadenza di aggiornamento per fonte.

**Coordinamento:** questa pipeline non scrive nel manifesto delle route, negli shard, nei GPX, nelle schede dei trekking, nel frontend né nei workflow dei due import giornalieri esistenti; nessun conflitto di scrittura con la chat parallela.


## Risultati verificati del pilota — 29/11/2026

**Campione Overpass reale:** GitHub Actions [run #46224404497](https://github.com/MatteoCurro/cima-becco/actions/runs/46224404497), 36 oggetti OSM restituiti nella bbox Val di Fassa, **30 segmenti fisici candidati con tag ferrata esplicito**, 8 relation candidate **soltanto dal nome**, di cui **6 con membri non acquisiti nella bbox**. Test offline, chiamata reale, gate non-pubblicazione e upload dell'originale superati. Artifact originale via-ferrata-real-source-g0 (ID 15295382246), hash di origine a932e063b8c7f117abaae7c21c70b796b25e1b9b6e73152f23de1d5283b3018e. **Non** sono 38 ferrate distinte e nessuna relazione è stata certificata percorribile. Nel campione le 8 relation sono solo candidate nominali, perciò la loro tipologia dichiarata resta escursionistica/review e non prova un itinerario di ferrata.

**Inventario riutilizzando gli shard già presenti:** adapter scripts/audit_ferrata_legacy_routes_g0_v1.py, eseguito su CI offline [run #46224601339](https://github.com/MatteoCurro/cima-becco/actions/runs/46224601339). Ha elaborato **31.238 record** di route dal manifesto disponibile al momento del checkout: **203 candidature di relation**, di cui **85 con activity=ferrata del classificatore legacy** e **118 nominate ferrata/Klettersteig ma classificate hiking**. Non sono 203 ferrate geograficamente distinte, ufficiali, né complete; si tratta di **riferimenti sorgenti già esistenti**, alcuni potenzialmente sovrapposti ai segmenti del pilota. La sorgente dei tile è documentata con hash SHA-256 individuale; la geometria legacy non è riutilizzata per connettività. L'indice G0 non viene messo in public/.

**Controlli:** 8 test importer + 6 test inventario legacy + 11 test grafo fisico preesistente nella CI offline della run citata. Nel normalizzatore la scala OSM via_ferrata_scale=0 è un **valore tecnico originale valido**, non il sentinella di dato mancante; la wiki [via_ferrata_scale](https://wiki.openstreetmap.org/wiki/Key:via_ferrata_scale) lo conferma. I valori none, no, unknown, false non sono gradi. Il campo rimane originale, senza convertire scale nazionali.

**Prossimo gate non automatico:** confronto per-identità con una fonte tecnica esterna ufficiale/gestore, verifica puntuale di avvicinamento, via, uscita e rientro con geometrie e nodi della rete fisica; nessuna promozione G1/G2, pagina SEO o schedulazione senza questo passaggio.


## Lotto reale G1 → G2 · 29 novembre 2026

Fonti originali consultate:
- [Magico Alverman · Col Rodella](https://www.valgardena.it/it/outdoor/base/outdoor/rodella-magico-alverman/800053937/)
- [Gran Cir](https://www.valgardena.it/it/outdoor/base/outdoor/gran-cir-cima-del-gran-cir/810054754/)
- [Piccolo Cir](https://www.valgardena.it/it/outdoor/base/outdoor/pitla-cir-piccolo-cir/16420373/)
- [Sas Rigais](https://www.valgardena.it/it/outdoor/base/outdoor/sas-rigais-odle/16570835/)

**Registry e identità:** scripts/ferrata_official_profiles_v1.json conserva quattro ID interni cb-ferrata-0001…0004, differenti da slug e da ID numerici del portale Val Gardena. Sono quattro **identità di tour ufficialmente documentati con ferrata** (G1), non identità riconciliate alla rete fisica OSM. Il riferimento geografico delle schede del portale è **un punto del tour**, mai l'attacco tecnico della via, un nodo OSM o un percorso da seguire.

**Dossier G2:** scripts/assemble_ferrata_dossiers_v1.py genera la release public/data/atlas/ferrata-dossiers-v1.json. Ogni scheda verifica ID e URL di fonte, punto documentato, grado tecnico originale **della scala esposta dalla fonte**, numeri del **giro completo** (mai come lunghezza del cavo), descrizioni originali di avvicinamento/rientro, fatti con unità/metodo/provenienza, unicità e null per tecnica sconosciuta. Il testo narrativo è originale e dedicato alla ferrata. Nessuna fotografia o descrizione esterna viene copiata.

**Limitazioni G2 e non G3:** la fonte può esporre status Aperto/Chiuso che però, senza timestamp e validità sufficienti per il nostro sistema, non viene copiato come stato attuale. Nessuna certificazione di ancoraggi, sicurezza, neve o impianti. Nessun GPX tecnico ricostruito, nessun accesso di rifugio/cima per prossimità. I luoghi citati dalle schede restano nomi di fonte, senza ID di destinazione. La possibile relation OSM Magico Alverman 13281842 resta solo un candidato con due flag di verifica false; un nome simile non costituisce crosswalk.

**QA e SEO:** i controlli separati eseguono la rigenerazione deterministica (opzione --check), test Python, test Vitest, build TypeScript/Vite, verifiche delle quattro URL /ferrate/<slug>/, index /ferrate/, canonical, sitemap, source links e nessun cambiamento ai cataloghi trekking. Il frontend usa lo stesso DetailLayout e la stessa AlpineAtlasMap; non introduce un motore cartografico parallelo. Nessun nuovo cron del G0 o del G2: dati editoriali rivalidati prima di ogni aggiornamento e stato operativo sempre da consultare alla fonte.

**Per scalare:** nuovi profili e fonti indipendenti (CAI, SAT, gestori, regioni, fonti locali) sono importati separatamente; l'eventuale G1 OSM↔gestore richiede prova di identità e geometria per la *stessa* ferrata. Solo dopo si possono aggiungere tratti tecnici, nodi di ingresso e uscita, accessi e rientri sul grafo, media per-file, avvisi datati e rilascio G3. I 203 candidati OSM del G0 non sono promossi automaticamente.


## Stato ampliamento 29/11/2026 — nove G2 e seconda famiglia ufficiale G0

Il primo corpus **quattro dossier** riportato sopra è uno stato storico. La [PR #118](https://github.com/MatteoCurro/cima-becco/pull/118) ha unito su main **9 dossier G1/G2** Val Gardena: 4 iniziali + Oskar Schuster Sassopiatto (B/C), Mëisules/Mesules (C/D), Tridentina al Pisciadù (C), Nives/Piz Duleda (A), Furcela de Saslonch (C). La release `public/data/atlas/ferrata-dossiers-v1.json` è rigenerata da `scripts/ferrata_official_profiles_v1.json` con `python scripts/assemble_ferrata_dossiers_v1.py --check`; test e build verificate nella [run #46228351547](https://github.com/MatteoCurro/cima-becco/actions/runs/46228351547). Lo stesso via Oskar Schuster compare in due tour ufficiali, ma resta **una singola entità ferrata**, con un documento di tour alternativo collegato e nessuna falsa relazione geometrica.

Per il Trentino fuori Val Gardena: nuovo registro `scripts/ferrata_trentino_source_seeds_v1.json` e acquisizione bounded `scripts/import_ferrata_trentino_official_g0_v1.py` (PR #119) con **22 URL e ID numerici di schede primo-party VisitTrentino**. I metadati di origine sono conservati in staging `build/via-ferrata-g0/trentino-official`, mai nel manifest delle route o nelle pagine SEO. L'adapter distingue la **categoria “Via ferrata” di un tour turistico** dalla **ferrata tecnica individuale**: gruppi Palaronda sono tappe di trekking, Scaloni è un sentiero attrezzato; i due itinerari Fausto Susatti partono da luoghi diversi e sono solo un sospetto duplicato da rivedere, non un'uguaglianza affermata. Provenienza e SHA256 HTML per pagina, metriche riferite al giro, classificazione e fallimenti sorgente sono registrati. Un seed o un errore HTTP **non** si trasforma in ferrata censita. Il workflow unit/live non viene schedulato a intervalli; la consultazione è manuale o sul ramo dedicato. Quando verranno validate nuove G1/G2 da queste fonti servirà un nuovo adapter ufficiale e verifica editoriale distinta, senza riutilizzare la scalatura dei gradi Val Gardena per mapparvi quelli trentini.


## Garda Trentino — 8 dossier nuovi, fonti ufficiali VisitTrentino, 29/11/2026

L'importatore G0 VisitTrentino aveva recuperato **22 pagine ufficiali** e distinto 13 candidate a ferrata singola, 8 tappe Palaronda e 1 sentiero attrezzato. Dopo verifica puntuale di pagina, **8 identità tecniche specifiche** hanno dati sufficienti a G1 e dossier informativi G2: Rio Sallagoni (C e altra indicazione T6), Che Guevara sul Monte Casale (D), Ottorino Marangoni sul Monte Albano (D/E), Rino Pisetta sul Dain Piccolo (E), Colodri–Colt (A/B e indicazione T5), dell'Amicizia a Cima SAT (C), Signora delle Acque al Rio Ruzza (D), Fausto Susatti a Cima Capi (B).

La fonte è il portale VisitTrentino con le schede approfondite redatte da Garda Trentino. **Origine dei dati:** ciascuna voce include l'ID numerico della pagina di tour, URL canonico, grado tecnico originale distinto dalla difficoltà totale, sei statistiche del giro completo, coordinate DD **di partenza del tour**, testo redazionale originale d'avvicinamento/rientro, luogo del passaggio attrezzato, raccomandazioni specifiche e data di controllo. Il numero di metri classificati “via ferrata” nella ripartizione Outdooractive del tour **non è** la lunghezza accertata dei cavi: sviluppo tecnico, quote d'ingresso/uscita, geometrie, rifornimenti, pericoli e stato aperto/chiuso restano sconosciuti nel dataset tecnico. Il rilascio contiene **17 schede G2** in tutto, 9 Val Gardena e 8 Garda Trentino, e due tour alternativi senza identità duplicata (Oskar Schuster e Fausto Susatti).

**Decisioni negative:** le 8 tappe Palaronda continuano a essere tappe di trekking, non vie individuali; la scheda degli Scaloni è un sentiero attrezzato. Il giro “Laste e Gallerie Cima Rocca” è documentazione composita e resta G0 finché la ferrata delle Laste non è associata alla sua identità tecnica esatta. Le schede Aquile, Burrone Giovanelli e Val del Ri presentavano sul portale pagine meno strutturate, prive di dati omogenei su grado, km e quote, e non sono promosse con valori dedotti. La Fausto Susatti ha due partenze ufficiali: il tour da Ledro è primario e quello da Riva del Garda è **una fonte alternativa**; il concatenamento geom. con l'eventuale ferrata Mario Foletti sul rientro non è garantito.

La pipeline a sorgenti chiuse usa **due match obbligatori di URL/ID** (valgardena.it e visittrentino.info), per-source provenance, unicità di ID e slug, test Python, Vitest, TypeScript e controllo sitemap. I tag del tipo `C T6` e `A/B T5` conservano la lettura originale senza confronti impropri tra scale. Tutte le pagine continuano a richiedere verifica di apertura, attrezzature e meteo presso il gestore prima della partenza.


## G0 fisico — source-id way OSM, nodo geometrico e audit live (29/11/2026)

**Metodo operativo:** la pipeline `scripts/audit_ferrata_osm_physical_ways_g0_v1.py` riusa, senza ricostruirle, la coda G0 `audit_ferrata_legacy_routes_g0_v1.py` e la coda di **somiglianza nominale** `audit_ferrata_official_osm_name_review_g0_v1.py`. Ogni coppia ufficiale↔relation viene letta da `https://api.openstreetmap.org/api/0.6/relation/<id>/full`; la risposta XML è bounded, con checksum SHA256, limiti geografici/al conteggio, validazione dei way diretti, degli ID nodali, della provenienza e del MIME tramite host autorizzato. Non usa router, rete SAT né tratti di trekking nello script.

Una `relation route=via_ferrata` **non è** interamente una ferrata tecnica: i membri possono includere avvicinamenti e discese. Ogni linea conservata come sorgente fisica G0 deve avere tag esplicito **sul singolo way** (`highway=via_ferrata`, `via_ferrata`, `via_ferrata_scale`). Le componenti vengono calcolate solo per node ID identici: coordinate vicine non vengono mai unite con segmenti inventati. L'ordine dei way non è automaticamente l'ordine di marcia; in questa fase geometrie, punti di ingresso/uscita e tag `via_ferrata=start/end` rimangono indizi G0, **non una via completa o navigabile**.

**Prova live:** [GitHub Actions #46232638284](https://github.com/MatteoCurro/cima-becco/actions/runs/46232638284) ha superato 10 test e acquisito senza fallimenti tutte le tre relation nominate, tra 17 G2 ufficiali e 210 candidate legacy. La coda ha 4 way fisici espliciti: Amicizia/Cima SAT relation `3178524` → way `37725543`; Fausto Susatti/Cima Capi relation `2227233` → way `76618437`; Magico Alverman/Col Rodella relation `13281842` → way `40883911` e `1408128234` (**2 componenti tecniche non connesse per node ID**). Gli altri membri diretti non sono inventati come ferrata. Snapshot non pubblicabile di sole identità e prove: `data/snapshots/ferrata-osm-way-evidence-2026-11-29-g0.json`; geometrie ODbL soltanto nell'artifact di audit [temporaneo](https://github.com/MatteoCurro/cima-becco/actions/runs/46232638284/artifacts/15298861111).

**Prossimo gate:** reperire il GPX/KML realmente fornito dalla pagina ufficiale per **lo stesso tour** e registrare URL/licenza/data/checksum; confrontare il suo andamento con i soli way tecnici OSM, non con il punto di partenza del tour; esaminare la presenza di altri membri OSM/altre varianti e discontinuità prima di qualunque `same-as`. L'eventuale promozione G1 di un crosswalk non autorizza G3 (sicurezza dell'attrezzatura, stato aperto, instradamento, appoggi): ciascuno di quei campi ha gate e fonte separati. Nessuna cron frequente su OpenStreetMap API, salvo cambiamenti al corpus fonte con richieste piccole e limitate.


**Censimento regionale fisico G0 collaudato (PR #134; [run #46233981238](https://github.com/MatteoCurro/cima-becco/actions/runs/46233981238)).** Il motore `scripts/audit_ferrata_osm_regions_g0_v1.py` riusa `fetch_pilot` e `normalize` dell'importatore OSM canonico su tre riquadri bounded, che comprendono i **punti turistici** delle 17 guide ma non necessariamente la loro intera via tecnica: Val Gardena `46.47,11.65,46.65,11.89`; Garda Trentino nord `45.95,10.78,46.13,11.02`; Garda Trentino sud `45.80,10.80,45.96,11.04`. La prova reale ha acquisito **3/3 bbox senza errori**, con **45 + 16 + 17 = 78 osservazioni di way ferrata fisicamente taggati**, ridotte a **75 ID way distinti** (3 way osservati su due riquadri). L'iniziale fail della deduplicazione è stato ricondotto al modo in cui il grafo fisico canonico divide i way in *span* diversi ai nodi di intersezione in base al contesto del bbox: l'algoritmo ricostruisce il **way originale solo dagli indici di span e dagli ID nodali OSM esatti**, poi confronta la geometria e i tag degli originali, non prova a unire linee per prossimità. La revisione per raggio dal punto ufficiale del tour produce **204 coppie capped a 12 per dossier** (quindi non 204 ferrate identificate); **15** di queste hanno anche somiglianza significativa del nome su **8 dossier ufficiali**, ma tutte restano `sameAsVerified=false`, senza percorso o accesso tecnico. Snapshot permanente **senza geometrie navigabili**: `data/snapshots/ferrata-osm-regional-way-evidence-2026-11-29-g0.json`, con 75 ID, 15 indizi nominali e checksum dei 3 estratti sorgenti (ODbL). Full output e raw di ciascuna fonte in [artifact QA G0](https://github.com/MatteoCurro/cima-becco/actions/runs/46233981238/artifacts/15298909484). **0 nuovi collegamenti G1, 0 G2/G3, 0 geometrie autorizzate al routing.** Prossimo gate: recupero lecito della geometria del tour realmente pubblicata dal gestore, confronto con i singoli way e verifica indipendente dell'identità; GPX dell'intero tour non prova lunghezza o sicurezza dei cavi. Nessun cron sistematico sulle API pubbliche.
