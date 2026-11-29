# Cima Becco — Importatore aree di arrampicata e distretti G0 v1

**Ambito:** Bibbia canonica `MODELLO_METADATI_E_LAYOUT.md` §13, con censimento delle falesie/settori (§§14–15) necessario per il futuro grafo. **Stato:** pilot isolato, senza import dati in produzione o SEO.

## Riutilizzo delle fonti già verificate

- **OSM / Overpass**: usa le stesse famiglie di tag e l'area pilota Arco–Sarca del precedente [pilot PR #7](https://github.com/MatteoCurro/cima-becco/pull/7); una chiamata limitata per bbox e endpoint alternativo soltanto in caso di errore. ODbL. Campione storico PR #7: 150 record, di cui 31 falesie, 82 vie e 4 palestre, **non** rappresentativo della copertura nazionale.
- **OpenBeta**: query GraphQL su **sole 25 leaf areas** con filtro gerarchico `Italy`, dati CC0 (non si importano foto). Le leaf areas non equivalgono necessariamente a distretti; il loro tipo resta indeterminato. Il campione storico PR #7 comprendeva 25 aree e 64 vie, ma **non** stima il catalogo italiano.
- **OpenClimbing**: non interrogato come terza sorgente perché si appoggia a dati OSM: nessun doppio conteggio. theCrag e guide commerciali restano fuori in assenza di integrazioni documentate.

## Contratto dei record normalizzati

- ID stabili distinti `osm:node|way|relation:<id>` e `openbeta:area:<uuid>`; mai deduplicare tra fonti usando somiglianza del nome, vicinanza o coordinate.
- OSM `climbing=area` diventa `climbing_area`, `crag` diventa `climbing_crag`, `sector` diventa `climbing_sector`. I siti con solo `sport=climbing` restano nella coda `review`; palestre, vie, boulder e ferrate sono escluse dal perimetro.
- OpenBeta `leaf_status.isLeaf=true` diventa `climbing_area_unclassified`: si mantengono `pathTokens` esatti, **non** si inventano parent ID, distretto, parete o ubicazione di accesso.
- Coordinate OSM delle way/relation estratte da `center` sono un **riferimento cartografico**, non l'attacco o l'accesso. Il perimetro `geo.area` non si inventa: resta `null`.
- Fatti presenti (roccia, esposizione grezza, conteggio vie dichiarato, scale grado riportate, accesso come tag grezzo) mantengono fonte, URL, licenza, data, metodo e unità quando pertinente. `climbing:routes` è un **conteggio dichiarato dalla fonte**, non verifica delle vie effettivamente censite. Nessuna conversione dei gradi e nessuna deduzione di accessibilità/sicurezza.
- Relazioni `contains` / `part_of` proposte **solo** se un'area OSM di tipo relation include un membro anch'esso nel lotto con ruolo esplicito e coerente `crag` o `sector`. Restano `verifiedForPublication=false`, a revisione; nessuna relazione per sola vicinanza.
- Ogni record resta `editorialStatus=raw`, `quality.gate=G0`, `publishable=false`, `seoIndexable=false`; `slugCandidate` è solo una proposta da disambiguare, non è un permalink pubblico.

## Esecuzione

```bash
python -m unittest discover -s tests -p 'test_import_climbing_areas_g0_v1.py' -v
python scripts/import_climbing_areas_g0_v1.py --source both --openbeta-limit 25 \
  --bbox 45.87,10.82,45.99,11.03 --output build/climbing-areas-g0-v1
```

Artefatti locali: `raw-osm-minimal.json`, `raw-openbeta-areas.json` (secondo la fonte scelta), `normalized.json`, `review.json`, `report.json`, `source-manifest.json`. Gli snapshot minimizzati non contengono username, UID o changeset degli editor OSM. Gli hash SHA-256 si riferiscono alla risposta sorgente ricevuta; il manifest registra URL, status, licenza, ETag/Last-Modified quando presenti, data di recupero e ambito. Il timestamp esplicito `--retrieved-at` consente prove offline riproducibili. Gli artefatti non vengono inseriti in `public/data/`.

Il workflow `.github/workflows/pilot-climbing-areas-g0-v1.yml` è **read-only**, senza `schedule` e senza publish: test offline seguiti da **due piloti live limitati** eseguiti solo su PR o dispatch esplicito, artifact retention 14 giorni. **Primo collaudo live 29/11/2026:** [Actions #46224551365](https://github.com/MatteoCurro/cima-becco/actions/runs/46224551365) ha superato test offline e entrambi i provider. OSM Arco-Sarca: 147 elementi grezzi, 2 aree, 28 falesie G0, 113 in review (112 siti `sport=climbing` non classificati e 1 senza nome o coordinate); 4 esclusi dal tipo. OpenBeta Italia: 25 leaf areas G0, 0 in review. La prima richiesta Overpass in un run parallelo [#46224547360](https://github.com/MatteoCurro/cima-becco/actions/runs/46224547360) ha invece incontrato HTTP 502 e timeout al fallback: questo dimostra variabilità di disponibilità della fonte, non un difetto di identità dei record. **Non** dichiarare 55 siti fisici unici: fonti diverse possono sovrapporsi; nessun merge cross-provider, nessun G2 o SEO.

## Gate di passaggio

1. Verificare report live, risposta GraphQL corrente, copertura e conflitti; ritentare senza promozione se HTTP 429/5xx o schema mutato.
2. Estendere con copertura territoriale per celle e checkpoint dopo prova di enumerazione; ottenere perimetri reali e gerarchie esplicite, poi confrontare fonti indipendenti senza merge geografici.
3. Effettuare revisione identità, nomi omonimi, licenze, foto pertinente e restrizioni aggiornate. **G1/G2 e SEO** solo quando soddisfatti i gate della Bibbia §§1, 13–16, 30–31. Per layout usare `DetailLayout` e mappa esistenti, 42/58, crediti centralizzati in `/fonti-e-crediti/`.
4. Dopo collaudi su fonti reali e idempotenza a scala, introdurre una **pipeline incrementale separata** e frequenza di esecuzione coerente: non interferire con trekking/Alte Vie, ferrate o importatori già in funzione.

**Regola di arresto:** identificazione incerta, zero risultati anomalo, dati non parseabili o fonte indisponibile => nessun aggiornamento al catalogo pubblico, nessuna cancellazione massiva, revisione del lotto.
