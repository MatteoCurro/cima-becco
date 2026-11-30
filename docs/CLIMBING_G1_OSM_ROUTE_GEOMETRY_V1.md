# GPS delle vie e aree organiche dei settori — bridge G1

**30/11/2026** — Integra il modello canonico di `docs/MODELLO_METADATI_E_LAYOUT.md`;
non sostituisce la gerarchia delle vie, non cambia slug, foto-topo o schede.

## Stato iniziale misurato

L'esportazione SQLite ufficiale OpenClimbing, derivata da OSM, contiene
**3.111 nodi italiani `route` / `route_bottom` con coordinate** nell'estrazione
elaborata. NON significa che siano tutte vie esistenti fisicamente, che
siano tutte già nel catalogo Cima Becco o che l'inizio della via sia garantito.

Le 41 associazioni G1→OSM di `climbing-photo-topos-approved-v1.json` sono
già state riconciliate editorialmente sulle foto Commons. Attraverso
**quegli stessi identificativi OSM esatti**, il nuovo importatore
`scripts/materialize_climbing_route_osm_points_v1.py` recupera
**41 punti originali**, mantenendo URL OSM, ruolo del nodo, distanza dalla
falesia sorgente e `sectorId` gerarchico G1. Sono in quattro falesie:
- Castel Badia, Sektor A: 7
- Sass de Stria, Sport Sector: 26
- Pietra di Bismantova, Pilone Giallo: 6
- Landro, Settore 4: 2

Il generatore registra nel report QA i casi non corrispondenti, i nodi
mancanti, le coordinate fuori regione e le distanze incongruenti >1500m.
Non crea nuove vie né trasforma un centro geometrico in un attacco.
Le coordinate sono osservazioni OSM di nodi `route_bottom` o `route`;
le fotografie hanno coordinate 2D normalizzate e non sono proiettabili
direttamente sulla mappa.

## UI e geometria organica

- Dossier G1: `ClimbingCuratedPage` carica un manifest addizionale di soli
  punti già verificati, indipendente da `climbing-curated-public-v1.json`.
- `ClimbingCuratedDossier` passa al componente condiviso `AlpineAtlasMap`
  i punti individuali, con nome/grado/settore e collegamento alla relativa via.
- `verifiedSectorEnvelope` già implementa convex hull, margine e
  smussamento Chaikin: richiede almeno **tre coordinate differenti** nello
  stesso settore, controlla raggio, area ed effettiva inclusione dei punti.
  Non disegna automaticamente settori senza prove e non sostituisce
  un perimetro roccioso reale.
- Risultato del primo lotto: **3 settori con superfici indicative**
  (Castel Badia, Sass de Stria, Pietra di Bismantova); Landro mostra solo
  i due nodi verificati. I colori indicano raggruppamenti, non proprietà
  geografiche della parete.
- Si riusa MapLibre, stile satellite, popup dei punti e lo switch
  Foto e vie / Mappa satellitare. La mappa non ha un suo scroll indipendente.

## Ricerca fotografica

Restano separati:
- i 4 file Commons con 41 linee pubblicate;
- i 95 file / 674 associazioni fotografiche OSM del precedente audit G0,
  da verificare individualmente;
- le 256 foto candidate Commons nei dintorni di 42 falesie delle 60 pilota,
  ancora non dimostrate come foto della parete.

Al prossimo lotto, recuperare i riferimenti fotografici per
OSM `wikimedia_commons`, `image` e `mapillary` nelle relazioni
falesia/settore, poi usare il motore G0 di foto geolocalizzate con
metadati e orientamento (Mapillary + Panoramax + Commons).
Un punto GPS della via non significa che una fotografia vicina mostri
la parete. Attribuzione di immagine a settore e pubblicazione hanno
un gate editoriale separato.

## QA

La workflow `climbing-route-osm-points-v1.yml` scarica il SQLite
ufficiale, testa la riconciliazione exact-ID, scrive il report GPS e
committa **solo** il manifest dei 41 punti sul branch PR.
Gli unit test TypeScript e Playwright coprono il parser e la vista
satellitare. Il merge non deve avvenire prima di compilazione
TypeScript, Vitest e Chromium/WebKit verdi.
