# Geofabrik Italia — indice nazionale OSM G0 (29/11/2026)

**Stato**: pipeline isolata di indicizzazione nazionale, senza side effect su
`public/data`, `src`, frontend, URL, sitemap o altre GitHub Actions.
Snapshot originale durevole:
[geofabrik-italy-20261129](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-italy-20261129).
La nuova pipeline deve produrre una **release distinta** `geofabrik-italy-index-g0-20261129`.
Non dichiarare che l'indice esiste prima del completamento reale della GitHub Action.

## Perché questa architettura

Non tenere gli oltre 2 GB del PBF in Git history o sul browser. Ricostruire il
PBF dai quattro chunk della GitHub Release dopo verifica di **ogni SHA256**
e dello SHA256 completo (più MD5 originario); usare `osmium tags-filter` per
estrarre per tag conservando **i nodi e way referenziati** (senza `-R`).
`pyosmium` con posizione dei nodi originale produce un unico file SQLite
interrogabile, con RTree per bbox, geometrie e nodi/ruoli, eventualmente
scaricabile in batch dagli importer. Non si usa un nuovo servizio a pagamento.

## Tipologie censite (separate e non equivalenti)

| Fonte OSM | Categoria G0 | Nota |
|---|---|---|
| way `highway=via_ferrata`, `via_ferrata=yes`, `via_ferrata_scale` | `ferrata_physical_candidate` | Tratto fisico ≠ itinerario con percorso coerente |
| relation `route=via_ferrata/ferrata` | `ferrata_route_relation` | Conserva tutti i membri e ruoli |
| way `highway=path/footway` o tag escursionistici | `trail_physical_candidate` | Include infrastruttura urbana: non equivale a sentiero CAI |
| relation `route=hiking/foot` | `hiking_route_relation` | Non implica ufficialità o continuità |
| `climbing=route` | `climbing_route_candidate` | Nome/grado possono mancare |
| `climbing=crag/area/sector/boulder/rock/wall` | `climbing_site_candidate` | Settore ≠ falesia; gerarchia da riconciliare |
| `sport=climbing` senza classificazione esplicita | `climbing_site_unclassified` | Evitare equiparazione falesia/palestra |
| `natural=cliff` | `cliff_not_necessarily_climbing` | Parete non prova arrampicabilità |
| `tourism=alpine_hut/wilderness_hut` | `mountain_shelter_candidate` | CAI è fonte esterna da allineare |

Le way referenziate da relazioni ma non classificabili con questi tag
restano `route_member_way`, **non** vengono promosse a sentieri. Un'unica
way può avere due categorie osservate (ferrata fisica + trail): non
corrispondono a due entità fisiche diverse.

## Schema SQLite

- `objects(kind,osm_id)` è la PK stabile **del riferimento OSM**;
  `primary_category`, `categories_json`, `tags_json`, `name`,
  `version`, `source_updated_at` preservano tipo e provenienza.
- `geometry_zlib`: coordinate OSM delle way originali, in ordine; `null`
  per geometria incompleta; `osm_node_ids_zlib`: lista esatta nodi della way.
  Entrambi sono JSON compresso zlib, senza alterare topologia e sensi.
- `relation_members(relation_osm_id,ordinal,member_kind,member_osm_id,role)`:
  identificativi sorgente, ruolo e ordine originali della relation.
  **Non deduce** un'unica linea percorribile o un legame falesia→via.
- `object_rtree(id,minlon,maxlon,minlat,maxlat)` referenzia `objects.rowid`.
  Per way usa bbox su geometria realmente completa; per relation non crea un
  perimetro sintetico. Per node usa coordinate sorgente.
- `metadata`: snapshot, SHA del PBF nazionale, licenza, quality G0 e
  `publishable=false`.
- `report.json` riporta i conteggi effettivi, categorie, georeferenziazione,
  geometrie incomplete e membri non presenti come candidati indicizzati.

Query d'esempio in una copia locale del database:

```sql
SELECT kind, osm_id, name, tags_json
FROM objects
WHERE primary_category = 'ferrata_physical_candidate'
ORDER BY osm_id
LIMIT 100;
```

Una relazione può essere esaminata senza inferire il routing:

```sql
SELECT ordinal, member_kind, member_osm_id, role
FROM relation_members
WHERE relation_osm_id = 123456
ORDER BY ordinal;
```

Ricerca spaziale per bbox (lon min,max e lat min,max):

```sql
SELECT o.kind, o.osm_id, o.primary_category, o.name
FROM object_rtree r
JOIN objects o ON o.rowid = r.id
WHERE r.maxlon >= 11.5 AND r.minlon <= 12.0
  AND r.maxlat >= 46.3 AND r.minlat <= 46.6;
```

## Esecuzione autonoma e gate

1. `index-geofabrik-italy-g0-v1.yml` è workflow sperimentale indipendente,
   attivato nel branch dedicato; nessun cron finché il primo pilot non è verde.
2. Installazione Osmium/pyosmium e unit test offline (incluso vero XML OSM).
3. Download della Release completa, controllo hash per parte e file totale.
4. `osmium tags-filter` con
   `scripts/geofabrik_osm_filters_g0_v1.txt` e reference completeness.
5. Costruzione SQLite/RTree da streaming, conteggi e controllo integrità.
6. Compressione zstd, chunk e `index-manifest.json` con SHA per file;
   pubblicazione prerelease separata se tutti i gate sono verdi.
7. Mai scrivere database o estratti PBF in `public/` o nella Git history.
   In failure conservare lo snapshot sorgente e l'ultimo indice valido.

Per ricostruire il DB dopo la release, scaricare tutti i chunk, verificarne
gli SHA256 in `index-manifest.json`, quindi:

```sh
cat italy-outdoor-index-g0.sqlite.zst.part-* > italy-outdoor-index-g0.sqlite.zst
zstd -d italy-outdoor-index-g0.sqlite.zst -o italy-outdoor-index-g0.sqlite
```

## Fase successiva: riconciliazione e completamento

Il nuovo DB è **sorgente locale interrogabile** per gli importer, non
automaticamente la fusione fra tutti i cataloghi. Prima di G1/G2:
1. Crosswalk con le chiavi OSM esatte già presenti nell'Atlante; per
   OpenClimbing la filiera OSM è **la stessa**, non duplicare.
2. Confrontare ferrate OSM con G2 ufficiali e inventari di Vieferrate/SAT/CAI
   distinguendo vicinanza, way fisiche, relazioni e tracce certificate.
3. Collegare vie e settori solo se la sorgente fornisce una relazione
   gerarchica esplicita, altrimenti proporre candidate in review.
4. Per sentieri ricostruire un grafo con nodi OSM identici e segmenti
   fonte: niente raccordi geometrici fittizi e niente sentieri
   automaticamente ufficiali o sicuri.
5. Estendere con fonti esterne per metadati non mappati, status e fotografie
   licenziate; promuovere G1/G2 soltanto con gate editoriale.
6. Incremental updates Geofabrik diff / retention: progettare solo dopo
   il collaudo di questa prima versione.

Riferimenti: `AGENTS.md`, `docs/MODELLO_METADATI_E_LAYOUT.md` §§8,
12–18, 29–32; `docs/FONTI_ESCURSIONISTICHE.md`.
Osmium: https://docs.osmcode.org/osmium/latest/osmium-tags-filter.html
Pyosmium: https://docs.osmcode.org/pyosmium/latest/reference/Handler-Processing/
Licenza: https://www.openstreetmap.org/copyright
