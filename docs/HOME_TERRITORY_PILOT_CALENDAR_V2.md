# Focus 2.0: primo calendario di prova, non attivo

Nove giorni simulati, dal **5 al 13 dicembre 2026**, orario Europe/Rome. Sono date di collaudo, non un impegno di pubblicazione. Scaduto il nono giorno il lettore di prova non seleziona nulla e non fa ripartire il ciclo. La home reale conserva il proprio feed V1: nessun cambio al renderer, alla camera, alle landing, alle sitemap o alle programmazioni.

| Data di prova | Scena | Entità | Diametro conservativo |
|---|---|---:|---:|
| 5 dic | Rifugio Puez | 6 (5 indipendenti + palestra) | 7,03 km |
| 6 dic | San Nicola | 3, senza foto | 2,03 km |
| 7 dic | Siusi allo Sciliar | 7 (due tracce intere) | 7,55 km |
| 8 dic | Castelletta | 6 | 4,39 km |
| 9 dic | Bobba Giovanni | 4 | 5,45 km |
| 10 dic | Familienrundweg | 7 (due tracce intere) | 6,78 km |
| 11 dic | Castrogiovanni Attilio | 4 | 7,97 km |
| 12 dic | Pian della Fioba | 6 | 7,58 km |
| 13 dic | D’Arcangelo Nicola | 5 | 7,28 km |

I primi tre casi corrispondono alla precedente prova privata. Le altre sei voci sono esclusivamente contenuti di collaudo, non un’approvazione utente o una nuova verifica visiva della camera ravvicinata. Nessun riempitivo, nessuna promozione da G0, nessuna estensione oltre 8 km: 8 giorni su 9 hanno 4–7 membri, l’unica scena da 3 è volutamente compatta. L’eventuale palestra non contribuisce al minimo. Titoli e posizioni derivano dal campione; una relazione di prossimità non garantisce un collegamento o la percorribilità.

Controllati i **12** candidati ammessi per identità, nome, categoria, stato, punti, permalink canonico e numero di vertici sui cataloghi e sulla build dello snapshot #323. Il registro conserva fonte di revisione, composizione esatta e impronte SHA-256 per le geometrie complete; nessun punto aggiunto, traccia ritagliata o scorciatoia. Il risultato non approva gli altri candidati del censimento (784). Delle 20 scene riviste, **5** restano in revisione e **3** in hold editoriale come nella ricognizione. Altri **3** candidati restano fuori da questo calendario, per il renderer: Monte Calino/San Pietro ha due allineamenti tecnici PAT da non trasformare in pin o sentieri; al Gruppo del Cristallo il poligono di Landro non va sostituito con un pin; per Ghislandi manca una nuova prova mobile che liberi il pin Brumano dal controllo zoom. Verifiche cartografiche, sito privato e rollout sono passaggi separati.

```sh
npm run build
CB_PILOT_DIST="$PWD/dist" node --test tests/home-territory-pilot-calendar-v2.test.mjs tests/home-territories-v2.test.mjs
node scripts/prepare_home_territory_calendar_v2.mjs . dist
node scripts/prepare_home_territory_calendar_v2.mjs . dist --at 2026-12-04T23:00:00Z
```

La selezione usa la stessa funzione data/ora di Roma di Cima Becco. Nella verifica HTTP locale 67 permalink dei 12 candidati rispondono 200 con canonical corrispondente; / continua a servire l’app e /data/home-editorial-v1.json i suoi 11 territori. Il JSON di prova è in docs/data, non in public o dist. L’entry point di rehearsal non è una mappa visuale: conserva riferimenti, inquadratura e impronte per il renderer approvato ma non crea un secondo renderer né lo monta in home.

## Data d'avvio esplicita, solo simulazione offline

Le date 5–13 dicembre rimangono nel JSON come prove storiche. Il comando esistente `--at` conserva la rehearsal originale. Per preparare un futuro pilota senza rifare il calendario, il selettore nello stesso script può usare una data civile esplicita `YYYY-MM-DD` di Europe/Rome. Calcola i giorni di calendario a Roma (non blocchi di 24 ore), mantiene ordine e oggetti esatti delle nove scene, finisce dopo il nono giorno e non ruota di nuovo. Senza data, con data non valida, prima dell'avvio o dopo la fine restituisce `null`: il consumatore futuro deve mantenere la home V1. Nessuna lettura da env, cron o collegamento alla home/preview visuale.

```sh
# Spento: null, anche se la data simulata cade nei vecchi 5–13 dicembre.
node scripts/prepare_home_territory_calendar_v2.mjs . dist --pilot-at 2026-12-05T12:00:00Z
# Solo simulazione di avvio in ritardo: mezzanotte di Roma del primo giorno.
node scripts/prepare_home_territory_calendar_v2.mjs . dist --pilot-at 2027-03-26T23:00:00Z --start-date 2027-03-27
```

La data d'esempio non è una proposta di rilascio. Una futura attivazione richiede la data scelta e la nuova conferma dell'anteprima da parte di chi pubblica.
