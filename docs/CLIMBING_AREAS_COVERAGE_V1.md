# Cima Becco — copertura geografica climbing G0 e preparazione gate G1

**Riferimento vincolante:** `MODELLO_METADATI_E_LAYOUT.md` §§1, 13–18, 30–31; `AGENTS.md`. Estensione indipendente dell'importatore §13 già integrato con [PR #100](https://github.com/MatteoCurro/cima-becco/pull/100).

## Avanzamento e campo di applicazione

L'importatore `scripts/import_climbing_coverage_g0_v1.py` riusa il normalizzatore OSM/OpenBeta sperimentato, senza duplicare logiche di ingest, e aggiunge acquisizione per celle geografiche piccole e pagine OpenBeta con `offset` esplicito. **Le celle sono finestre di acquisizione**, non confini amministrativi, perimetri di falesie o garanzie di completezza.

Celle pilota selezionabili: `arco_sarca`, `val_di_mello`, `cadore`, `gran_paradiso`, `brenta`. Ogni bbox è sottoposta al limite di dimensione dell'importatore originale; massimo 5 celle, default 4. OpenBeta: al massimo 4 pagine da 50 record, `openbeta_start` esplicito; se una pagina fallisce, non si saltano offset come se fossero stati verificati. **Nessuna copertura nazionale né statistiche sui siti fisici unici**: la stessa località può essere registrata da più fonti, quindi le somma per-provider sono inaffidabili come censimento geografico.

## Quality gate fail-closed

- Identità: `osm:type:id` oppure `openbeta:area:uuid` stabile e distinta. Duplicati tra celle con identico ID fonte si ricompongono solo se i fatti normalizzati coincidono; i cambiamenti diventano `cross_batch_conflict`. Non confrontare mai un QID indimostrato, un nome o la vicinanza come prova `same_as`.
- Continuazione: `--previous <normalized.json>` conserva i record già acquisiti e traccia nuovi, invariati, cambiati e non rivisti nel batch. Un fatto modificato **non** sovrascrive quello precedente: resta in `changed_existing_source_facts` fino a revisione; un record sparito da una finestra non è cancellato. Un vecchio snapshot non G0 o con ID duplicati viene respinto.
- Omonimie: una stessa proposta slug su ID distinti genera `slug_collision`, senza permalink e senza attribuzione forzata di parentela; possibili falesie omonime restano autonome.
- Gerarchie: solo relazioni OSM esplicite già presenti nei sorgenti sono conservate come **proposte non pubblicabili**. Non basta che due punti siano vicini o che i percorsi risultino sovrapposti. Le leaf areas OpenBeta sono tipologia non classificata, anche se possiedono `pathTokens`.
- Dati: i valori OSM sono `source_reported_unverified` con URL, licenza e data; il centro geometrico non è un punto di accesso. Nessuna deduzione per roccia, sicurezza, condizioni degli spit, tipo via, numero vie a partire dalle relazioni, gradi o materiale necessario.
- Artefatti: `build/climbing-coverage-g0-v1/` è ignorato da Git; contiene record normalizzati, review, report e snapshot originali **minimizzati** per cella, con hash e metadata di fonte. Nessun username/UID editor OSM, contenuto personale, fotografia non licenziata o credenziali in archivio.
- `--require-complete`: se un batch fallisce viene comunque creato un rapporto parziale ispezionabile, ma il comando esce con errore; **non** entra in `public/data`, non avvia publish e non sostituisce snapshot precedenti.
- Gate SEO invariante: tutti i record restano G0, `slug=null`, `publishable=false`, `seoIndexable=false`; `publishedG1=publishedG2=seoPagesCreated=0` nei report.

## Test e workflow

```bash
python -m unittest discover -s tests -p test_import_climbing_areas_g0_v1.py -v
python -m unittest discover -s tests -p test_import_climbing_coverage_g0_v1.py -v
python scripts/import_climbing_coverage_g0_v1.py \
  --source osm --cells arco_sarca,val_di_mello --max-cells 2 \
  --require-complete --output build/climbing-coverage-g0-v1/osm
python scripts/import_climbing_coverage_g0_v1.py \
  --source openbeta --openbeta-pages 2 --page-size 25 \
  --require-complete --output build/climbing-coverage-g0-v1/openbeta
```

`.github/workflows/pilot-climbing-coverage-g0-v1.yml` esegue test offline e piloti **separati per provider** (fallimento di OSM non elimina gli artefatti OpenBeta). Solo `pull_request` o `workflow_dispatch`, permessi CI read-only, **nessun cron e nessun deploy**. Non modificare altri workflow o importatori.

## Passaggio successivo: riconciliazione G1, poi G2

1. Ampliare in lotti e conservare i checkpoint dei provider, accertando stabilità degli ID, paginazione e superficie campionata; il nome della zona non conferma l'identità della falesia.
2. Un candidato G1 deve avere identità confrontata con **fonte indipendente e identificativo esplicito**, posizione congruente, classificazione tipo e nome disambiguato; in mancanza restare G0. Ogni conferma deve registrare riferimenti originali, metodo e revisioni; nessun `same_as` per corrispondenza di nome/coordinate.
3. Per il G2 richiedere contenuti specialistici reali, foto geograficamente riconciliata con licenza, informazioni specifiche, restrizioni datate e testo originale non generico. Usare componenti `DetailLayout` / `AlpineAtlasMap`, colonne desktop 42/58, dati di origine in `/fonti-e-crediti/` come previsto dalla Bibbia.
4. Soltanto dopo verifica del ciclo incrementale idempotente e degli esiti CI si valuta un calendario source-specific e un publisher separato. Fino a quel momento non creare nuove pagine o sitemap.

Riferimenti tecnici sui tag upstream: [OSM climbing=area](https://wiki.openstreetmap.org/wiki/Tag:climbing%3Darea), [OSM climbing=crag](https://wiki.openstreetmap.org/wiki/Tag:climbing%3Dcrag), [OpenBeta GraphQL](https://github.com/OpenBeta/openbeta-graphql). I relation members OSM vanno verificati per `type=site`, `site=climbing` e ruoli reali: la sola relazione spaziale non dimostra la gerarchia.
