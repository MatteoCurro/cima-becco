# Rete sentieristica: prima prova Centro/Sud dall'archivio nazionale

**6 dicembre 2026 · G0, non pubblicato.** Ambito: topologia della rete
OSM, non catalogo di itinerari, indicazioni di sicurezza, accessi o
garanzia di percorribilità. Nessuna modifica a frontend, dati pubblici,
routing, sitemap o workflow.

Il [pilota di ricerca #374](https://github.com/MatteoCurro/cima-becco/pull/374)
arriva fino al limite della sorgente legacy. Riutilizziamo la [release
Geofabrik Italia](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-italy-index-g0-20261129)
del 29/11/2026 e il grafo esistente `import_trail_network_v1.py`, senza
scaricare il PBF originale né richiamare Overpass. Verificati SHA-256 del
manifest (prefisso `97d30755`) e del file compresso (prefisso `1fd026b0`).
Dati © OpenStreetMap contributors, ODbL 1.0; estratto Geofabrik.

L'adapter apre SQLite in sola lettura. Preseleziona per RTree, verifica
l'intersezione con segmenti reali, mantiene l'intera way originale con gli
ID nodo e include relazioni tramite appartenenza OSM, non vicinanza.
Conserva i ruoli dei membri way e segnala quelli non rappresentati
localmente. Una relazione con membri fuori dal quadrante è parziale in
questa prova: non significa che quei membri manchino a livello nazionale.
Limite esplicito, senza troncare o fondere linee. Le way includono
marciapiedi, tratti urbani e accessi vincolati: i conteggi sono elementi
cartografici, non sentieri CAI. Nessun collegamento per coordinate
coincidenti con ID diversi, nessuna promozione automatica di estremi
tecnici, nessuna istruzione di navigazione.

## Risultato su archivio reale

| Area campione (S, W, N, E) | Way ammesse | Segmenti G0 | Nodi condivisi | Relazioni nell'estratto | Parziali nell'estratto |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ascoli Piceno (42.80, 13.53, 42.89, 13.62) | 717 | 1.007 | 461 | 16 | 7 |
| Etna (37.72, 14.97, 37.78, 15.04) | 63 | 124 | 67 | 4 | 3 |

Le due ricerche circolari del pilota legacy non avevano prodotto esiti.
Questi rettangoli sono **campioni diversi**, non misurazioni comparabili
di una stessa area. Provano che l'archivio conserva una rete utilizzabile
per l'audit, non che quei risultati siano già visibili nel sito.
Testimoni ripetibili: Ascoli nodo OSM 503708242 (way 41223864 e
74435585); Etna nodo OSM 253926842 (way 478701589 e 478711785).
Prima riconciliazione da tentare: OSM 11202772 «Sentiero della Memoria»,
ref 456, e OSM 7849458 «Tagara del Leone», ref 722, topologicamente
connesse nel rispettivo estratto; l'origine, la destinazione effettiva,
le condizioni e gli accessi restano da accertare. Rilevati 19 segmenti
con restrizioni esplicite access/foot ad Ascoli e uno sull'Etna: una
giunzione topologica non è un via libera al routing.

## Ricetta

Dopo ricostruzione e verifica dell'archivio come in
[OSM_NATIONAL_INDEX_G0_V1.md](OSM_NATIONAL_INDEX_G0_V1.md):

```sh
python scripts/audit_trail_archive_graph_g0_v1.py italy.sqlite --bbox 42.80 13.53 42.89 13.62
python scripts/audit_trail_archive_graph_g0_v1.py italy.sqlite --bbox 37.72 14.97 37.78 15.04
python -m unittest discover -s tests -p 'test*trail*py' -v
```

14 test verdi (3 nuovi): intersezione reale senza vertici interni,
esclusione del falso overlap di bbox, ID distinti a coordinate uguali,
membro fuori estratto preservato come assente locale, errore invece di
troncamento; rieseguiti i test del grafo esistente.

## Scelta di metodo e prossimo passo

[Valhalla](https://valhalla.github.io/valhalla/contributing/architecture/mjolnir/tag-parsing/)
separa i nodi condivisi dai semplici vertici e
[precalcola tile](https://valhalla.github.io/valhalla/tiles/);
[OsmAnd](https://www.osmand.net/docs/user/navigation/guidance/navigation-settings/?current-os=ios)
separa consultazione, profilo a piedi e calcolo di navigazione.
Adottiamo precomputo locale, identità del nodo e separazione fra
consultazione/cartografia e routing. Non portiamo un secondo motore
sul sito, non assumiamo che il profilo pedonale basti in montagna.
Prossimo gate: calcolare copertura per intersezione con confini validati
e verificare i due itinerari campione contro fonti territoriali, senza
trasformare ogni frammento in una partenza o un itinerario.
