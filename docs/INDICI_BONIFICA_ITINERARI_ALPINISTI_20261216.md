# Indici, bonifica itinerari, recupero storico — 16 dicembre 2026
Mandato: rendere raggiungibili Itinerari, Scialpinismo, Vie alpinistiche e Alpinisti; promuovere esperienze complete, non i frammenti della rete.

## Indici
La verifica live ha mostrato /itinerari/ con 293 schede in una lista statica ma nessun collegamento dal menu Esplora dell'app. Il menu e la barra categorie ora puntano ai percorsi canonici; il footer e le directory condividono la navigazione.
I tre indici di attività riusano URL e geometrie esistenti, con ricerca, metriche quando disponibili, ordinamento e fonte. Se un URL non ha una pagina realmente renderizzata, non entra nell’indice; duplicati di geometria esatta (anche inversa) vengono esclusi dall’elenco senza eliminare record. Un titolo esplicitamente ciclistico rimane in review, senza modificare il suo URL. Gli indici sono statici e non sono una nuova mappa interattiva.
Il catalogo legacy contiene 146 itinerari MEMO/ANPI, 3 anelli Regione Piemonte già accettati dal validatore di fonti complete, più 1 anello proposto con partenza documentata. Esporli nel medesimo indice Itinerari come riferimenti alle schede esistenti, non creare copie. Non è verifica della percorribilità attuale né di parcheggi. Fonte, GPX, URL, ID e storico preservati.

## Bonifica della rete
20279 trail nel DB; classi: 253 named_closed, 314 named_long, 268 named_not_closed, 337 other_closed, 1111 documented_endpoints, 583 near_poi, 17413 network_review. Tutti unreviewed. 2866 priorità di approfondimento; non è il numero di itinerari approvati.
156 trail hanno un borgo vicino a un estremo (at entro 5%, distanza <=150m), 8 a entrambi, 1 proposta con partenza documentata. Un borgo vicino al tratto non certifica un accesso. Non esiste un campo parcheggio verificato nella base attuale.
Gate successivo: validare continuità reale/ordine dei segmenti rispetto ai nodi OSM e GPX; verificare partenza da parcheggio, fermata, paese o trailhead collegato al percorso da una connessione pedonale documentata (non semplice buffer); per anelli verificare chiusura topologica, per A/R ritorno esplicito, per traversate entrambi gli accessi e logistica; verificare restrizioni foot/access e dati ufficiali; non inventare collegamenti o difficoltà, preservare identità legacy e provenienza. Riusare trail_review_v1, stage_proposed_hiking_loops_v1.mjs, routeQuality.ts. Nessuna eliminazione massiva; il resto resta rete consultabile. La percorribilità attuale richiede verifica delle condizioni e non è inferibile automaticamente.
## Alpinisti
Archivio storico V9 recuperato byte per byte: artifact 16192143480, run 48112174345, SHA256 72a0ae9895383a76737deb86c2eaff9d9220855195e3ddca1332fc244d5edcd7. 485 persone, 2.853 eventi, 3.353 vie candidate nel report, 10.383 riferimenti, 293 menzioni, 1.030 partecipazioni originali, 1.468 collegamenti fonte; 134 persone prioritarie e 53 media candidati. Non pubblicare registry privato: publicationAllowed=false. Conservato anche in Supabase; incrociare QID e fonti dei candidati, verificare licenze/media e relazioni reali con cime/vie. I quattro lotti originali sono presenti anche nella Library.
Il catalogo già pubblico people-v1.json contiene 1021 persone, 97 con ruoli alpinista, scialpinista, arrampicatore o guida alpina; 61 biografie, 32 foto candidate verificate. Esponiamo esclusivamente queste identità già pubbliche, filtrando i record G1/linked e le licenze; 11 QID si sovrappongono alle 213 private draft; 86 QID aggiuntivi, unione potenziale 299. Nessuna promozione diretta delle 213 bozze o dei 60 eventi. Prossimo gate: arricchimento per QID, unificazione canonica, 272 persone legacy senza QID e 2793 eventi residui, poi pubblicazione CMS della storia senza dichiarare tutte le ascensioni prime ascensioni.

## Relazioni tra schede — ricognizione 17/12/2026
Obiettivo: navigazione bidirezionale tra identità realmente pubbliche, senza nuova
tassonomia, mappa parallela né promozione delle bozze storiche.

- Nei 97 profili di alpinisti già pubblici, **95 nascite documentate** puntano,
  con ID canonico e fonte Wikidata P19, a **45 comuni distinti** che possiedono
  una scheda pubblica renderizzabile. La proiezione `activity-alpinisti-v1.json`
  include ora collegamenti tipizzati (nascita, residenza, lavoro dove verificati),
  senza coniare nuove identità e senza usare la sola omonimia.
- Il dossier alpinista usa il modulo comune `DossierTemplate.related`;
  le card dei personaggi nei comuni rimandano allo stesso permalink
  `/alpinisti/#wikidata-q...` solo quando quel QID è incluso nella proiezione
  pubblica, con nome coincidente. Gli altri restano consultabili con le fonti
  esistenti, senza finti profili.
- Restano protetti **60 eventi di prima ascensione candidati** (non tutti prime
  ascensioni certificate), i collegamenti `ascension_of` alle cime e i soli
  9 `participant_in` attualmente normalizzati; i 2.853 eventi dell'archivio V9
  vanno riconciliati per fonte, cima, data e persona **prima** di essere
  navigabili. Non pubblicare `publicationAllowed=false`.
- Altre relazioni da sfruttare, già presenti nel DB/release: cima ↔ itinerario,
  scialpinismo ↔ cima principale, vie alpinistiche ↔ cime/rifugi, trekking ↔
  tappe, falesia ↔ settore ↔ via, oltre a partenza/arrivo e prossimità.
  La proiezione C2C delle 406 coppie verificate è già descritta in
  `C2C_VERIFIED_ROUTE_ASSOCIATIONS_20261216.md`: riusarla, non rigenerarla.
- Semantica UI: **documentato / attraversa / termina / nelle vicinanze**
  devono avere etichette diverse; non derivare accessibilità da prossimità.
  Le relazioni reali si presentano in blocchi compatti del dossier condiviso.
- Mappa: il tracciato della scheda resta protagonista. Gli itinerari collegati,
  se hanno un GPX indipendente verificato, sono **secondari**, caricati on-demand
  e visibili solo quando selezionati dal blocco relazioni, con stile attenuato e
  legenda esplicita. Le ascensioni documentali senza GPX non generano linee
  immaginarie. Nessun caricamento di decine di tracce in ogni scheda.
