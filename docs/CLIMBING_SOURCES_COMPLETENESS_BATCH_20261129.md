# Arrampicata · copertura delle fonti e arricchimento nazionale batch

Aggiornato: 29/11/2026. Conforme a `AGENTS.md` e Bibbia canonica
`docs/MODELLO_METADATI_E_LAYOUT.md` §§13–18, 30–32.

## Distinguiamo repertorio completo DALLA FONTE e repertorio reale
Il publisher `release-climbing-route-rich-g0-v1.yml` importa TUTTE le quattro
tipologie OSM/OpenClimbing presenti nell'export SQLite nazionale filtrato IT
(area/crag/route/route_top, inclusi gli elementi senza nome/grado), e TUTTE le
vie italiane del Parquet OpenBeta, senza associare per il solo nome o raggio.
Il conteggio di 6.467 dossier G0 era il snapshot nazionale verificato nel 2026
(3.197 vie OSM, 64 OpenBeta, 3.139 falesie, 67 aree). NON rappresenta tutte
le vie/falesie fisicamente esistenti in Italia.

## Matrice reale dei campi dopo questa estensione

| Fonte primaria | Campo effettivamente interpretato | Disponibilità / limiti |
|---|---|---|
| OpenClimbing SQLite derivato OSM (ODbL) | Originale OSM ID, nome, punto; **linee originali di geometria OSM** (`line` validata come [lon,lat][]); `materials`, `climbingTypes`, `inclinations`, `familyFriendly`, `routesWithPhoto`, `hasImages`; grade e scala, lunghezze, n. vie; tag tecnici e relazioni | Import nazionale automatico, G0 fail-closed; **OpenClimbing non è un database indipendente da OSM**, le linee non definiscono singoli pitch |
| OSM/Commons reference-only (ODbL per TAG) | `image`, `wikimedia_commons`, `wikimedia_commons:path`, `mapillary` | Nuove chiavi preservate **solo come riferimenti di fonte**. NON creano una foto pubblicata, una licenza Commons, né un topo verificato; nessun nome utente/tick/descrizione copiati |
| OpenBeta Parquet ufficiale (CC0) | ID UUID, nome, gradi originali, sport/trad/boulder/alpino/top rope, area gerarchica testuale, coordinate originali o rappresentative, metri, bolts, **first_ascent**, **safety** | Tutta Italia, refresh schedulato. `firstAscentReported` e `safetyClassificationReported` *quando non vuoti*; non creano soggetti biografici, permessi, sicurezza o relazioni OSM |
| Garda Trentino (ufficiale) | Nome, n. vie dichiarate, gamma gradi, esposizione, min/max lunghezze dalle pagine note | Import pilota in staging, 8 URL noti; non pipeline pubblicazione G1/G2; in altra PR crosswalk da revisionare |
| PromoTurismoFVG (ufficiale) | Titoli e facts puntuali delle schede falesie; limitazioni/tracce specifiche solo attribuite | Importer G0 in PR #133, non assimilabile automaticamente per omonimia al dataset OSM |
| Wikidata/Wikimedia Commons | QID, tipo e coordinate comparabili, file di media per soggetto con licenza specifica | Gate Wikidata §13 già predisposto; media SOLO se identità fisica e soggetto/licenza verificati, non per vicinanza |
| Altri siti e guide commerciali | Itinerari, topo, spit/ancoraggi, materiali, date manuntenzione | NON acquisiti massivamente: nessun titolo commerciale o topo viene riscritto/copiato senza licenza adeguata |

**Nuovo valore concreto:** `scripts/import_openbeta_route_catalog_v1.py` include
due colonne **effettivamente presenti** nello schema del Parquet ufficiale:
`first_ascent` e `safety`. I valori vengono riportati distinti e non spacciati
per validazioni di sicurezza. Lo stesso importer preesistente preservava UUID e
record quando cambiavano i fatti ma, a causa della firma, bloccava persino
l'**aggiunta di nuovi campi**. `merge_additive_openbeta_facts` risolve il
problema: soltanto campi aggiunti non nulli su record altrimenti identici
vengono ammessi; mutazioni/cancellazioni dei campi precedenti vanno in review.

A livello OSM, anche le colonne standard della **SQLite v12** per geometrie originali `line`, materiali, inclinazioni, stili, indicazioni family-friendly, flag foto e conteggi delle vie con topo erano fino ad ora ignorate. Ora vengono salvate quando presenti, tramite whitelist di colonne e validazione stretta della forma geografica; il dettaglio usa **lo stesso MapLibre esistente** per visualizzare le vere polilinee delle vie. Le geometrie sono linee OpenStreetMap, NON i singoli tiri o le soste; la mappa non genera tracce dagli altri punti.

A livello OSM, i riferimenti fotografici/topografici erano omessi dalla whitelist
pur essendo dati di origine: ora sono conservati come **ref**, mai come foto/tope
automaticamente pubblicati. L'audit censisce copertura reale OSM/OB sul dataset
nazionale, senza inventare conteggi o inferire licenze.
`release-climbing-route-rich-g0-v1.yml` si attiva al merge dei parser OSM
**oppure OpenBeta**, oltre allo schedule preesistente.

## Backlog ordinato per valore (no nuove prove da 5 record)
1. **Lacune della fonte**: tiri senza grado, altezza, spit, lunghezza, numero
   dei tiri, quota, orientamento. Il valore `null` non indica zero; registrare
   copertura e tag presenti con l'audit, non eliminare via senza grado.
2. **Mappatura indipendente e territorialmente verificata**: poligoni ufficiali
   comune/provincia, area e parcheggi/approcci originali solo se identificati
   autonomamente; oggi la distanza ai rifugi/località è solo in linea d'aria.
3. **Entità falesia unificate cross-source**: #146 ha confrontato 8 schede Garda
   contro 3.139 crag OSM, 3 nomi coincidenti ma **zero URL identici confermati**;
   perciò non è consentito assegnare automaticamente dati Garda a quelle pareti.
   Attendere geometrie/foto/seconda prova verificabile per identity gate G1.
4. **Fonti ufficiali ulteriori**: importatori regionali G0 a pacchetto per regione
   sulla base di sitemap/API/feed con verifica condizioni d'uso e schema; integrare
   PR #133 FVG quando QA; evitare copertura falsa dei piccoli pilota.
5. **Media specifici**: Commons e altre fonti aperte con file/subject/licenza
   documentati. Riferimenti OSM non equivalgono a consenso o validazione.
6. **G1/G2 + SEO**: slug stabile, descrizioni originali e fatti qualificati per
   singola entità, media e restrizioni datate verificati. Il mass-market G0
   resta noindex senza autopromozioni.

**Prova di copertura:** `scripts/audit_climbing_details_all_inventory_v1.py`
misura anche le geometrie di via realmente presenti, materiali, stili, inclinazioni, indicatori foto/famiglia, referenze Commons OSM e primi ascensionisti/safety OpenBeta; counts
sono zero quando manca il dato, non tabelle inventate.
**Sorgenti schema:** https://github.com/OpenBeta/parquet-exporter/blob/main/schema.sql
e https://openclimbing.org/export .
