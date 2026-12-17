# Cima Becco — relazioni, macrostep 2 (17 dicembre 2026)

## Obiettivo e perimetro

Materializzare il grafo canonico in **collegamenti reciproci** nelle pagine e in un **read-model JSON compatto e indicizzato**, senza generare relazioni inverse fisiche nel DB. Usare il publisher corrente e il catalogo reale delle pagine: non creare un secondo CMS, né nuove entità, né nuovi layout.

Il macrostep 1 ha classificato 24.984 relazioni con la vista privata \`cima_atlas_v2_private.relation_reconciliation_v1\`.

## Pipeline effettiva

1. **Database (unica fonte):** \`entity_relations\` + la vista privata di triage. Nessuna tabella aggiuntiva.
2. **Accesso privato OIDC:** due azioni read-only additive del worker già esistente \`atlas-v2-private-queue-worker\`, \`relations-fingerprint\` e \`relations-page\`. Solo l'identità delle GitHub Actions di \`main\` accede ai risultati. Il dato storico originale/evidence JSON non viene esportato.
3. **Snapshot consistente:** \`atlas_v2_release_runner.mjs relations\` legge il grafo con paginazione keyset (500 righe), confronta fingerprint prima e dopo e scarta la pubblicazione su mutazioni concorrenti. File solo privato: \`build/atlas-v2-shadow/relations-private.json\`.
4. **Gate pubblico basato su prove:** \`atlas_v2_relations_publish.mjs\` controlla per **entrambi** gli endpoint stato \`published\`, identità canonica kind/id (o alias di fonte verificato), permalink non archivio e file HTML realmente presente nel build. Le bozze, i link privi di pagina e le relazioni non tipizzate vengono escluse.
5. **Bidirezionalità solo in lettura:** ciascun arco tipizzato riconosciuto genera due collegamenti per i dossier. Le relazioni symmetric \`related_to\` e \`alternative_to\` vengono deduplicate anche se il grafo contiene le due direzioni materiali (84 coppie già note).
6. **Output statico intelligente:** **32 shard JSON**, uno per hash stabile del permalink, più \`index.json\`. Le pagine non ottengono file JSON individuali: non si creano decine di migliaia di record. I link statici vengono inseriti nel \`<main>\` delle sole schede che hanno associazioni. Struttura, nome e URL sono derivati dal catalogo pubblico del rilascio, non dal materiale storico V9.
7. **Aggiornamento:** il \`plan\` delle GitHub Actions confronta il digest del grafo con quello dell'ultimo manifest pubblico. Se una relazione cambia e non ci sono revisioni CMS pendenti, avvia comunque il build tramite il processo pubblicatore già esistente (nessuna nuova schedulazione). Un cambiamento locale varia solo gli shard pertinenti. **Limite infrastrutturale dichiarato:** GitHub Pages continua a distribuire il sito statico come artifact, anche quando il read-model logico è incrementale.
8. **Readback:** oltre ai controlli del publisher, la fase dopo il deploy verifica SHA-256 dei file statici pubblici dei **32 shard e manifest** (sono inclusi nella stessa allowlist di controllo). Il commit è automatico solo dopo la suite regressiva.

## Interpretazione dei collegamenti

- \`part_of\` → \`Fa parte di\` / \`Comprende\`.
- \`next_stage\` → \`Tappa successiva\` / \`Tappa precedente\`.
- \`alternative_to\` → \`Percorso alternativo\` in entrambe le direzioni.
- \`serves\` → struttura associata al trekking, **non** accessibilità verificata.
- \`related_to\` → associazione nella fonte; **non** collegamento escursionistico.
- \`destination_summit\` (fonte \`camptocamp_primary_summit_track_title_v1\`) → cima **richiamata nel titolo della fonte**, **non** meta/ascensione certificata.

Escluse dall'output pubblico le \`ascension_of\`, \`born_in\`, \`participant_in\` che coinvolgono persone e ascensioni in bozza. Sono escluse anche le gerarchie \`climbing_route → climbing_sector → climbing_crag\`, perché il frontend le gestisce già nativamente: duplicate nel JSON/HTML peggiorerebbero tempi e dimensioni, oltre a replicare migliaia di legami.

## Invarianti, isolamento e regressioni

- Nessun \`INSERT\` o \`UPDATE\` di relazioni/entità.
- Nessun media, credito inline, GPX, contenuto storico, UUID di database, evidenza privata nel public JSON.
- Nessuna pretesa di raggiungibilità o via di salita dedotta dalla sola prossimità.
- File pubblici solo sotto \`/data/atlas/relations-v1/index.json\` e \`/data/atlas/relations-v1/00.json\` … \`31.json\`.
- Snapshot con fingerprint differente fra inizio e fine **blocca** la pubblicazione.
- Sorgente dinamica di cambio relazioni: ogni 15 minuti il workflow di deploy già presente pianifica se necessario; nessuna duplicazione di task o database.
- \`scripts/test_atlas_v2_relations_publish.mjs\` copre inversi, deduplica speculare, esclusione delle bozze, gerarchia nativa, HTML escaping, output stabile e URL mancanti.
- Il layout frontend V1 resta invariato; il prossimo macrostep potrà consumare gli shard nelle sezioni React della Bibbia e sulla mappa. I link statici sono già utili ai motori e ai browser senza JavaScript.

## Riferimenti operativi

- \`supabase/functions/atlas-v2-private-queue-worker/index.ts\`
- \`scripts/atlas_v2_release_runner.mjs\`
- \`scripts/atlas_v2_relations_publish.mjs\`
- \`scripts/test_atlas_v2_relations_publish.mjs\`
- \`.github/workflows/deploy.yml\`
- \`scripts/atlas_v2_release_readback.mjs\`

**Do not turn title/point association into certified access.** Le schede in bozza hanno priorità editoriale, non sono da pubblicare come effetto collaterale della costruzione del grafo.
