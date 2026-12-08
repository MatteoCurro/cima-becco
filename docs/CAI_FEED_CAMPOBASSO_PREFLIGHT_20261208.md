# Feed ufficiali CAI · preflight Campobasso e Reggio Calabria

8 dicembre 2026, 23:25 CET. Sola lettura delle fonti; nessun contenuto importato da questo controllo.

| Sezione | Evidenza | Esito |
|---|---|---|
| Campobasso (`org:cai:sezione:9236001`) | [RSS ufficiale](https://caicampobasso.it/feed/) con HTTP 200, XML RSS e 5 URL canonici distinti sullo stesso host, date di pubblicazione RSS dal 11 novembre al 2 dicembre 2026 | Feed utilizzabile come fonte di scoperta. Include attività organizzate anche da Bojano e dal CAI Molise: l'host identifica l'editore, non l'organizzatore. Nessun corso accertato nel campione. |
| Campobasso | [Calendario delle sezioni molisane](https://caicampobasso.it/calendario-delle-attivita/) con HTTP 200, titolo e host confermati | Destinazione utente sensata per un link di bacheca, da tenere distinta dal feed tecnico e dal calendario corsi. |
| Reggio Calabria (`org:cai:sezione:9244001`) | [RSS ufficiale](https://organizzazione.cai.it/sez-reggio-calabria/feed/) con HTTP 200, 10 URL canonici distinti | I 10 item news già in bozza non sono rilasciati. Due titoli contengono parole relative a corsi/iscrizioni: non bastano per creare una scheda corso. |

Decisione: non assegnare in massa `organizerOrganizationId` in base all'host RSS. Riutilizzare i modelli bacheca e il solo importatore corsi in lavorazione. La data RSS è la pubblicazione, non l'inizio dell'attività. Conservare il collegamento al calendario anche quando una scheda strutturata non è completa. Nessun feed aggiuntivo come requisito per recapiti, nessuna duplicazione del job, nessun rilascio o modifica a `public/data` in questo commit.
