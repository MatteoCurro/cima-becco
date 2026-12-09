# Feed ufficiali CAI · preflight Campobasso e Reggio Calabria

8 dicembre 2026, 23:25 CET. Sola lettura delle fonti; nessun contenuto importato da questo controllo.

| Sezione | Evidenza | Esito |
|---|---|---|
| Campobasso (`org:cai:sezione:9236001`) | [RSS ufficiale](https://caicampobasso.it/feed/) con HTTP 200, XML RSS e 5 URL canonici distinti sullo stesso host, date di pubblicazione RSS dal 11 novembre al 2 dicembre 2026 | Feed utilizzabile come fonte di scoperta. Include attività organizzate anche da Bojano e dal CAI Molise: l'host identifica l'editore, non l'organizzatore. Nessun corso accertato nel campione. |
| Campobasso | [Calendario delle sezioni molisane](https://caicampobasso.it/calendario-delle-attivita/) con HTTP 200, titolo e host confermati | Destinazione utente sensata per un link di bacheca, da tenere distinta dal feed tecnico e dal calendario corsi. |
| Reggio Calabria (`org:cai:sezione:9244001`) | [RSS ufficiale](https://organizzazione.cai.it/sez-reggio-calabria/feed/) con HTTP 200, 10 URL canonici distinti | I 10 item news già in bozza non sono rilasciati. Due titoli contengono parole relative a corsi/iscrizioni: non bastano per creare una scheda corso. |

Decisione: non assegnare in massa `organizerOrganizationId` in base all'host RSS. Riutilizzare i modelli bacheca e il solo importatore corsi in lavorazione. La data RSS è la pubblicazione, non l'inizio dell'attività. Conservare il collegamento al calendario anche quando una scheda strutturata non è completa. Nessun feed aggiuntivo come requisito per recapiti, nessuna duplicazione del job, nessun rilascio o modifica a `public/data` in questo commit.

## 9 dicembre, 00:54 CET · Lagonegro e Castrovillari

- **Lagonegro (`org:cai:sezione:9242002`):** [RSS ufficiale](https://cailagonegro.com/feed/) verificato HTTP 200, XML, 10 voci con URL univoci dello stesso host. SHA-256 `ca3e2ab722a3209f0ffe669b30c98b5df1b7cf04ff5a6f510d5ccc572222a03f`; pubblicazioni dal 3 settembre al 3 dicembre 2026. Non è stato confermato un corso futuro in questo campione. Non ripubblicare testi né media integrali del feed.
- **Caso di collaudo utile:** la [scheda Monte Coccovello](https://cailagonegro.com/2026/11/11/domenica-15-novembre-2026-monte-coccovello/) è HTTP 200 e indica nel titolo il 22 novembre 2026; il permalink contiene il 15, mentre la pubblicazione RSS è l'11. Non dedurre date di attività da slug o date RSS. È un'escursione, non un corso. Il [corso di primo soccorso del giugno 2025](https://cailagonegro.com/) è storico, non un prossimo corso.
- **Castrovillari (`org:cai:sezione:9244005`):** [programma ufficiale HTML](https://www.caicastrovillari.it/prog.php) disponibile, nessun feed verificato. Il calendario è un link separato; nessun nuovo estrattore HTML per questo pilota.
- **Utilizzo:** usare lo stesso componente bacheca, mantenere distinti notizie e corsi, deduplicare per URL canonico dell'editore e conservare l'organizzatore separato dall'editore. Nessun aggiornamento automatico attivato o feed collegato in questo commit.

## 9 dicembre, 01:53 CET · Campobasso, feed dedicato ai corsi

[Archivio corsi](https://caicampobasso.it/category/corsi/) collegato nella bacheca della bozza, senza togliere il calendario. L'[RSS della categoria](https://caicampobasso.it/category/corsi/feed/) risponde HTTP 200: 5 voci, dal 22 gennaio 2025 al 13 maggio 2026, SHA-256 `cc6429b7008f8d5c767b26f50a043418b5859239e1d147a2323620a9c8afb6c8`. Nessun corso futuro confermato nel campione.

[Il bando ONC 2026](https://caicampobasso.it/bando-2026-corso-di-formazione-per-operatore-naturalistico-culturale-onc-di-1-livello/) separa quattro fatti: pubblicazione 13 maggio, scadenza candidature 25 maggio, test di ammissione 30 maggio e prima lezione 3 giugno. Il feed è della sezione ma l'organizzatore è il Comitato Scientifico Interregionale Campania-Molise. Utile come test per non sbagliare data od organizzatore. Nessun corso aggiunto al catalogo e nessun nuovo job o rilascio.
