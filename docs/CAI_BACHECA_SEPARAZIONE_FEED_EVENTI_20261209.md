# Bacheca CAI: distinguere pubblicazione, appuntamento e inizio corso

La fase RSS raccoglie soltanto metadati dei post, non un calendario. [WordPress/The Events Calendar](https://theeventscalendar.com/support/forums/topic/custom-event-feed/) espone feed dedicati sotto lo slug eventi; la [specifica RSS](https://www.rssboard.org/rss-specification) distingue una pubblicazione futura da una già avvenuta. I calendari andranno elaborati nell'importatore corsi centrale con date ed entità esplicite.

**Caso reale CAI Cuneo:** nel [feed eventi](https://www.caicuneo.it/event/feed/) `pubDate` corrispondeva all’inizio dell’appuntamento nel [calendario iCal](https://www.caicuneo.it/events/?ical=1). Per i due corsi 2027, l’appuntamento è rispettivamente la presentazione o l’apertura delle iscrizioni, non la prima lezione. Non scrivere `publishedAt` da questi valori, non creare `startsAt`. Resta valido il link al [programma ufficiale](https://www.caicuneo.it/la-scuola/).

- Il parser news riconosce le rotte eventi WordPress note, incluso il self-link dello stesso sito, e le rifiuta. Non blocca il feed editoriale di categoria `/category/corsi/feed/`: i post lì rimangono annunci, non eventi.
- Nei feed editoriali gli elementi con pubblicazione futura sono rimandati (confronto fra istanti con fuso orario), non reinterpretati come date dei corsi. Dati non necessari come testo, foto, nomi, tariffa e data d'inizio restano esclusi.
- **12 unit test passati.** Snapshot acquisiti il 9 dicembre: [news Cuneo](https://www.caicuneo.it/feed/) 3 valide, [news Reggio Calabria](https://organizzazione.cai.it/sez-reggio-calabria/feed/) 10 valide, calendario eventi Cuneo rifiutato. Test eseguiti sui byte reali già ricevuti in HTTPS, non ripubblicati.
- Nessun feed aggiunto, nessuna nuova pianificazione, nessuna scrittura negli export pubblici e nessuna modifica al workflow di merge; protezione del solo importatore news esistente. 
