# Falesie Friuli Venezia Giulia — fonte ufficiale, pilot G0

**Bibbia vincolante:** `AGENTS.md`, `docs/MODELLO_METADATI_E_LAYOUT.md` §§13–16, 30–31. Questo adapter è indipendente dal catalogo G0 OSM/OpenBeta e dal pilot Garda Trentino. Il codice reimpiega la classe di parsing testuale `VisibleText` e il contratto `fact` già presenti nell'importatore Garda.

## Fonti reali e perimetro

Le seguenti schede sono pubblicate dal portale ufficiale PromoTurismoFVG, sezione Montagna365 / Arrampicata. Sono URL identificati singolarmente, **non un elenco nazionale o un'API di enumerazione**.

| Chiave interna | URL fonte |
|---|---|
| `erto-no-big` | https://www.turismofvg.it/it/montagna365/arrampicata/erto-settore-no-big?LangSetCMS=it |
| `avostanis-placche` | https://www.turismofvg.it/it/montagna365/arrampicata/avostanis-settore-placche?LangSetCMS=it |
| `pal-piccolo-emmenthal` | https://www.turismofvg.it/it/montagna365/arrampicata/pal-piccolo-scogliera-sinistra-emmenthal?LangSetCMS=it |
| `val-romana-bassa` | https://www.turismofvg.it/it/montagna365/arrampicata/val-romana-bassa?LangSetCMS=it |

Il primo pilot HTTP tramite GitHub Actions prende **Erto / No Big** e **Avostanis / placche**, separatamente. Le altre due schede restano registrate per ampliamento soltanto dopo verifica del locale esposto e del titolo effettivo: il portale può fare redirect linguistici, e un titolo inglese inatteso non va normalizzato come se la pagina italiana fosse immutata.

## Dati e vincoli verificabili

`scripts/import_fvg_climbing_g0_v1.py` estrae soltanto le etichette tecniche brevi del riquadro "Informazioni generali": orientamento, quota, stagionalità consigliata e tempo di avvicinamento **così come dichiarati**. I valori sono annotati per singolo campo con data, URL del portale, ID e licenza sconosciuta (`null`); non si conserva l'HTML sorgente. Non vengono ricopiate descrizioni, tabelle dei tiri o fotografie, perché il portale attribuisce descrizioni e dettagli di arrampicata alla Casa Editrice Tabacco e non è stata accertata una licenza di riuso editoriale.

**Nessuna inferenza operativa:** `Periodo consigliato` non significa "aperto"; `Quota` è un valore riportato nella scheda, non una coordinata della falesia; `Avvicinamento` è un valore testuale di fonte e non una traccia o una promessa di percorribilità. Non vengono generati singoli tiri, numero spit, rinvii, accessi, condizioni di sicurezza, coordinate, alias o parentela verso OSM/OpenBeta. Le limitazioni e chiusure specifiche, se presenti, richiedono un adapter documentale e una verifica separata, non vengono inferite dal periodo o da un testo generico di avvertenze.

Ogni record rimane `G0`, `slug:null`, `geo.point:null`, `sourceCrosswalk:null`, `publishable:false`, `seoIndexable:false`, in staging sotto `build/climbing-fvg-official-g0`. Nessuna modifica automatica a `public/data`, sitemap o frontend.

## Quality gate e prossimi passaggi

- **Pilot:** fonte HTTP 200 HTML, host `turismofvg.it`, H1 uguale al titolo della pagina specifica, dati etichettati coerenti (almeno tre campi), checksum e timestamp; errori 403/429/timeout, lingua inattesa o DOM modificato generano review/failure, senza pubblicazione.
- **Identità:** riconciliare l'ID di fonte con un punto realmente corrispondente tramite crosswalk esterno verificato o evidenza univoca, non solo nome e vicinanza. Anche dopo aver individuato il punto, controllare che "settore" e "falesia" non siano entità differenti.
- **G1:** URL parlante e ID stabile, disambiguazione, tipo e posizione con fonte valida.
- **G2:** contenuto originale specialistico, dati tecnico-operativi attribuiti, restrizioni datate, media riutilizzabili con crediti, relazioni e QA secondo Bibbia; non copiare testi/topo Tabacco senza permesso.

Il workflow `.github/workflows/pilot-fvg-climbing-g0-v1.yml` esegue test offline e due job live indipendenti, con `contents:read`, senza cron, senza merge di entità e senza SEO.

### Verifiche offline

```bash
python -m unittest discover -s tests -p test_import_fvg_climbing_g0_v1.py -v
python -m unittest discover -s tests -p test_import_gardatrentino_climbing_g0_v1.py -v
```
