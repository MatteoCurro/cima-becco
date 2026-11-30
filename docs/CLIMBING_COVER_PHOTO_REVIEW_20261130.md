# Cima Becco — revisione copertine falesie (30 novembre 2026)

## Distinguiere fotografie della parete da foto-topo

La foto *hero/cover* ritrae la falesia, la parete o una panoramica in cui sia chiaramente riconoscibile il luogo. **Non** contiene necessariamente una linea di arrampicata. La foto-topo è il supporto di precise annotazioni 2D su una specifica immagine e non va scambiata con una copertina.

La scheda dovrà dare precedenza a una copertina **verificata**, indipendentemente dal numero di linee fotografiche approvate. Quando non esiste una copertina verificata, il fallback astratto resta preferibile a una foto attribuita male.

## Inventario pilota reale

Workflow `climbing-photo-engine-pilot-v1.yml`, run `46404543864`:

- 60 falesie pilota, 505 punti falesie con coordinate nell'archivio G1;
- 213 candidate Wikimedia Commons + 82 Panoramax = 295 **fotografie candidate distinte**;
- 43/60 falesie con almeno una foto entro la finestra geografica del pilota;
- i conteggi di orientamento (47 compatibili, 47 incompatibili, 233 senza heading) riguardano **associazioni foto-falesia**, non singole foto univoche; il medesimo file può comparire per più luoghi limitrofi.

**Avvertenza sul rumore**: il raggio fino a 5 km utilizzato nella riconciliazione genera frequenti falsi positivi (persone, insetti, pannelli e paesaggi non rappresentativi). Un titolo simile, un geotag o un azimut coerente da soli non autorizzano la pubblicazione. Escludere automaticamente dalla priorità `orientation_conflict`; mantenere gli altri come candidati, non come confermati.

## Nuova procedura di revisione

1. Eseguire il workflow `Climbing oriented photo engine - G0 pilot (60 sites, no publishing)`, che non effettua commit sul catalogo.
2. Scaricare l'artifact `climbing-photo-engine-g0-pilot-60` e aprire `review.html` in un browser.
3. Per ciascuna falesia valutare visivamente il possibile abbinamento: «È la falesia», «Da scartare», «Non so». Lasciare note su settore, parete e punto di vista. Le foto Panoramax sono risolte tramite il link al singolo item STAC, con anteprima se disponibile.
4. Esportare `cimabecco-cover-review-g0.json` e conservare la revisione fuori da `public/` e da `dist/`.
5. **Secondo gate**: verificare licenza per *singola foto*, autore e attribuzione, corrispondenza geografica/visiva e fonte. Solo dopo si potrà produrre un manifest distinto `climbing-cover-photos-approved-v1.json` con crosswalk esplicito `siteId -> imageId`.
6. Un successivo intervento frontend userà il manifest delle *copertine* nelle hero e nell'indice, lasciando intatte le foto-topo, le vie, le coordinate e i permalink.

La valutazione visiva non equivale a verifica dei diritti, e l'export G0 non può essere collegato direttamente alla pubblicazione.

**Non modificare** `climbing-photo-topos-approved-v1.json`, `climbing-curated-public-v1.json` o la gerarchia G1 per questa revisione.


## Feedback editoriale G0 del 30 novembre 2026

Il file `data/snapshots/climbing-cover-user-review-20261130-g0.json` conserva le **62 decisioni visuali** fornite tramite la pagina di review (codici: `c=commons`, `p=panoramax`, `a=adatta`, `s=scarta`, `i=incerta`). Esito: **15 adatte**, **39 scartate**, **8 incerte** su **9 falesie**, 11 fotografie sorgente distinte fra gli abbinamenti positivi, **6 siti con almeno una proposta positiva**. Nessuna decisione promuove G0 a G1 né conferma i diritti. Gli altri candidati non presenti nell'export restano non valutati, non implicitamente scartati.

### Correzione del criterio per la foto copertina

A. `exact-crag`: parete/settore identificato realmente con fonte e riscontro visuale; ideale hero e galleria.

B. `local-rock-context`: **roccia o parete nell'immediato contesto della falesia**, ma non lo stesso soggetto, quando il rapporto territoriale è esplicito, non solo il raggio. Si può usare come *immagine ambientale* («pareti nei dintorni»), mai come topo o come «fotografia della falesia X» senza identificazione. Conservare `depictedSiteId` separato da `displaySiteId` (nel futuro manifest), tipo relazione, distanza, confidenza e fonte. Ricerca immagini a 5 km solo G0; il raggio non basta per il riuso.

C. `reject`: strade, edifici, persone come soggetto, vegetazione, elementi generici o soggetti distinti. Esempi dal feedback: vigneti di Airale, sequenze stradali Panoramax di Castel Badia.

**Cross-site da non pubblicare come foto esatta:** Sass de Bèita (Andraz) proposta per Sass de Stria circa 1,78–1,79 km; Sass de Stria proposta per Andraz circa 1,95 km. Si tratta di pareti differenti: un «adatta» del revisore significa *immagine di contesto accettabile*, non identità del luogo. Andraz–Sass de Bèita è corroborato da fonti territoriali. La foto di Buti Monte Serra giudicata adatta è `orientation_conflict` (~94°) nell'audit: non bocciarla automaticamente per il solo heading, ma richiedere verifica della parete e della licenza della singola foto.

### Ordine delle fonti aggiuntive, senza nuove duplicazioni

1. **Riutilizzare l'importatore già esistente `scripts/enrich_alpine_photos.py`** per logiche di `Wikidata P18/P373`, identificativi OSM `image`/`wikimedia_commons` e categorie Commons. Per falesie usare identità corretta, mai omonimia; Commons fulltext e `depicts P180`, non solo geosearch.
2. **Openverse** per ricerche nominali e sinonimi IT/EN/DE, limitando alle licenze commercialmente riutilizzabili e con attribuzione verificata. Deduplificare rispetto a Wikimedia con ID e URL originali.
3. **Wikimedia Commons**: file col nome della parete, `P18`, categorie `P373`, `depicts P180`, `sourceIds` dai dati già archiviati. La ricerca geografica è solo fallback, con filtro semantico su roccia/parete.
4. **Panoramax**: secondo piano per foto copertina. Orientamento e distanza utili per *proporre*, non sufficienti. Scartare proposte con soggetto prevalentemente stradale, mantenere solo vista reale della roccia; verificare licenza per istanza/item.
5. **Mapillary**: ulteriore fonte di street-level imagery solo nel rispetto dei termini API/attribuzione. **Google Immagini** è ricerca/individuazione delle fonti, **non** fonte di diritto di riuso né archivio da scaricare. Eventuale foto del sito di arrampicata si riusa solo se concessa in licenza esplicita, anche se Google la trova.
6. **Flickr**: le foto CC possono risultare anche tramite Openverse; API ufficiale e condizioni commerciali da valutare prima di attivare un crawler diretto. Nessuno scraping indiscriminato.

**Copertura misurata:** ultimo pilota: 351 immagini sorgente candidate, 46/60 falesie con un candidato geografico, **non** 46 con foto adatta; 505 falesie con coordinate nell'archivio G1. Sul totale non si possono oggi affermare percentuali di copertine valide con rigore: la verifica umana riguarda solo 9/60 siti (con selezione non casuale) e 62 associazioni. Occorre un secondo lotto rappresentativo, stratificato per regione e densità di candidati, con metriche distinte `sitesWithExactCover`, `sitesWithLocalRockContext`, `onlyFalsePositives`, `rightsVerified`, `licenseIncompatible`. Pubblicare solo i due primi stati dopo riscontro dei diritti, e differenziando l'etichetta delle immagini contestuali.

I materiali G0 rimangono nel repository ma NON sono input di `dist` o del manifest pubblico delle copertine. Le selezioni servono per migliorare il ranking e la checklist di revisione, non per un classifier che presuma attendibile la vicinanza.
