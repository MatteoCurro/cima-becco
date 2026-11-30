# Arrampicata — ricognizione nazionale da Geofabrik 29/11/2026

Questa ricognizione riparte dai fatti del PBF Geofabrik Italia salvato in GitHub
Release, SENZA distruggere i 6.421 record OSM verticali già importati e SENZA
continuare l'espansione di punti G0/Overpass.

## Base verificata in Actions e Release

- PBF originale: geofabrik-italy-20261129 (4 parti verificate, SHA)
- Indice SQLite/RTree G0: geofabrik-italy-index-g0-20261129
- Esecuzione reale indice #46271871240 (success):
  1.788.945 oggetti indicizzati; 1.752.810 con indice spaziale;
  739.416 membri di relazione; 67.514 membri referenziati senza oggetto indicizzato;
  1.540 climbing_site_candidate, 363 climbing_route_candidate,
  5.019 climbing_site_unclassified, 44.702 cliff non necessariamente arrampicabili.
- Crosswalk generico: #46272606302 (success), 10.421 chiavi OSM distinte in sette
  cataloghi; 8.601 esatte indicizzate; 1.820 fuori dall'indice dei tag
  attuale. NON chiamarle oggetti scomparsi o siti nuovi.
- Dati verticali G0 preesistenti: 3.197 route, 3.139 crag, 67 area, 18
  route_top, e 64 vie OpenBeta (indipendenti); OpenClimbing è OSM-derived.

## Difetto metodologico da misurare prima di toccare il publisher

L'indicizzatore PBF include le feature con tag climbing e climbing:* tramite
osmium tags-filter, ma il classificatore attuale promuove a climbing route
solo climbing=route oppure climbing:route=yes. I node
climbing=route_bottom e route_top possono essere letti dal filtro e poi
SCARTATI perché non classificati; questo è un difetto di inventario G0,
non prova che siano routes indipendenti o soste. La documentazione OSM distingue
route_bottom, route e route_top: conservarli con significati diversi.

Nel catalogo OpenClimbing esistono 3.197 vie, mentre l'indice ne classifica 363.
La differenza non indica automaticamente 2.834 vie perse: bisogna misurare
gli ID esatti per tipo e il valore originale del tag e distinguere differenze
di timestamp/snapshot, filtri, tipologia e identità.

Anche i site relation type=site/site=climbing vanno verificati rispetto a
climbing=area/crag e sport=climbing: non vanno costruite false aree madri per
prossimità, ma non dobbiamo perdere relazioni dichiarate in origine.

## Audit indipendente di sola lettura

scripts/audit_climbing_osm_index_g0_v1.py + workflow
audit-climbing-osm-index-g0-v1.yml:

1. Riusano la Release SQLite già costruita. Nessun re-download PBF o Overpass.
2. Verificano SHA di ogni chunk dell'indice prima di decomprimerlo.
3. Confrontano le 6.421 identità per kind+OSM ID rispetto agli oggetti indicizzati.
4. Producono per kind la copertura e la matrice di categorie, con conteggio
   dei tag climbing sulle route non indicizzate.
5. Cercano, per le route senza padre crag già dichiarato, SOLO i membri originali
   di relazioni parent climbing=area/crag/sector nell'indice nazionale, distinguendo
   un unico candidato da alternative ambigue e conservando la provenance.
6. Producono esclusivamente un report G0 in artifact Actions 14 giorni:
   crossSourceMerges=0, canonicalParentsAdded=0, newPages=0, no SEO.
7. Non sovrascrivono i dataset esistenti e non toccano il frontend.

## Decisione per i dati preesistenti

**Non eliminare ora** public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json:
sono già presenti identità, attributi e relazioni da confrontare e preservare.
L'indice nazionale non è ancora una sostituzione completa e non è stato
validato contro i tag route_bottom / route_top.

Dopo i risultati, correggere in modo TDD filtro e classificatore; ricreare
lo stesso indice da un PBF immutabile in nuova Release versionata (non
sovrascrivere il vecchio), misurare differenze e normalizzare il grafo.
Solo a parità o miglioramento della conservazione degli ID e delle relazioni
si può fare migrazione dei consumer e ritirare i JSON ridondanti. Se si ritirano
i JSON, conservarne manifest SHA e rollback; nessuna eliminazione a intuito.

## Architettura ripetibile proposta

1. Snapshot fonte immutabile; una partizione/lotto registrato per versione PBF.
2. Estrattore source-only completo per arrampicata (ID OSM e tags originali).
3. Grafo entità separate: complesso, crag/parete, settore, route, pitch (solo se
   esiste), climbing markers. Relazioni with explicit memberships; no shortcuts.
4. Crosswalk fonte indipendente OpenBeta/ufficiale con evidenza, data, licenza,
   stato match esplicito/ambiguous/review; mai unire per nome e distanza da soli.
5. Publishing atomico solo degli schemi canonici G1/G2 approvati, con alias
   e links G0 compatibili. Il frontend non legge SQL/PBF direttamente.
6. Job GitHub Actions piccoli, idempotenti e checkpoint per partizione e SHA,
   senza ripetere il parsing nazionale se la fonte non cambia.

## Gate di chiusura

- Nessuna via G0 attualmente nota persa senza motivazione identificabile.
- Numero route_bottom, route e route_top per OSM tag esplicito reportato.
- Tutte le relazioni mamma/figli esplicite reperibili, i conflitti sono visibili.
- Numero di parent salvati, mancanti, multipli e orfani di ciascuna fonte distinto.
- Rocca Pendice usato come caso di regressione, non come unica località pilota.
- Run idempotente; nessun merge/SEO e nessuna cancellazione automatica da G0.
