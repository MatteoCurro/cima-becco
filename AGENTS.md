# Cima Becco — memoria operativa del progetto

Questo file conserva le **decisioni tecniche e di prodotto vincolanti per chi sviluppa Cima Becco**. Non sostituisce la documentazione completa.

## Fonti di verità (leggere prima di lavorare)
1. [Dizionario canonico dei metadati e dei layout](docs/MODELLO_METADATI_E_LAYOUT.md) — **per tutte le entità, le fonti, i componenti UI e i quality gate**.
2. [Architettura e workspace](docs/ARCHITECTURE.md) — struttura dei componenti esistenti, responsive, percorso di navigazione e test.
3. [Fonti escursionistiche](docs/FONTI_ESCURSIONISTICHE.md) — provenienza, licenze, limiti tecnici dei sentieri.
4. [Bibbia Community, Profili e Social](docs/COMMUNITY_PROFILI_E_SOCIAL.md) — **solo per account, activity/route utenti, rivendicazioni, social sharing, privacy e gamification**; non modifica la fonte canonica dell'Atlante.

Per la chiusura del nucleo pubblico e le prove dopo la pubblicazione, leggere [Chiusura V1](docs/CHIUSURA_V1.md).

## Decisioni di prodotto da ricordare

- Cima Becco è **atlante informativo della montagna**. Arricchimento massivo dei metadati e relazioni territoriali sono prioritari rispetto all'import di nuove tracce.
- **Una ricerca, una navigazione, un motore geografico, un DetailLayout**, con adapter e filtri specifici per categoria; non creare layout paralleli.
- Categorie: comuni, frazioni/borghi, cime/gruppi, passi/laghi/POI/acqua, rifugi/bivacchi, sentieri, escursioni, ferrate, grandi trekking/tappe, falesie/settori, vie mono-/multipitch/tiri/soste, boulder, palestre, alpinisti, parchi, trasporti, meteo, webcam e avvisi.
- Per proporzioni e responsività prevale la [specifica UI CimaBecco V1](docs/design/cimabecco-v1/SPECIFICA_UI.md): l’indice V1 usa 39/61, il dossier si adatta al contenuto. Non applicare il rapporto storico 42/58 come gate generale.
- Ogni entità possiede **ID interno stabile** indipendente dal **permalink parlante**, con slug alias/redirect per vecchi URL. ID OSM/Wikidata/CAI restano nei dati; la loro attribuzione pubblica e quella dei media e' centralizzata in **/fonti-e-crediti/**, non ripetuta nei dossier (MODELLO_METADATI_E_LAYOUT.md sez. 1.5).
- Dati per campo: fonte, URL, licenza, data, unità, metodo, validità e confidenza. **null** per dato sconosciuto; non inventare dati, storie, gradi, stato di apertura, collegamenti sentieristici e sicurezza.
- **Rinvii consigliati ≠ numero spit**; gradi e scale originali non vanno convertiti arbitrariamente; singoli tiri non devono essere creati se assenti. Priorità a limitazioni e aggiornamenti verificati.
- **Comune ≠ frazione**: sindaco e popolazione comunale non sono proprietà automatiche della frazione. **Vicino ≠ attraversato ≠ raggiungibile**.
- Foto e loghi solo se riferiti con certezza al soggetto e riutilizzabili con crediti; storia e topo protette non vanno copiate senza licenza/permesso.
- Meteo: quota modello, timestamp, assi e unità dei grafici; nevicata ≠ manto nevoso; un anno storico ≠ media trentennale.
- Catalogo e pagine statici dove possibile, API con cache per dati live, ingest incrementale con dedup e log. Solo schede informative sottoposte a quality gate sono candidabili SEO; noindex per contenuti scarsi.
- Non integrare dati del branch sperimentale direttamente in produzione senza revisione di **licenza, identità, qualità, build, URL e regressioni UI**.
- **Atlante ≠ community**: un GPX utente non crea un sentiero/ferrata ufficiale, non cambia permalink o quality gate, e non alimenta direttamente gli importatori. Le attività pubbliche e varianti possono essere mostrate sulle schede con un modulo lazy, separato e basato su consenso, come da Bibbia Community.
- **Gratuità vincolante**: account, GPX/diario, Story, rivendicazione rifugi/sezioni CAI/palestre ed eventi restano gratuiti; eventuali donazioni sono sempre facoltative, senza privilegi, soglie o priorità. Prima di attivare incassi verificare corretta qualificazione fiscale e compatibilità personale.
- **Sezioni CAI ≠ sottosezioni ≠ rifugi; società FASI ≠ palestra fisica**: Bibbia canonica §34. Le fonti reali sono documentate nel PIANO_IMPORTATORI.md; CAI ha JSON per codice noto ma enumerazione nazionale ancora da verificare, FASI ha elenco HTML paginato ma non un importer autonomo già testato.
- **Accelerare per pacchetti, non per micro-step**: Bibbia Community §11 stabilisce tre pacchetti verticali; nuovi adapter indipendenti con dry-run/pilot, quality gate, poi GitHub Actions schedule per fonte validata e publish fail-closed. Mai introdurre cron sulle fonti non verificate.
- **Importatori prima della social:** non spostare repository, cron GitHub Actions, manifest, staging o workflow degli estrattori ora operativi per realizzare account e social. Profilazione futura su dati separati, senza interruzione degli import in corso.

## Stato delle prove (fotografia 27/11/2026, non garanzia di disponibilità futura)
- PR #7: arrampicata, OSM Arco e OpenBeta Italia, test import metadata-only.
- PR #8: 37 luoghi Wikidata, 1.778 POI OSM in area pilota, 18 tappe SAT, meteo 2 località, rifugi CAI 80/764 dichiarati, test DAIT/ISTAT/media.
- Per dettagli e limiti usare i report e gli script nelle rispettive PR. Non dichiarare pubblicati dati che sono soltanto in staging sperimentale.

Quando una nuova decisione modifica la tassonomia, aggiornare **prima** il dizionario canonico, poi codice, test e documenti di progetto.

## Passaggio tra sessioni

1. Prima di modificare, leggere questo file e i documenti canonici indicati sotto. Poi verificare PR aperta, branch, ultimo commit e risultati CI riferiti a quel commit. Continuare sulla PR esistente quando copre lo stesso lavoro.
2. Una correzione che vale anche per le release future va registrata con data, decisione sostituita, comportamento atteso e riferimento verificabile (documento, issue, PR o test). Aggiornare la fonte canonica prima del codice se la decisione la modifica. Non copiare conversazioni o dati riservati nel repo.
3. Per ogni regressione: riprodurre il caso segnalato, aggiungere o aggiornare una prova che fallisca prima della correzione, quindi verificare i flussi adiacenti. Se una prova su browser, dispositivo o produzione non è stata eseguita, dirlo.
4. Prima di consegnare, lasciare sulla PR il prossimo passo preciso, il commit, i test passati o mancanti e lo stato distinto di preview, merge e deploy. Conservare la cronologia in Git, ma tenere una sola decisione corrente per argomento. Non chiedere un riepilogo di informazioni già documentate.

## Correzioni da non perdere · 3 dicembre 2026

- **Indici e schede:** tema e componenti condivisi, non CSS per singola pagina. Indici con filtri coerenti, elenco a sinistra e mappa 2D a destra su desktop. Il 3D è riservato ai contesti previsti dal tema, non agli indici. Collaudare indice, scheda e accesso diretto via permalink su desktop e mobile; tenere come coppia di regressione Montorso Vicentino e Cassago Brianza ([PR #257](https://github.com/MatteoCurro/cima-becco/pull/257)). Per la bonifica Sass, partire dalla [PR #262](https://github.com/MatteoCurro/cima-becco/pull/262) e verificare anche gli import rimasti e il lockfile.
- **CAI:** per la chiusura del censimento usare il macro-import unico ([PR #261](https://github.com/MatteoCurro/cima-becco/pull/261)), senza riattivare il monitor periodico CAI. La rimozione del suo cron è da verificare separatamente dall’import. Questa indicazione non cancella le schedulazioni degli altri importatori. Distinguere le sezioni dell’elenco ufficiale dalle sottosezioni candidate e i dati compilati dalle route effettivamente pubblicate. Un job di preparazione verde non dimostra l’avvenuto deploy Pages.
