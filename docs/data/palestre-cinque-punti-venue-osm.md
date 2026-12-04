# Palestre: cinque posizioni OSM dirette

Revisione del 4 dicembre 2026: geometrie originali controllate di nuovo dalla API OSM. Dati applicati solo dove ID e indirizzo coincidono e `position` era ancora nullo; i 114 punti precedenti restano invariati. Non costituisce prova del punto d'ingresso. ODbL: mantenere l'attribuzione ai contributori OpenStreetMap. Nessuna coordinata presa da Google o da terzi.

La fonte posizionale è l'API OpenStreetMap originale, non la pagina usata per trovare l'identificatore. L'oggetto è nominato e ha `sport=climbing`. I centroidi delle tre sagome sono stati calcolati dai nodi ufficiali e verificati all'interno del poligono; per i due nodi sono usate le coordinate pubblicate.

```json
{
  "it-gym-0044": {
    "catalogAddress": "Via Giovanni Livraghi 25, 20126 Milano",
    "position": {
      "lat": 45.5162183,
      "lng": 9.2225754,
      "source": "https://www.openstreetmap.org/node/5961900633",
      "license": "ODbL"
    },
    "evidencePrecision": "named gym point from OpenStreetMap",
    "officialEvidence": [
      "https://mangaclimbing.it/"
    ],
    "osmApi": "https://api.openstreetmap.org/api/0.6/node/5961900633.json"
  },
  "it-gym-0003": {
    "catalogAddress": "Via Paolo Braccini 18, 10141 Torino",
    "position": {
      "lat": 45.0598852,
      "lng": 7.654151,
      "source": "https://www.openstreetmap.org/way/165613095",
      "license": "ODbL"
    },
    "evidencePrecision": "building polygon centroid inside the mapped climbing centre",
    "officialEvidence": [
      "https://centroarrampicatatorino.org/"
    ],
    "osmApi": "https://api.openstreetmap.org/api/0.6/way/165613095/full.json"
  },
  "it-gym-0040": {
    "catalogAddress": "Via Palade 74, 39012 Merano",
    "position": {
      "lat": 46.6604545,
      "lng": 11.1552815,
      "source": "https://www.openstreetmap.org/node/6386760674",
      "license": "ODbL"
    },
    "evidencePrecision": "named gym point from OpenStreetMap",
    "officialEvidence": [
      "https://www.merano-suedtirol.it/it/merano/attivita-relax/sport-tempo-libero/rid-c009cadd922c489eb4fa1738650cb1dd-p-.html",
      "https://alpenverein.it/huetten-hallen-wege/kletterhallen/"
    ],
    "osmApi": "https://api.openstreetmap.org/api/0.6/node/6386760674.json"
  },
  "it-gym-0065": {
    "catalogAddress": "Via Enrico Fermi 130, 21040 Uboldo",
    "position": {
      "lat": 45.6147308,
      "lng": 8.9904086,
      "source": "https://www.openstreetmap.org/way/418070443",
      "license": "ODbL"
    },
    "evidencePrecision": "building polygon centroid inside the mapped climbing centre",
    "officialEvidence": [
      "https://stoneageclimb.it/contatti/",
      "https://stoneageclimb.it/"
    ],
    "osmApi": "https://api.openstreetmap.org/api/0.6/way/418070443/full.json"
  },
  "it-gym-0074": {
    "catalogAddress": "Località Sopiazes 9, 32043 Cortina d’Ampezzo",
    "position": {
      "lat": 46.543717,
      "lng": 12.1298153,
      "source": "https://www.openstreetmap.org/way/597672672",
      "license": "ODbL"
    },
    "evidencePrecision": "building polygon centroid inside the mapped climbing centre",
    "officialEvidence": [
      "https://cortina360.it/palestra-di-arrampicata/",
      "https://cortina360.it/veneto-lead-cup-2025/"
    ],
    "osmApi": "https://api.openstreetmap.org/api/0.6/way/597672672/full.json"
  }
}
```
