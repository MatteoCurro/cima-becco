# CAI Cuneo: due feed, tre tipi di data (09/12/2026)

Prova di preparazione, **nessuna modifica pubblica**. La [scheda Cima Becco](https://www.cimabecco.it/sezioni-cai/cai-cuneo/) e il JSON pubblico rispondono 200: 3 news già presenti, link a scuola e agenda, nessun corso strutturato. Il feed principale risponde 200 e il parser esistente riproduce esattamente i tre URL pubblici: 0 nuove news, 0 duplicati da importare.

| Sorgente ufficiale | Prova | Decisione |
| --- | --- | --- |
| [RSS news](https://www.caicuneo.it/feed/) | 3 novità storiche, stesse tre URL del sito | Riutilizzare il canale news, niente nuovo job. |
| [RSS eventi](https://www.caicuneo.it/event/feed/) | 5 elementi. Il parser generico li chiama tutti news e tratta `pubDate` come pubblicazione, ma coincide con `DTSTART` di iCal | Non registrare come feed news. |
| [iCal](https://www.caicuneo.it/events/?ical=1) | HTTP 200, 5 VEVENT, TZID Europe/Rome | Date degli appuntamenti, non inizio garantito dei corsi. |
| [REST calendario 2027](https://www.caicuneo.it/wp-json/tribe/events/v1/events?start_date=2027-01-01&end_date=2027-12-31&per_page=20) | HTTP 200, 2 record categoria `corsi`, ID 31336 e 31427 | Fonte candidata per il solo importatore centrale, senza aggiungere una corsia parallela. |

- [Alpinismo 2027](https://www.caicuneo.it/event/corso-base-alpinismo-2027/): **4 aprile, 21:00 Europe/Rome = presentazione e preiscrizioni**, prima pratica indicativa 24 aprile. Le teoriche non hanno un primo giorno esplicito: inizio corso non confermato.
- [Roccia 2027](https://www.caicuneo.it/event/corso-roccia-2027/): **4 settembre, 21:00 Europe/Rome = apertura iscrizioni**, prima pratica indicativa 18 settembre. Le teoriche non hanno un primo giorno esplicito: inizio corso non confermato.
- Dedup di controllo: stesso organizzatore `org:cai:sezione:9212006` e stesso URL canonico nei tre canali su entrambi i corsi, 0 incroci con le 3 news live. Conservare precisamente la semantica della data, oppure mostrare solo il link alla [scuola](https://www.caicuneo.it/la-scuola/) finché il modello non la distingue. Non copiare testi, media o recapiti di persone. Non attivare ora import o pubblicazione.

**Impronte SHA256 di riscontro:** news `ccd5b237b84aad41e9ccf4ca31a0c8f7a58b1dbe0d0cd6510d8ac1c9b0dbc7a3`; eventi `3c1e27383cec1446acb435a61e7e1d2a07202a2da7ba77e1ad4fc862fe909b24`; iCal `aabfa88913e8deaad8a2604a0c3ea73470de0a6cb1546c888f37d4a843bcac4e`; REST `71c840f668147acfda82953eefc7b15c4a6d88d6bbe047d483a79a44f6d634c2`. Consultazione 04:21–04:22 UTC.
