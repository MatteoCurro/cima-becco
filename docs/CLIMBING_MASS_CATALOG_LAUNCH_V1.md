# Arrampicata — apertura massiva di tutto il catalogo già acquisito

**Decisione di prodotto 29/11/2026.** Prima **tutti i dati e i collegamenti**; la verifica editoriale puntuale e la promozione SEO G1/G2 vengono dopo e non frenano l'apertura del repertorio. Contratti vincolanti: `AGENTS.md`, Bibbia `docs/MODELLO_METADATI_E_LAYOUT.md` §§13–19, 30–32, `docs/ARCHITECTURE.md`.

## Denominatore e disponibilità

Il dump nazionale OSM/OpenClimbing già disponibile in `public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json` contiene **6.421 riferimenti**:

| Fonte / categoria | Quantità già importata | Consultazione |
| --- | ---: | --- |
| OSM vie `route`, comprese prive di nome/grado | 3.197 | **3.197 schede G0** |
| OSM falesie/pareti `crag` | 3.139 | **3.139 schede G0** |
| OSM aree `area` | 67 | **67 schede G0** |
| OSM `route_top` | 18 | Solo riferimento tecnico di origine, **non vie o soste convalidabili** |
| OpenBeta vie Italy | 64 | **64 schede G0 indipendenti**, nessun merge per nome |

**Totale: 3.261 vie consultabili, 3.206 luoghi, 6.467 schede source-document G0**. Non equivalgono a 6.467 pagine SEO né a un repertorio completo di tutte le vie fisiche d'Italia: sono tutti i record disponibili nelle due fonti già acquisite, per cui non possono essere inventati dati assenti.

## Funzioni pubblicabili in un solo rilascio

- `/falesie/?view=vie`: tutte le vie OSM/OpenBeta sono ricercabili per nome, grado, ID e falesia OSM collegata (dove la relazione è esplicita); nessun cap di 10 o selezione basata sul grado. Le card sono caricate in gruppi da 96 per non montare subito migliaia di componenti nel DOM; **non limita il dataset né il numero di schede disponibili**.
- `/falesie/`: conserva l'intero elenco aree/falesie e la mappa condivisa. Il dettaglio `/falesie/?via=<sourceId>` oppure `?luogo=<sourceId>` rimane l'unico contenitore G0, con dati tecnici attribuiti e grado mancante esplicito.
- **Relazioni bidirezionali OSM**: una via mostra la falesia/area parent documentata, la falesia mostra tutte le vie (incluse senza nome/grado); i fratelli della stessa falesia hanno link a schede reciproche e link all'elenco integrale. Le aree mostrano sottoaree/pareti e viceversa. Nessuna via con doppio parent incompatibile viene attribuita arbitrariamente.
- **Relazioni territoriali**: una scheda mostra rifugi, bivacchi, paesi già presenti in Atlas tramite `NearbyAtlasPlaces`, e altre falesie entro 8 km **in linea d'aria**. La vicinanza è etichettata esplicitamente come tale; **mai accesso, appartenenza, percorso o sicurezza certificati**. Anche le vie senza parent hanno accesso al catalogo completo.
- Mappa: vista vie o falesie, con record dotati di coordinate. Una via OpenBeta senza coordinate resta consultabile, ma non riceve un pin inventato; nessun tracciato geometrico è inventato.

## Gate di massa

`scripts/audit_climbing_mass_catalog_g0_v1.py` verifica su **tutti** i JSON già pubblicati:
- almeno 3.197 vie OSM, 3.139 crag, 67 aree, 64 OpenBeta;
- ogni ID fonte unico, 1:1 con deep link, denominatori coerenti, compresi i record incompleti;
- nessuna perdita di via senza grado, nessuna trasformazione di `route_top` in via;
- `G0` e `seoIndexable=false` invariati; nessun auto-G1/G2 e nessun cross-provider merge.

Test Python su dataset reale e suite TypeScript sul nuovo indice, oltre al workflow generale TypeScript/Vite/SEO/Playwright. Nessun altro importer, cron o flusso di rilascio viene modificato.

## Prossimo processo massivo, non micro-batch

Il refresh incrementale **nazionale** delle due fonti già operative continua tramite `.github/workflows/release-climbing-route-rich-g0-v1.yml`, con guardie provider-specific, senza scartare vie o sovrascrivere silenziosamente fatti variati. Ulteriori fonti vanno integrate **per dataset o famiglie omogenee**, con dedup basata su identificatori provati, mantenendo separata la provenienza. Al termine del censimento e delle relazioni G0, elaborare una coda prioritaria G1/G2 **per lotti ampi** con source identity, restrizioni datate, descrizioni originali e verifica di contenuti/media. Nessuna autopromozione SEO dei 6.467 dossier basata su template ripetuti.
