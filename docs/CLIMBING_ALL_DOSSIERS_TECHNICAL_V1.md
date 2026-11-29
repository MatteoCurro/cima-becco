# Arrampicata · catalogo nazionale completo di schede tecniche G0

Decisione 29/11/2026: **prima l'intera base fonte e le relazioni, poi G1/G2 per gli elementi verificati**, mai micro-batch da dieci vie/falesie come processo editoriale. Conforme alla Bibbia §§13–18,30–32 e alla PR #149.

## Data coverage e semantica

Le schede singole gia' pubblicate coprono tutti i 6.467 dossier documentali G0 del censimento: 3.197 vie OSM, 64 vie OpenBeta, 3.139 falesie e 67 aree. I 18 OSM `route_top` sono record tecnici conservati, NON vie, soste o punti di accesso certificati.

**Campi percorso:** grado e scala originali (nessuna conversione inventata), lunghezza delle vie, `climbing:pitches`, stile quando l'attributo esplicito e' `yes`, `climbing:bolts` numerico, indicazione separata `climbing:bolted`, rinvii solo da tag dedicato, sosta/corda solo se fonte esplicita, orientamento, roccia, quota OSM. I dati ignoti sono `Non censito`, MAI zero o equipaggiamento mancante.

**Campi falesia/area:** numero vie direttamente attribuite e totale di fonte (se presente) distinti, vie gradate/non gradate, distribuzione delle scale **originali** per le vie collegate, gamma di **lunghezze delle vie censite** separata dalla **altezza della parete** (`climbing:height` o `height`), litologia (`climbing:rock` o `rock`), esposizione (`climbing:orientation`), quota OSM (`ele`), accesso/restrizioni di fonte esplicitamente **non verificate come stato attuale**. Sottoaree e possibili settori solo da relazioni OSM effettive. Nessuna creazione automatica di tiri, soste, ingressi o chiodature.

**Territorio:** tutte le schede dispongono della stessa mappa 42/58, coordinate OSM con metodo di geometria indicato, link alle altre vie della stessa falesia e a falesie entro 8 km (solo prossimità). Riusa `loadAlpinePlaces()` e `NearbyAtlasPlaces` per indicare **la località, il rifugio e il bivacco geograficamente più vicini** entro 25 km, se censiti; non scrive `nel comune di` o `raggiungibile da` senza geometrie di perimetro o traccia.

## Importatore massivo: nessuna nuova fonte per pochi record

Il medesimo importer nazionale SQLite OSM/OpenClimbing `scripts/import_openclimbing_inventory_g0_v1.py` ora salva le chiavi pubbliche `rock`, `ele`, `height`, `natural`, `geological`, `access` e `access:conditional`, oltre a tutte le `climbing:*` già previste. Non archivia nomi degli utenti, privacy, commenti, descrizioni o topo: solo metadati tecnici G0 ed evidenze ODbL. Un incremento dei tag su un ID identico e un record altrimenti invariato è **ammissibile automaticamente** in `preserve_previous`; se cambia un valore esistente, il nome, la posizione, il genitore o una relazione, viene bloccato e registrato in `changedHeldForReview`.

Il workflow nazionale di fonte viene attivato anche al merge del parser, senza attendere mercoledì. I nuovi valori diventano visibili nell'intera interfaccia senza costruire altre migliaia di file pagina né duplicare layout. Se il download o i gate falliscono, il JSON pubblico precedente viene preservato.

## Verifiche

- `scripts/audit_climbing_mass_catalog_g0_v1.py` — denominatore e univocità di TUTTI i 6.467 dossier.
- `scripts/audit_climbing_details_all_inventory_v1.py` — copertura effettiva di gradi, tiri, lunghezze, spit, roccia, esposizione, altezza, quota e accesso, separata per vie/falesie. I campi a zero sono lacune da arricchire, non errori per cui rimuovere i record.
- `tests/test_climbing_details_all_inventory_v1.py` — dataset reale, whitelist metadati, safe additive merge e fail-closed se mutano fatti già presenti.
- `src/lib/climbingTechnicalMetadata.test.ts` — copertura di tutte le categorie e semantica tiri/spit, grado e scala, altezza e lunghezza, assenza dati.

**Stato G1/G2/SEO:** ancora 0 auto-promozioni; per i futuri G1/G2 occorre identità fisica verificata, metadata qualificati, media riutilizzabili e testo originale non boilerplate. Per incrementare davvero il repertorio oltre la base corrente, nuove fonti complete con licenze e identità adeguate, non scraping di poche pagine.

**Fonte tagging OSM:** https://wiki.openstreetmap.org/wiki/Climbing (distinzione `climbing:length`, `climbing:pitches`, `climbing:bolted`, `climbing:orientation`). I tag non equivalgono ad attestazioni di sicurezza o validità operativa.
