# Ferrate — riconciliazione topologica nazionale con archivi documentali (G0)

**Esecuzione reale:** GitHub Action [#46278169234](https://github.com/MatteoCurro/cima-becco/actions/runs/46278169234) (versione con ruoli e ordini dei membri OSM), dataset fonte Geofabrik Italia [Release G0](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-ferrata-relations-g0-20261129); ricostruzione offline del registro nazionale già presente in Cima Becco.

**Contratti:** `AGENTS.md`, `docs/MODELLO_METADATI_E_LAYOUT.md` §§1, 8, 12, 30–32, `docs/FERRATE_PIANO_RICONCILIAZIONE_NAZIONALE_V1.md`. Questa iterazione non è una certificazione di identità o stato percorribilità.

## Risultati reali

| Misura | Valore verificato |
|---|---:|
| Way ferrata osservate dalla fonte OSM | **1.243** |
| Componenti di way con nodi OSM effettivamente comuni | **664** |
| Relation OSM di interesse, incluse hiking e climbing | **409** |
| Membri di relazione originali, ordinati e con ruolo | **8.497** |
| Membri presenti nell'indice nazionale tag-filtrato | **7.425** |
| Membri non presenti nell'indice tag-filtrato (non necessariamente assenti in OSM) | **1.072** |
| Collegamenti fonte tipizzati complessivi (membri relazione + way→componente) | **9.740** |
| Componenti con almeno una relazione padre | **420** |
| Componenti senza relazione padre nell'indice | **244** |
| Documenti storici/ufficiali confrontati | **382** |
| VieFerrate.it: documenti conservati | **249** |
| VieFerrate.it: documenti con ≥1 candidatura di componente | **165** |
| Documenti complessivi con almeno una candidatura | **258** |
| Documenti complessivi senza candidatura | **124** |
| Documenti con più componenti candidate | **84** |
| Dossier G2 ufficiali con candidati fisici | **13 di 17** |
| Componenti con gradi OSM diversi sulle proprie way | **59** |
| Coppie originali della review documentale conservate | **1.272** |
| Corrispondenze fisiche canoniche `sameAs` confermate | **0** |
| Nuove schede G1/G2 | **0 / 0** |

Le 382 fonti comprendono 249 relazioni VieFerrate, 54 ferrate storiche Veneto 2016, 28 sentieri attrezzati Veneto 2016, 8 variazioni 2022, 26 documenti Cortina, 17 dossier G2 già pubblicati. Non sono 382 ferrate distinte.

**Stato del modello:** ogni source document resta un record autonomo; 664 `sourceComponentId` sono gruppi topologici di way (NON ferrate uniche); 409 relation mantengono **ordinal, role, originalMemberIndexed e sourceCategory** per ciascun membro, anche se è un nodo, una relazione annidata o un sentiero ordinario. Nessuna relazione `hiking` trasmette il proprio nome alla ferrata fisica per inferenza.

Le candidature documento→componente sono classificate per evidenza testuale originale (nome distintivo) e, dove disponibile, distanza dal **punto di riferimento del tour ufficiale**. La distanza non è la posizione della sezione attrezzata e non conferma identità. La graduatoria serve a pianificare una review, **non** a creare schede o SEO.

## Architettura implementata

- `scripts/reconcile_ferrata_component_document_graph_g0_v1.py`: usa i report nazionali già generati, senza Overpass né nuovo PBF; calcola grafo di fonte, candidati e casi ambigui. Non ripubblica i testi delle guide.
- `tests/test_reconcile_ferrata_component_document_graph_g0_v1.py`: 10 regressioni, incluse omonimie tra componenti, sentiero ordinario dentro route ferrata, relation hiking col nome “ferrata”, gradi differenti, mancato attacco e preservation di ID/ordine/ruolo.
- `.github/workflows/ferrata-component-document-graph-g0-v1.yml`: verifica 10 test + 8 precedenti, ricrea ledger nazionale G0, scarica soltanto i report già disponibili dalla GitHub Release, controlla conteggi e limiti di pubblicazione, produce Release G0 **v2** non indicizzabile.
- Output:
  - `component-document-graph-g0.json`: componenti, source membership originale, candidati per documenti e originali 1.272 coppie.
  - `coverage-g0.json`: contatori e gate di regressione.
  - `document-review-queue-g0.csv`: coda di verifica nominativa, inclusi documenti privi di un candidato.

## Iterazione successiva — disambiguazione geografica prima di qualsiasi `sameAs`

1. **Fonte ufficiale confini:** utilizzare confini ISTAT 2026 delle 20 Regioni (in alternativa layer 2026 province se tecnicamente sostenibile), con data, licenza e SHA256, senza editare lo storico OSM né scaricare tutto il PBF. Il file ufficiale è disponibile dalla pagina ISTAT sui confini amministrativi (ultimo aggiornamento 2 marzo 2026).
2. **Regione effettiva delle way:** interrogare i vertici OSM originali GeoJSON G0, non i punti di partenza delle guide; identificare regione o attraversamento di confine tramite point-in-polygon. Il punto del poligono è geografia, NON prova d'identità ferrata.
3. **Confronto con le fonti:** estrarre regione dagli URL categorizzati VieFerrate quando esplicita e dai registri Veneto/Cortina; classificare `geography_consistent`, `geography_disjoint`, `unknown` e `cross_border`, lasciando la classificazione attuale/historica invariata.
4. **Riduzione falsi positivi:** non eliminare le candidate solo perché il titolo è ambiguo; registrare respinte/blocked con motivo e versione sorgente, mantenendo 249 documenti. Nessun automatismo `G0 -> G1` per solo nome+regione.
5. **Identità G1:** confermare in batch solo dove oltre al nome e all'area esiste una prova autonoma (identificatore/tappa/way specifica o fonte ufficiale indipendente), sottoponendo le collisioni a review. Collegare rifugi/cime/sentieri per ID soltanto con evidenze typed, distinguendo near da reachable.

## Licenze e correttezza

Fonte OSM © OpenStreetMap contributors, ODbL 1.0; per documenti VieFerrate solo nomi/URL e fatti osservati, nessuna riproduzione delle narrazioni o dei media. I report sono G0, non pubblici come ferrate complete e non destinati a routing. Il codice non modifica `public/data/atlas/ferrata-dossiers-v1.json`, le 17 G2, i GPX, la sitemap o gli altri importer.
