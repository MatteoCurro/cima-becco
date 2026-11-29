# Arrampicata — crosswalk Garda Trentino ↔ inventario OSM (coda G0)

**Contratto:** `AGENTS.md`, Bibbia `docs/MODELLO_METADATI_E_LAYOUT.md` §§13–18, 30–32. Fase successiva alla PR #143 (schede individuali G0, 3.197 vie OSM preservate). Non modifica i dati già pubblicati, gli ID delle vie, il frontend o gli importatori di ferrate, trekking e CAI.

## Perché serve

Il censimento OSM/OpenClimbing contiene falesie, gerarchie esplicite, vie con e senza grado. Il pilot ufficiale Garda Trentino ha invece fatti di singole falesie (apertura dichiarata, esposizione, numeri e lunghezze), ma **non ha un punto della parete verificato**: alcuni numeri nelle pagine possono descrivere parcheggi o accessi. Unire i due insiemi per nome o distanza potrebbe trasferire una chiusura a una falesia sbagliata.

`scripts/reconcile_climbing_official_osm_g0_v1.py` prende due dataset **già verificati** e produce **solo indizi per la revisione**:

- **URL esatto della scheda ufficiale** presente nei tag OSM `website`, `contact:website`, `website:climbing`: evidenza esplicita interessante, ma serve comunque la verifica indipendente di identità e luogo.
- **Nome normalizzato identico**, senza URL specifico: indicazione debole per ricerca editoriale, mai `same_as`.
- URL di homepage, prefissi del sito, coordinate vicine e nomi simili **non** generano prova. Se lo stesso URL compare in due falesie OSM, o nome e URL sono in conflitto, la coda segnala l'ambiguità e non sceglie il vincitore.
- Le categorie `route`, `area`, `route_top` non sono candidate come `crag` per mera analogia di nome.

Gli ID di fonte rimangono distinti, i link esistenti alle vie sono intatti, e uno status `temporarily_closed` **rimane associato esclusivamente alla scheda ufficiale**, finché non si verifica l'identità. Un indizio di collegamento non autorizza né la pubblicazione della condizione di apertura né il G1/G2.

## Esecuzione riproducibile

```bash
python -m unittest discover -s tests -p test_reconcile_climbing_official_osm_g0_v1.py -v
python scripts/import_gardatrentino_climbing_g0_v1.py \
  --ids 8631,8676,8885,8878,8880,8892,8894,57261 --output build/climbing-official-source-g0
python scripts/reconcile_climbing_official_osm_g0_v1.py \
  --official build/climbing-official-source-g0/normalized.json \
  --inventory public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json \
  --output build/climbing-official-osm-crosswalk-g0
```

Il workflow `.github/workflows/climbing-official-osm-crosswalk-g0-v1.yml` esegue test offline e pilot reale su **otto URL ufficiali già verificati**, senza cron, senza commit e senza publish. Gli artefatti `review-candidates.json` e `report.json` restano in `build/` e in Actions per 14 giorni. Un 403, un nome ufficiale variato, un HTML incompleto o un G0 invalido causano errore di pilot, non fallback inventati. Un batch con **zero match** è un esito possibile e non giustifica allentare i gate.

## Contratto report e gate

Le righe sono una per scheda ufficiale. Stati: `explicit_url_same_name_review`, `explicit_url_name_conflict`, `ambiguous_explicit_url`, `name_only_lead`, `multiple_name_only_leads`, `no_candidate`. Ogni candidato contiene URL e ID OSM, chiavi dei tag da cui deriva il collegamento e `sameAsApproved=false`. Il report esplicita sempre `approvedIdentityLinks=0`, `crossSourceMerges=0`, `openingStatusesPropagated=0`, `publishedG1=0`, `publishedG2=0`, `seoPagesCreated=0`.

**Prossimo gate G1:** una falesia fisica può essere riconciliata solo dopo controllo della corrispondenza della specifica parete/settore, posizione reale, omonimie e documento indipendente; quindi associare slug stabile, alias e gerarchie riviste. **G2:** soltanto informazioni tecniche e territoriali specifiche, limitazioni datate, relazioni solide, descrizione originale e media con diritti verificati; revisionare SEO e interfaccia mobile 42/58 prima di indicizzare. L'assenza di dati non elimina la via.
