# Cima Becco — Ferrate nel catalogo OSM Italia (audit nazionale G0)

**Data e fonte:** 29 novembre 2026, snapshot Geofabrik Italy / OpenStreetMap, PBF originale archiviato e indice SQLite/RTree Geofabrik `geofabrik-italy-index-g0-20261129`. Licenza ODbL 1.0, © OpenStreetMap contributors.  
**Esecuzione completata:** [GitHub Actions #46275795007](https://github.com/MatteoCurro/cima-becco/actions/runs/46275795007).  
**Report e geometrie originali:** [Release G0](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-ferrata-relations-g0-20261129), asset `summary.json`, `source-relations.json`, `physical-source-lines.geojson`.  
**Norme:** `AGENTS.md` e `docs/MODELLO_METADATI_E_LAYOUT.md` §§1, 8, 12, 30–32. **Dati di fonte G0**, non nuove schede G1/G2.

## Censimento verificato sul database nazionale

| Tipo di evidenza | Numero | Interpretazione corretta |
|---|---:|---|
| Way OSM con tag candidati a tratto fisico ferrata | **1.243** | Segmenti/way, NON ferrate uniche |
| Way con geometria completa | **1.243** | Linee originali mappate, non verifica di cavo percorribile |
| Way con grado sulla way | 984 | Grado OSM originale, non scala A–F derivata |
| Way con un nome | 622 | Possibili alias o denominazioni, non sempre nome di via |
| Componenti sorgenti connesse da ID nodali identici | **664** | Non prova 664 ferrate; 482 isolate e 182 multi-way |
| Relazioni OSM pertinenti, incluse escursionistiche | **409** | Relazioni nominali o contenenti tratto ferrata |
| Relazioni `route=via_ferrata/ferrata` | **34** | Dichiarazioni OSM di itinerario, non tratti fisici |
| Relazioni con almeno una way candidata ferrata | **378** | 344 `hiking`, 32 `via_ferrata`, 2 `climbing` |
| Relazioni miste ferrata + altri way | **284** | Il sentiero normale mantiene il proprio tipo anche nella relazione |
| Relazioni ferrata dichiarate senza way fisica candidata | 2 | Possibile modellazione solo di itinerario/documento |
| Relazioni ferrata dichiarate con più componenti tecniche disconnesse | 10 | Vietato congiungere con linee sintetiche |
| Way con almeno una relazione padre indicizzata | 900 | La relazione può essere hiking e non la singola ferrata |
| Way con relazione padre esplicitamente ferrata | **125** | Appartenenza di fonte, non sameAs canonico |
| Way senza alcuna relazione padre indicizzata | **343** | Resta nel catalogo come segmento di fonte autonomo |
| Way senza relazione padre dichiarata ferrata | **1.118** | NON equivalgono a 1.118 ferrate ignote |
| Dossier G2 esistenti comparati | 17 | 15 hanno candidature OSM per nome e riferimento di tour; sameAs=0 |

**Il rapporto tra route OSM e ferrata fisica è molti-a-molti.** Una ferrata fisica può avere più way e può stare anche in relazioni hiking; un tour può attraversare più tratti fisici. La topologia a nodo uguale dimostra soltanto connessione del grafo OSM, NON continuità di cavo, sicurezza o identità della ferrata.

### Differenze fra le due estrazioni OSM preesistenti

OpenClimbing (derivato OSM) registra 1.292 oggetti ferrata-correlati: 1.156 way, 110 relation, 26 node. Il crosswalk esatto sul nuovo indice Geofabrik ha trovato **1.266 ID su 1.292**, con 26 non selezionati dai filtri presenti; fra questi **25 node e 1 relation**. Altri 78 ID risultano indicizzati con categoria diversa da ferrata (in larga parte documenti di itinerario, non prove di nuova ferrata).

Questi sono **due filtri sullo stesso OSM**, non due cataloghi geograficamente indipendenti. Per questo il conteggio 1.243/1.156 e il rapporto 34/110 non vanno interpretati come lacune o duplicati senza confrontare ID, ruolo e tag. Per la prossima rigenerazione dell'indice nazionale valutare l'aggiunta controllata dei filtri per marker `n/via_ferrata`, `n/via_ferrata_scale` e identificativi relazione assenti; fino ad allora mantenere i record OpenClimbing non indicizzati, **senza inventare che siano stati cancellati da OSM**.

## Contratto delle relazioni prodotto

`scripts/audit_ferrata_osm_national_index_g0_v1.py` legge il solo SQLite nazionale già pubblicato nella Release, senza nuove query Overpass o ricostruzione PBF:

1. Recupera le way con `primary_category=ferrata_physical_candidate`; conserva tipo, grado, versione, fonte, nodo originale, geometria e lunghezza 2D **etichettata GIS** (NON sviluppo tecnico). La componente topologica è ottenuta per **ID OSM di nodo identico**, senza snap per vicinanza.
2. Recupera le relation con `route=via_ferrata/ferrata`, quelle nominate ferrata/Klettersteig e **tutte le relazioni padri dirette** delle way attrezzate, incluse le hiking.
3. Conserva i membri di relazione originali in ordine e con ruolo, con distinzione `physicalFerrataWayOsmIds`, `ordinaryOrUnclassifiedWayOsmIds`, `nestedRelationOsmIds`, nodi e non indicizzati. L'appartenenza `parentRelationSourceIds` non implica `sameAs`.
4. Calcola `exactNodeSourceComponents` e `sourceComponentIds` per relazione: sono **gruppi fisici sorgente**, non schede autonome.
5. Confronta esattamente i 1.292 ID OpenClimbing, mantenendo spiegate le esclusioni del filtro; prepara per i 17 G2 solo candidature per nome + distanza dal **riferimento del tour**, senza assegnare attacco, uscita o identità.
6. Produce GeoJSON source-only **separato** dai dossier G2: tutti i 1.243 tratti OSM sono linee originali con ID e grado originali, parent relations e componente; non sono una rete destinata alla navigazione. La licenza e l'attribuzione sono sempre da preservare.

Nessun campo pubblico di sicurezza/operatività, chiusura, orari, accesso o topografia del cavo viene dedotto automaticamente. **0 nuovi G1, 0 nuovi G2, 0 sameAs fisici verificati**, nessuna modifica diretta alle 17 schede G2 o alla SEO.

## Prossima iterazione di consolidamento

**A. Relazioni OSM → candidate identità canoniche.** Integrare gli ID/ruoli e le 664 componenti nel registro nazionale PR #181 ormai disponibile su main, sostituendo il solo matching nominale con prove di membership e geometria; usare il report completo invece di reinterrogare OSM. Identificare quando più way sono la stessa `sourceComponentId` e tenere distinta `sourceComponentId` dall'`atlasId`. Aggiungere golden cases e falsi positivi.

**B. Confronto con fonti indipendenti.** Per 15 dossier su 17 con candidatura OSM, incrociare l'ente turistico, eventuale geometria di tour e nomi tecnici; la coincidenza di nome e prossimità non è accettazione G1/G2. Per VieFerrate (249 articoli) e registri Veneto/Cortina accettare `sameAs` solo con identità territoriale provata e fonte non derivata da OSM; mantenere `rejected` e `ambiguous` per evitare ricomparse.

**C. Consultazione cartografica prudente.** Creare un overlay MapLibre opzionale «Tratti ferrata mappati in OSM · G0» caricato a richiesta, non 1.243 marker di ferrate distinte. Disegnare le 1.243 linee originali con legenda esplicita e click verso riferimento OSM; non dare indicazioni di percorso o mappa completa di avvicinamento/rientro. Le 17 G2 canoniche rimangono pin/dossier separati e l'overlay non genera SEO.

**D. Release graduale.** Solo dopo acceptance gate per ID, geometria, provenienza e fonti specifiche, convertire prove G0 in link tipizzati G1 e dossier G2. Usare l'unico `DetailLayout` (42/58 desktop) e `AlpineAtlasMap` con QA responsive e limiti di caricamento mobile; non modificare importer di rifugi, trekking, CAI o climbing.

**Ripetibilità:** ogni refresh usa release e hash già presenti; confronta count per famiglia, non azzera il vecchio stato su cali anomali, emette artefatto QA e report di differenze, poi pubblica solo i contenuti che superano i gate.
