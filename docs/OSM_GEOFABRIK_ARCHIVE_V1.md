# Archivio OSM nazionale Geofabrik — fase 1

Stato: workflow indipendente di acquisizione/archiviazione. Non è ancora un
importer nazionale né un database interrogabile. Non modifica le pipeline
esistenti o le pubblicazioni dell'Atlante.

## Scopo e collocazione

- Sorgente: https://download.geofabrik.de/europe/italy-latest.osm.pbf
- Checksum sorgente: https://download.geofabrik.de/europe/italy-latest.osm.pbf.md5
- Licenza ODbL 1.0, © OpenStreetMap contributors; extract by Geofabrik.
- **Archivio binario permanente**: asset di **GitHub Releases**, tag
  `geofabrik-italy-YYYYMMDD`, prerelease esplicitamente non software.
- **Codice**: `scripts/archive_geofabrik_italy_v1.py`;
  **orchestrazione**: `.github/workflows/archive-geofabrik-italy-v1.yml`.
- Non committare il PBF, i suoi chunk o database spaziali nella storia Git,
  nel sito GitHub Pages o negli artifact/cache temporanei come unico deposito.

## Flusso e controlli

1. Il runner Ubuntu scarica il PBF nazionale intero e il sidecar MD5 da
   Geofabrik. Non passa da Overpass. L'archiviazione **non** altera gli
   importatori in esecuzione.
2. Esegue i test offline; legge il file in streaming e confronta MD5 con
   la verifica ufficiale. Se cambia lo snapshot durante il download, fallisce
   senza pubblicare.
3. Produce chunk da 700 MiB (< limite GitHub Release per singolo asset),
   `manifest.json` con dimensioni, SHA256 del PBF originale, SHA256 di ogni
   chunk, MD5 di Geofabrik, data e licenza.
4. Pubblica in una GitHub Release prerelease solo dopo checksum valido.
   Se esiste già la release giornaliera, non scarica di nuovo il PBF.
   Il workflow verifica il numero di asset dopo l'upload; in caso di
   pubblicazione parziale fallisce e richiede riparazione/revisione.
5. Nessun cron per ora. `workflow_dispatch` avvia manualmente il processo;
   il primo push del branch di sviluppo esegue il pilota automatico.
   Da programmare eventuali incrementi `.osc.gz` **solo dopo** la
   definizione dell'indice e dei controlli di replica.

## Ricostruzione

Scaricare tutti gli asset dalla release della stessa data, quindi:

```sh
cat italy-YYYYMMDD.osm.pbf.part-* > italy-latest.osm.pbf
sha256sum italy-latest.osm.pbf
```

Confrontare il risultato con `manifest.json.sourceSHA256` (campo `sha256`);
verificare anche gli SHA256 dei singoli chunk prima di ricostruire.

## Confini espliciti

- Il PBF è l'intera sorgente OSM Italia, non il catasto completo di sentieri,
  vie di arrampicata, rifugi CAI e sezioni CAI.
- OpenClimbing deriva da OSM: non sommare le due fonti come record indipendenti.
- Source ID `node/way/relation`, geometrie e tag vanno conservati
  dall'estrattore; niente merge di entità per omonimia.
- Nessuna promozione automatica G1/G2 o SEO dal solo archivio.
- La fase 2 deve creare un indice persistente selettivo, estrattori condivisi
  per verticale, manifest di deduplica/coverage e quality gate secondo
  `AGENTS.md`, `MODELLO_METADATI_E_LAYOUT.md` e `FONTI_ESCURSIONISTICHE.md`.
- L'archiviazione di snapshot storici va governata con politica di retention,
  controllo dei costi/quote GitHub e riuso degli asset prima di schedulare
  download ricorrenti.
