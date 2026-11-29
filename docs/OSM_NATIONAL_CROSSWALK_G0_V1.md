# Crosswalk G0: cataloghi esistenti vs indice Geofabrik nazionale

L'indice OSM nazionale è stato realmente creato nella release
[geofabrik-italy-index-g0-20261129](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-italy-index-g0-20261129):
**1.788.945 oggetti OSM**, 1.752.810 con indice spaziale, 739.416
riferimenti di membri di relazioni, SQLite compresso 510.614.942 byte.
Quality gate **G0**, senza pagine SEO o routing.

## Passo successivo G0: crosswalk sugli identificativi esatti

Script `scripts/audit_national_osm_crosswalk_g0_v1.py` e workflow
`audit-national-osm-crosswalk-g0-v1.yml`:

- Scaricano *solo* l'indice G0 già pronto, non i 2,1 GB originari e non
  interrogano Overpass.
- Verificano la ricostruzione del file zstd e SHA256 del manifest.
- Leggono i JSON sorgente CimaBecco già presenti: inventari
  OpenClimbing/falesie, ferrate, candidati escursioni e riferimenti SAT.
- Risolvono esclusivamente chiavi OSM inequivocabili:
  `osm:way:123`, `way/123`, URL OSM o coppia `osmType/osmId`.
  I tipi `way`, `node` e `relation` sono sempre separati.
- Producono per ciascun catalogo `sourceReferencesUnique`,
  `foundInNationalIndex`, `notIndexedByCurrentTagFilters`, distribuzione
  delle categorie OSM e massimo 40 esempi mancanti.
- Producono un resoconto globale di chiavi distinte, deduplicando le
  ripetizioni fra cataloghi **senza unire** le entità reali per nome.
- Il report resta G0, mai pubblicato in `public/data`; la release
  indipendente lo rende disponibile agli importer specialistici.

**Attenzione:** `notIndexedByCurrentTagFilters` **non** significa
«elemento mancante in OSM», né «nuova falesia». Può significare che
il filtro nazionale G0 non seleziona il tag, o che il riferimento è
assente dallo snapshot. I record OSM derivati da OpenClimbing vanno
considerati la stessa filiera di fonte. Nessuna appartenenza
falesia→settore→via viene inventata dalla coincidenza geografica.

Il QA G1 successivo separerà:
1. ID OSM esatti → stessa identità di *sorgente*;
2. parent/relazioni di fonte esplicite → prova di relazione quando coerente;
3. geometrie e nomi → soli candidati per revisione;
4. dati ufficiali CAI/SAT/archivi ferrate → identità editoriale e G2
   dopo controlli di qualità e licenza.

Restano vincolanti AGENTS.md, la Bibbia `MODELLO_METADATI_E_LAYOUT.md`
e `FONTI_ESCURSIONISTICHE.md`. I report G0 **non**
modificano gli importer in corso o le pagine pubbliche.
