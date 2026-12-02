# Cima Becco — Ricognizione nazionale copertine falesie in due lotti (G0)

Data: 30 novembre 2026. **Obiettivo:** scandire tutte le falesie `kind=site` georeferenziate del catalogo G1 in **due lotti** con risultati di fonte separati dai dati editoriali. Nel catalogo al momento del pilota erano **505**.

## Fonte e strumenti

- `scripts/fetch_climbing_cover_national_g0_v1.py`: ordinamento deterministico degli ID G1; split per `index%2` (0/1); solo richieste di metadati, nessun download di JPEG. `commons` usa il MediaWiki Action API con ricerca nominale nel namespace File e metadati `imageinfo`. `wikidata` usa `wbsearchentities` solo per identità nominali *candidate*, seguite da `P18` e, in mancanza, `P373`; il QID **non** è un crosswalk verificato e viene preservato come indicatore di ricerca. `openverse` usa API immagini con query nominale, esclusione delle licenze NC/ND, numero limitato di interrogazioni per il rispetto del rate limit anonimo. URL originali e thumb vengono riportati separatamente.
- `scripts/build_climbing_cover_national_review_g0_v1.py`: pagina HTML indipendente, con filtri, anteprime, visual review per foto e download JSON. Quattro possibili valutazioni: **parete esatta / parete vicina / scarto / incerta**. Nessuna decisione promuove G1 o pubblica immagini. La licenza rimane da verificare sulla fonte anche dopo il voto.
- `.github/workflows/climbing-cover-national-candidates-g0-v1.yml`: matrice parallela 0 e 1, senza permessi di scrittura. Conserva `candidates.json` e `review.html` in artifact di **14 giorni**. Lancio su PR modificando i file del motore o manualmente su `main`.

## I due lotti

Lotto 0 e lotto 1, entrambi circa 250 siti: ogni sito G1 è scansionato una sola volta nella ricognizione (non esiste una copertina garantita per ogni sito). Il workflow esegue al massimo **70 interrogazioni Openverse per lotto** per evitare un uso improprio dell'API anonima. Gli altri siti ricevono ricerca Commons e Wikidata. L'assenza di un candidato Openverse dove non interrogato **non significa** che non esistano foto.

I tentativi falliti sono conservati come `requestErrors`, non confusi con siti senza foto. Le fonti esterne possono essere lente, non rispondere o bloccare le richieste automatiche. Misurare separatamente: siti interrogati, siti con risultati, associazioni candidate per fonte, errori, totale siti con copertura editoriale **effettivamente verificata**.

## Ranking e sicurezza editoriale

- Foto di parete esatta = candidata copertina.
- Parete di zona = possibile *copertina ambientale*, con etichetta distinta e prova di contesto locale. La vicinanza o il nome di un QID non bastano per attribuire l'identità di un luogo.
- Strade, edifici, soggetti non-rocciosi, foto generiche = scarto. Le parole nel filename danno solo un punteggio preliminare, non sono un classificatore visivo.
- `licenseDeclaredOnly:true`, `rightsVerified:false`, `depictsCragVerified:false` e `publicationAllowed:false` su ogni singola candidata; `qualityGate=G0` sul manifest.
- La licenza CC in un indice terzo non è garanzia: controllare la pagina della fotografia, autore originale, variante, derivazioni, attribuzione e limitazioni.
- Non sincronizzare manifest, query o report dentro `public/` o `dist/`. **Nessun aggiornamento automatico delle hero** da questi rapporti.

## Fonti non importate direttamente

- **Flickr**: un utilizzo commerciale dell'API richiede autorizzazione, e la licenza del singolo file resta vincolante. Cercare tramite Openverse finché sono rispettati termini e limiti.
- **Mapillary**: il Graph API richiede credenziali e condizioni d'uso specifiche; non fingere una raccolta senza token. Il progetto ha già un adattatore G0 per suoi metadati, da attivare solo con configurazione autorizzata.
- **Google Immagini / Street View**: ricerca per individuare una fonte e contattare il fotografo, **non** archivio autorizzato al download di massa. Nessun prelievo da URL Google per creare copertine.
- **OSM**: il catalogo locale G1 non conserva direttamente il crosswalk fra ogni falesia e gli OSM object ID. Non collegare un tag `image` o `wikimedia_commons` di un oggetto OSM per sola prossimità. I metodi `P18/P373` e i nomi fotografici Commons sono acquisiti separatamente; importare media OSM per singolo oggetto solo dopo crosswalk esatto.

## Esecuzione / verifica

```bash
python -m unittest discover -s tests -p test_climbing_cover_national_g0_v1.py -v
python scripts/fetch_climbing_cover_national_g0_v1.py --shard 0 --output build/cover-national/lot-0/candidates.json
python scripts/fetch_climbing_cover_national_g0_v1.py --shard 1 --output build/cover-national/lot-1/candidates.json
python scripts/build_climbing_cover_national_review_g0_v1.py --source build/cover-national/lot-0/candidates.json --output build/cover-national/lot-0/review.html
```

La selezione umana già consegnata (62 valutazioni, di cui 15 «adatta», 39 scarto e 8 incerte) è conservata separatamente nella PR #234 e può essere importata in fase di riconciliazione editoriale. **Non confondere 505 candidate possibili con 505 fotografie pubblicabili**.
