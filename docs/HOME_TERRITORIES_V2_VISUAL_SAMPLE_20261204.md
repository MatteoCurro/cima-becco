# Focus territoriali: campione visivo preliminare (4 dicembre 2026)

Campione ragionato di 20 composizioni dal lotto precedente; include zone a copertura bassa, una scena senza foto trovate nei cataloghi controllati, una con palestra, due ferrate nello stesso quadro, percorsi brevi e uno di 10,09 km, scene da 3 fino a 8 elementi e due aree di confine. Non è un campione rappresentativo delle prevalenze nazionali.

## Cosa ho potuto vedere

- **Produzione V1:** su desktop ho visto la scena reale “Intorno a Moena” (5 elementi) con foto e meteo. In questo browser il renderer WebGL non era disponibile: l'interfaccia annunciava il fallback 2D; nessuna mappa interattiva o occlusione del terreno verificata. Delle 20 scene, nessuna composizione V2 è selezionabile nell’interfaccia attuale. Soltanto una traccia è comune a uno dei focus già nel feed V1 (Alta via dei Fassani), ma la sua composizione V2 è diversa e in revisione.
- **Diagnostica locale:** proiezione 2D senza DEM o immagini satellitari; marker e tutti i 1.100 vertici delle geometrie del campione rientrano nella cornice sia su 800×540 sia su 360×540, con margini. Misura semplificata delle collisioni: 7/20 scene con etichette sovrapposte su desktop, 12/20 su mobile, 5/20 con almeno una coppia di pin entro 20 px su mobile. Non sono collisioni misurate nel renderer pubblicato.
- **Tavola ispezionata:** [tre confronti desktop/mobile](data/home-territories-v2-visual-sheet-20261204.svg), con punti e geometrie reali. Con 8 elementi e la traccia del Sentiero SI, il fondovalle di Corvara affolla la mappa: suggeriti priorità all’ancora, alla traccia e alle categorie più informative; mostrare in lista o al tap le etichette accessorie, senza riscalare per aggiungere una palestra né nascondere la traccia. Al Puez palestra e centro di Corvara si sovrappongono a questi zoom: raggruppare/interagire, non eliminare i luoghi distinti. A Riva la traccia tecnica dell’Amicizia e Santa Barbara restano separate nei dati ma richiedono disambiguazione visiva.

## Esito editoriale sul campione

Dopo la revisione geometrica e nominale: **12 candidati da provare nel modello B/C, 5 da rivedere, 3 da tenere fuori provvisoriamente**. Nessuno è approvato visivamente per la pubblicazione. Nel report JSON sono riportati tutti i venti casi, il contesto, le dimensioni, le collisioni e la motivazione.

| Caso | Esito |
|---|---|
| Rifugio Vajolet | Non mostrare la composizione originale. Il bivacco Costa Baton `cai:922202102` ha amministrazione Forni di Sotto (UD) ma punto fonte 46.4213, 11.6126 presso il Catinaccio; era l'unico membro con indicazione regionale e la trasferiva erroneamente al Vajolet. [SAT colloca il Vajolet in Val di Fassa](https://www.sat.tn.it/vajolet/); [CAI FVG colloca Costa Baton a Forni di Sotto](https://www.cai-fvg.it/sentieri-e-rifugi/rifugi-e-opere-alpine/opere-alpine/220-capanna-alpina-costa-baton/). Escluso il solo punto conflittuale dal prototipo; niente correzioni indovinate al catalogo. |
| Soardi | Il record rifugio e il record bivacco distano circa 14 m. La [sezione CAI Ciriè](https://www.caicirie.it/rifugi/nome-rifugio-2/) documenta il Bivacco Soardi Fassero; riconciliare gli ID prima di far valere due entità. Per ora il campione lo segnala senza modificare il catalogo o rimuovere automaticamente entrambi i record. |
| Piero Vacca | Il titolare [CAI Susa ha pubblicato un avviso di dismissione](https://www.caisusa.it/joomla/home/1500-dismissione-bivacco-piero-vacca); non proporre la scena come itinerario o struttura disponibile senza controllare il dossier storico e la natura della dismissione. |
| Col Rodella | Cima e falesia nominativamente uguali, distinte nel catalogo: usare qualificatore di categoria o far scegliere una sola etichetta. |
| Sentiero SI | Titolo non identifica un territorio; tenere ID di traccia, non progettare il titolo del focus prima di verificare un luogo-guida appropriato. |

Non deduciamo più la regione di un'ancora dalla regione di un vicino: la regione è nota dal dato dell’ancora o resta nulla. Alla ripetizione sullo stesso snapshot, **784** scene invece di 786, **691** entro 8 km e **93** fra 8 e 12; **416** senza regione dichiarata (prima 91). Sono due scene in meno, non 325 scene scomparse: cambia principalmente la certezza dell’etichetta amministrativa. Il catalogo pubblico e il feed V1 non cambiano. Prima di B/C occorre convalidare anche gli altri casi in hold e usare confini ufficiali se utile alla distribuzione, non rinominare per prossimità.
