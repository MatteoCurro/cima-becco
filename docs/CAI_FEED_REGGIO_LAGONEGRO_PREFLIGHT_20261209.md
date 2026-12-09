# Feed CAI: verifica Reggio Calabria e Lagonegro, 9 dicembre 2026

Solo preflight per il flusso esistente; nessun cron, nuovo importatore, modifica a DB o pubblicazione. Due RSS ufficiali validi: [Reggio Calabria](https://organizzazione.cai.it/sez-reggio-calabria/feed/) e [Lagonegro](https://cailagonegro.com/feed/), 10 voci ciascuno nel campione effettivamente letto. Reggio ha già 10 notizie nella bozza; Lagonegro non è stato importato in questo passaggio.

| Caso | Dato verificato | Risultato atteso |
| --- | --- | --- |
| [Operatori sentieri, prima edizione](https://organizzazione.cai.it/sez-reggio-calabria/2026/03/corso-formativo-operatori-per-la-manutenzione-e-gestione-dei-sentieri-del-parco-nazionale-daspromonte/) | RSS 17 marzo, categoria Uncategorized; scadenza iscrizione 23 marzo alle 12, ora locale. | Non usare pubblicazione o scadenza come data di inizio. Scheda distinta, non un prossimo corso. |
| [Operatori sentieri, seconda edizione](https://organizzazione.cai.it/sez-reggio-calabria/2026/04/seconda-edizione-del-corso-operatori-per-la-manutenzione-e-gestione-dei-sentieri-del-parco-nazionale-daspromonte/) | RSS 30 aprile, categoria Comunicati Stampa; scadenza 4 maggio alle 12, ora locale. L'articolo rinvia al programma per il calendario. | Non deduplicare sotto la prima edizione solo per nome. Non inventare inizio e fine. Non promuovere a corso imminente. |
| ORTAM, comunicazione regionale ripresa da Reggio | NFKC del titolo rivela «Corso» mentre categoria RSS è Pranzo Sociale. | Una categoria RSS non prova il tipo di attività; l'ente che pubblica il feed non è automaticamente l'organizzatore del corso. |
| Lagonegro, Monte Coccovello | Data RSS 11 novembre; il titolo dice 22 novembre; il vecchio slug cita 15 novembre. | URL utile all'identità, non prova del giorno dell'evento. |

Alla connessione del flusso centrale, mantenere la provenienza e la chiave URL canonico per evitare che una stessa voce compaia sia come notizia sia come corso. Distinguere le edizioni con dati ufficiali (URL distinti e programma/scadenza). Un annuncio senza data di prima lezione resta consultabile dalla bacheca, non entra nel calendario dei corsi futuri. Non scaricare allegati attraverso URL accorciati nel feed automatico senza verifica del dominio finale e della provenienza. Nessuna nuova voce pubblicata.

## Controllo 03:52 CET: Lagonegro riusa l'importatore esistente

- Sito della sezione e RSS: HTTPS 200, nessun redirect. Il parser `scripts/import_cai_board_v1.py` accetta **10/10** voci, 10 URL distinti e zero errori su RSS SHA-256 `ca3e2ab722a3209f0ffe669b30c98b5df1b7cf04ff5a6f510d5ccc572222a03f`. Solo metadati: nessun corpo, foto, inizio/fine o evento; i due test negativi (host estraneo, altra sezione sul multisito) vengono respinti.
- Dossier Lagonegro G1: nella bozza aggiunto solo il link navigabile «Notizie e iniziative della sezione» alla bacheca, non il link XML. `itemsImported:false`; non passa attraverso il rilascio RSS riservato ai G2. Nessun altro dossier o contatore cambiato; Reggio Calabria conserva le 10 notizie già in proposta. Nessun nuovo cron, cambio di qualità, DB o pubblicazione.
- Il parser prova che la fonte è utilizzabile, non che gli appuntamenti abbiano tutti date o che la sezione sia l'organizzatore delle notizie riprese. La connessione dei corsi resta nel flusso esistente.
