# Palestre di arrampicata in Italia: piano operativo

## Primo rilascio
Mappa e indice ricercabile di impianti fisici per arrampicata artificiale e boulder in Italia, non elenco di società affiliate. Schede con URL stabile, nome, comune, posizione e indirizzo verificati, discipline documentate, contatti pubblici dell’impianto e una descrizione originale. Foto e logo solo se riutilizzabili; in assenza mantenere un segnaposto coerente e il link al sito ufficiale. Nessuna falesia naturale inclusa, nessuna sede legale scambiata per un muro, nessun centro fitness senza prova dell’arrampicata. Una società può gestire più palestre; conservare le singole sedi.

Contratti: [Bibbia metadati §20 e §34](MODELLO_METADATI_E_LAYOUT.md), [Community §§5–6](COMMUNITY_PROFILI_E_SOCIAL.md), [piano importatori](PIANO_IMPORTATORI.md). Queste fonti restano canoniche.

## Acquisizione nazionale e riconciliazione
1. Estrarre candidati dalle 20 regioni, a partire dallo snapshot Italia OpenStreetMap già disponibile quando utilizzabile. Intersecare sport/climbing con evidenza di impianto e stato; distinguere pareti artificiali e falesie naturali; OSM non prova da solo che la struttura sia ancora operativa. Conservare attribution e tracciabilità ODbL. [Tag OSM](https://wiki.openstreetmap.org/wiki/Tag%3Asport%3Dclimbing) · [Attribuzione OSMF](https://osmfoundation.org/wiki/Attribution_Guidelines)
2. [FASI: elenco società](https://fasi.web.coninet.it/societ%C3%A0.html) per scoprire organizzazioni e siti, non per assegnare indirizzi o coordinare impianti in automatico. Il [censimento di Sport e Salute](https://www.sportesalute.eu/impianti-sportivi/censimento.html) è un riferimento per cercare lacune; non assumere un export aperto o la facoltà di riuso massivo.
3. Confermare le singole sedi sui siti ufficiali. Prima estrazione mirata di dati strutturati o pagine contatti/servizi/corsi pubbliche; solo dove consentito, parser specifico con cache, limite richieste e arresto su blocchi. Descrizioni scritte dai fatti, non copiate. Non acquisire telefoni o email privati, recensioni, immagini senza licenza, né loghi reospitati senza permesso.
4. Riconciliare per identità impianto: ID fonte e nome normalizzato, comune e indirizzo, contatto o sito di quella sede, vicinanza geografica come indizio e non prova. Omonimi, trasferimenti e impianti condivisi restano in revisione se incerti. Non azzerare dati validi quando una fonte risponde con errore. Una sede amministrativa o un centroide comunale non diventano un marker.
5. Schede: separare corda/lead, top rope, autobelay, speed e boulder; altezza per sala/disciplina in metri, superfici per tipo, noleggio, accessibilità, corsi, orari e prezzi solo se dichiarati; indicare fonte e data per campo. Non applicare l’altezza di una sala all’intero impianto. Link, coordinate e luogo fisico vanno confermati come appartenenti alla stessa sede.

Campione utile per testare le regole: [King Rock Verona, contatti distinti tra impianto climbing, fitness e ASD](https://www.kingrock.it/orari-e-contatti/), [specifica della sala boulder King Rock](https://www.kingrock.it/king-rock/sala-boulder/), [Bside Torino, struttura boulder](https://www.bsideclimbing.it/). Sono esempi di prova, non dichiarazioni di copertura o autorizzazioni per i media.

## Controlli di rilascio
- Provenienza, data, validità, licenza e stato per record; tenere candidati, rifiuti e duplicati separati dalle schede pubbliche. G0 non in sitemap; G1 verificato/noindex secondo contratto; G2 candidabile SEO con contenuto specifico, attribuzione e relazioni reali.
- Indice condiviso con filtri per regione/comune/disciplina, mappa e scheda diretta; mobile e desktop, ricerca e filtri, link esterni, segnaposto, marker e attribution. Niente conteggi “nazionali” senza esporre per regione candidati, unici, verificati, coperti dalle schede e campi mancanti.
- Consegnare prima un lotto end-to-end verificato; estendere sui dataset e siti successivi senza sacrificare identità e qualità. Nessun blocco del sito esistente se una fonte rallenta.

## Seconda fase: notizie, corsi e rivendicazioni
Rivendicazione tramite verifica del gestore, ruolo delegato e revocabile, moderazione e storico. La scheda fattuale Atlas resta distinta da notizie e modifiche proposte. Una news ha titolo, testo originale, foto con riuso, autore, data e stato; un corso è un oggetto separato, con organizzatore e sede, indoor/outdoor, disciplina, livello, date e fuso orario, stato, iscrizione e prezzo esterno se pubblicato. Il calendario aggrega per zona, periodo e disciplina, non visualizza come attivi corsi annullati o scaduti. I corsi organizzati fuori dalla palestra mantengono sede o luogo di svolgimento separato.

La Bibbia corrente prevede gratuità di rivendicazione e pubblicazione. Distinguere il prezzo del corso del gestore da eventuali tariffe della piattaforma: non abilitare queste ultime né contattare strutture nel primo rilascio. Una proposta di monetizzazione della piattaforma è una scelta successiva da esplicitare nella Bibbia prima di implementarla.

## Prime gallerie ufficiali e media utilizzabili

Per offrire immagini senza copiare i file dove il riuso non è dichiarato, prevedere il link esterno «Foto della palestra» alla galleria della struttura. Prime fonti testuali verificate: [Bside Torino: pagina con foto delle sale e credito al fotografo](https://www.bsideclimbing.it/palestra/), [Stone Monkey Firenze: galleria ufficiale](https://www.stonemonkey.it/index.php/it/la-palestra/gallery), [King Rock Verona: sala boulder](https://www.kingrock.it/king-rock/sala-boulder/). Diverso da una copertina reospitata: il primo lotto contiene una [foto di archivio di Salewa Cube Bolzano Sud](https://commons.wikimedia.org/wiki/File:Salewa_Climbing_Wall_1,_Bolzano_Bozen,_Italy.jpg), Emilio2005, CC BY-SA 3.0, identificata per quella sede e non riusata su altre palestre della catena. Non copiare file dalle schede Google: [regole Google Maps Platform per lo SEE](https://cloud.google.com/terms/maps-platform/eea).

## Dimensione attesa e regioni mancanti

Per pianificare il censimento: **180–250 strutture fisiche attive**, obiettivo di lavoro intorno a **220**. Non è un conteggio nazionale accertato. [Planetmountain](https://www.planetmountain.com/it/palestre-di-arrampicata) mostra 217 schede in archivio; [Julz](https://www.julz.it/arrampicata/) riporta 245 indirizzi da una rilevazione di novembre 2026 ma comprende anche luoghi di arrampicata all’aperto. Sono fonti di confronto, non dati da copiare o sommare; alcuni impianti possono mancare da entrambe, altri risultare chiusi, duplicati o fuori perimetro. Il [portale Sport e Salute](https://dovefaresport.sportesalute.eu/) serve da riscontro. Cambiare l’intervallo quando c’è un inventario deduplicato con stato per regione, non quando cresce un singolo elenco.

Il pilota contiene 18 palestre in 10 regioni. Il prossimo lotto attraversa prima le regioni a zero del pilota, senza soglia fittizia di una palestra per regione:

| Regione ancora assente | Primo riscontro ufficiale o candidato da approfondire |
| --- | --- |
| Abruzzo | [Blockland](https://www.blockland.it/) e [Blockhaus](https://www.blockhausclimbing.it/) |
| Basilicata | Incrocio FASI e Sport e Salute da completare; nessun indirizzo indoor validato in questa ricognizione |
| Calabria | [LaCrux a Siderno](https://www.lacruxssd.it/) |
| Emilia-Romagna | [UP Urban Climbing Bologna](https://www.upurbanclimbing.it/) e [Equilibrium Modena](https://equilibriumarrampicata.it/palestra-arrampicata/) |
| Liguria | [Sisport, Genova](https://www.sisportgym.com/palestra-di-arrampicata/) |
| Marche | [Ancona Rock Climb](https://www.anconarockclimb.it/palestra/) |
| Molise | [Morgia Climbing](https://morgiaclimbing.it/) come pista; sede, apertura e natura dell’impianto ancora da convalidare |
| Puglia | [Foxtail, Martina Franca](https://www.foxtail.it/la-palestra/) e [K2 Indoor, Putignano](https://www.k2indoor.it/dove.html) |
| Umbria | [Metropolitan Boulder, Perugia](https://metropolitanboulder.it/informazioni/) |
| Valle d’Aosta | [Climbing Center Courmayeur](https://climbingcentercourmayeur.com/); non dedurre che altre strutture regionali siano aperte |

Per ogni regione: indicare fonti esplorate, numero di candidati unici, numero di palestre confermate, chiusure/duplicati e casi da verificare. Ricontrollare le sedi fisiche prima di promuovere i candidati dal piano al catalogo.

## Uso dell’archivio Planetmountain

Usare [le palestre di Planetmountain](https://www.planetmountain.com/it/palestre-di-arrampicata) come lista di scoperta, navigando le pagine regionali e poi le singole sedi. Per ogni candidato conservare URL, denominazione e località di fonte, con stato da verificare. Nome, indirizzo, discipline e misure riportati dall’archivio sono indizi o fonti secondarie per singolo fatto: per pubblicare il record confermare almeno sede fisica, indirizzo e attività con il gestore o un’altra fonte primaria. Se due fonti divergono, registrare il conflitto; niente copia di descrizioni, foto o struttura integrale del repertorio. Un dato misurabile riportato solo da una fonte secondaria può restare come candidato con provenienza, non come fatto verificato della scheda.

Prove di riconciliazione:
- [Marche](https://www.planetmountain.com/it/palestre-di-arrampicata?regione=Marche): la voce della struttura comunale di via Persiani va confrontata con [la sede di Ancona Rock Climb](https://www.anconarockclimb.it/palestra/), non aggiunta come seconda palestra senza riscontro.
- [Umbria](https://www.planetmountain.com/it/palestre-di-arrampicata?regione=Umbria): due voci a Terni rimandano allo stesso indirizzo di via la Romita 6 e allo stesso recapito. Trattarle come un candidato duplicato; verificare nome, gestore e stato attuali prima della scheda.
- [Puglia](https://www.planetmountain.com/it/palestre-di-arrampicata?regione=Puglia): le due voci di Climber’s Club a Foggia condividono il recapito ma mostrano civici differenti. Verificare trasferimento o doppione. [Foxtail, Martina Franca](https://www.foxtail.it/la-palestra/) mostra perché va affiancata una ricerca sui siti ufficiali alle quattro voci di quel filtro: l’assenza dall’archivio non è prova di assenza di una palestra.
- Il filtro regionale osservato nell’archivio non include tutte le 20 regioni. Continuare anche su OSM, FASI, sport e turismo locali, Comuni e siti delle palestre; non derivare la copertura nazionale dalla sola lista di un editore.

## Orari di apertura

Gli orari sono un dato operativo della scheda, non una frase nella descrizione. Mostrare gli orari ordinari di accesso del pubblico, in ora locale (`Europe/Rome`), con intervalli per giorno, fasce multiple se esistono, fonte ufficiale e data di ultima verifica. Tenere separati orari della segreteria, primo accesso su prenotazione, corsi e attività di altre discipline o altre sedi della stessa catena. Distinguere giorno esplicitamente chiuso da dato mancante. Un orario stagionale deve avere il proprio periodo o una nota visibile; le eccezioni festive richiedono un avviso datato. Se due pagine ufficiali divergono, linkare la fonte senza scegliere arbitrariamente un orario. Non attivare «aperto ora» o `openingHoursSpecification` per dati incompleti, incompatibili o scaduti.

Casi di accettazione: [Double Dyno](https://doubledyno.it/) dichiara il sabato chiuso al pubblico anche se ha un corso quel giorno; [B-Side](https://www.bsideclimbing.it/) ha periodi diversi per sabato e domenica; [Salewa Cube Bolzano Sud](https://www.salewa-cube.com/it/headquarter), [WaltherPark](https://www.salewa-cube.com/it/waltherpark) e [Varese](https://www.salewa-cube.com/it/varese) hanno orari distinti. In [Arena Boulder](https://www.arenaboulder.it/) la home e la [pagina contatti](https://www.arenaboulder.it/contatti/) indicano ore di apertura differenti: caso da riconciliare prima di pubblicare le fasce.
