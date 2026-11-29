# Parking nazionale e vocabolario delle chiavi OSM — pilota G0

Contratto: `AGENTS.md`, Bibbia canonica §35, `docs/ARCHITECTURE.md`.
Snapshot originale: GitHub Release `geofabrik-italy-20261129` (PBF Italia).
Sorgente locale outdoor: `geofabrik-italy-index-g0-20261129`.

## 1. Parcheggi e ingressi: oggetti diversi

Il nuovo adapter `scripts/index_osm_parking_italy_g0_v1.py` legge soltanto
`amenity=parking` e `amenity=parking_entrance` dallo **stesso PBF nazionale**.
Non usa Overpass. Conserva ogni identificativo sorgente e tutti i tag nella
tabella SQLite `parking` e gli ingressi separati nella tabella `entrances`.

- **node parcheggio:** punto mappato, non prova di accesso auto.
- **way parcheggio:** la geometria poligonale è usata per calcolare con
  Shapely un punto **interno**; non si chiama ingresso o partenza sentiero.
- **relation multipolygon:** tutti i tag e l'ID rimangono in SQLite, ma senza
  punto finché una successiva ricostruzione non verifica gli anelli.
- **parking entrance:** località dell'accesso se mappata; non associata
  automaticamente a un parcheggio per semplice vicinanza.
- **singoli posti e strisce strada:** `parking_space`, `parking:left/right/both`
  non sono parcheggi autonomi; non contarli nel catalogo `amenity=parking`.

Disponibilità corrente, pagamento attuale, possibilità di sosta, accessibilità,
raggiungibilità carrabile e pedonale NON vengono dimostrati dal dato OSM.
`access` assente → **unknown**, non `public`. I record con accesso
`private`, `customers`, `permit`, `no` e simili sono conservati
nello staging, esclusi dai suggerimenti generalisti. `fee=no` deriva solo
da tag dichiarato, senza far dedurre un prezzo/stato attuale.

## 2. Prossimità al sito, al sentiero e alle ferrate

La funzione `nearest()` usa un indice RTree su parcheggi con coordinate
presenti, poi Haversine per ordinare i risultati in **linea d'aria**.
Questo calcolo non crea `accessible_from`, né `starts_at`.
L'anchor deve essere la partenza documentata, quando presente; in assenza
di partenza vera, il risultato deve restare etichettato
«parcheggi mappati geograficamente vicini, accesso da verificare».
Il link a mappe esterne verso un punto poligonale è una **posizione**
indicativa, non un ingresso carrabile verificato.

`scripts/export_osm_parking_shards_g0_v1.py` crea una proiezione nazionale
staging G0 divisa in celle da 0,25 gradi con paginazione adattiva se una cella supera circa 1,2 MB, affinché il sito statico possa
caricare solo le celle vicine (nessun backend geografico live). I dati
staging non vengono automaticamente pubblicati nel frontend o nel branch
`main` prima del gate UX/revisione geografica.

## 3. Dizionario completo delle **chiavi osservate** nell'indice OSM

Lo script `scripts/build_osm_tag_dictionary_g0_v1.py` apre in sola lettura
**tutti gli oggetti** dello snapshot nazionale G0 (non solo i parcheggi).
Produce `tags-dictionary.json` con ogni chiave realmente osservata,
frequenza per oggetto/tipo, campioni di valori, campo `semanticStatus`,
collegamenti alle corrispondenti voci della OSM Wiki e alla pagina Taginfo.
Il registry manualmente curato contiene le semantiche delle chiavi di
interesse per CimaBecco. Le altre sono **unreviewed**: NON chiedere all'AI
di dedurre il significato solo dal nome della chiave.

Il database OSM è un insieme aperto di coppie chiave/valore: non esiste
un elenco universale e immutabile di TUTTI i possibili tag.
L'esportazione enumera quindi **tutte le chiavi realmente presenti nello
snapshot dell'indice outdoor**; per chiavi libere/ad alta cardinalità
(es. `name`, `website`, `ref`) conserva solo campioni limitati
nel dizionario; ogni stringa originale resta ricercabile in
`objects.tags_json` nel database, senza perdere valori.
La frequenza del catalogo è locale al sottoinsieme outdoor G0,
non al database planetario OSM e non sostituisce la frequenza Taginfo.

Esempio SQL per ricerca esatta dei tag originari:

```sql
SELECT kind, osm_id, name, json_extract(tags_json, '$.access') AS access
FROM objects
WHERE json_extract(tags_json, '$.amenity') = 'parking'
LIMIT 20;
```

L'ultimo esempio è sul database **outdoor G0** e può non contenere
`amenity=parking`: l'estrattore dedicato parcheggi usa invece il PBF intero.
Non confondere i due dataset.

## 3.1 Indice semantico verificato e interfaccia per gli importer

Run nazionale G0 del 29/11/2026: **2.266 chiavi** e **6.151.291 coppie
chiave/valore** osservate nell'indice outdoor; l'unione con il database
parcheggi aggiunge **340 chiavi** non presenti nel primo dataset, per
**2.606 chiavi uniche osservate**. Di queste, **946** possiedono una
descrizione sorgente IT/EN da una pagina OSM Wiki; **921** coppie
chiave/valore campionate possiedono documentazione specifica.

Il download SQLite ufficiale
[Taginfo Wiki](https://taginfo.openstreetmap.org/download/taginfo-wiki.db.bz2)
è acquisito e conservato con SHA256; ogni breve descrizione cita la propria
pagina originale, lingua e stato. I campioni e le frequenze dei valori non
sostituiscono le stringhe integrali presenti in SQLite. Le frequenze
`frequencyOutdoorIndex` e `frequencyParkingIndex` sono separate perché
possono osservare lo stesso oggetto OSM, quindi **non** si sommano come
numero di entità fisiche uniche.

Il nuovo `scripts/query_osm_tag_dictionary_v1.py` consente:
- `--search parcheggio`: ricerca nelle chiavi e nelle descrizioni Wiki
  realmente presenti, senza interpretare per somiglianza.
- `--key access`: restituisce schema, valore campione, frequenza, fonti.
- `--tag amenity=parking --index <sqlite>`: ricerca ESATTA e
  parametrizzata nel database fonte; `--bbox W S E N` limita la zona.

Il file definitivo è nella release
[geofabrik-italy-semantic-tags-g0-20261129](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-italy-semantic-tags-g0-20261129).
Nessuna etichetta o descrizione è inventata per chiavi non documentate.

La rete parcheggi ha generato **701 celle** di lato 0,25° per **704
shard JSON** adattivi, tutte con controlli automatici su restrizioni,
source ID e posizione. I 704 file sono in
`public/data/atlas/parking-g0-v1/` **solo sul branch di revisione**.
`NearbyParking` è integrato nelle schede `PlaceDetail` e nel
`RoutePanel`, senza modificare i verticali climbing/ferrata in sviluppo.
Il componente si nasconde quando la sorgente non è accessibile e non genera
una nuova pagina SEO.

## 4. Workflow, gate e fonti

`parking-tag-dictionary-national-g0-v1.yml` esegue i test, recupera
solo le Release sorgente, verifica hash, crea SQLite e proiezione static,
genera dizionario e report, comprime in Release indipendente.
**Nessun cron** e nessuna modifica agli importer in parallelo.
Output source-only G0. Pubblicazione sulle schede solo dopo revisione.

Fonti consultate il 29/11/2026:
- https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dparking
- https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dparking_entrance
- https://wiki.openstreetmap.org/wiki/Key:parking
- https://wiki.openstreetmap.org/wiki/Key:access
- https://wiki.openstreetmap.org/wiki/Street_parking
- https://taginfo.openstreetmap.org/taginfo/apidoc

Licenza: ODbL 1.0; © OpenStreetMap contributors, estratto Geofabrik.
