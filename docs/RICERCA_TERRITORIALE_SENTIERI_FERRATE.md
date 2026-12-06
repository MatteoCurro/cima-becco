# Ricerca territoriale: sentieri e ferrate

## Ripartenza e priorità (6 dicembre 2026)

- **P0: mappa 2D topo → punto → risultati.** Un solo motore mappa, riusare lo shell e il renderer esistenti. All'apertura, nessuna traccia. Il punto si imposta con clic/tap o con «Cerca qui» sul centro; il cerchio resta ancorato lì e mantiene la stessa dimensione sullo schermo. Aumentando lo zoom il raggio in metri diminuisce, riducendolo il raggio aumenta. Dopo lo zoom si aggiornano i risultati; il semplice spostamento della mappa mantiene centro e risultato. Filtro Sentieri/Ferrate/Tutti. Mostrare separatamente «Partono qui» (accesso effettivo documentato dentro il cerchio), «Passano qui» (geometria validata che interseca l'area, senza affermazioni sulla partenza), e «Tratti della rete» come livello distinto quando disponibile, mai come escursioni proponibili. Evidenziare le geometrie solo dopo la ricerca, e l'intera posizione di una traccia su selezione.
- **P0 parallelo: pannello.** #367 è in produzione (grafica comune e flusso dei contenuti già gestibili); restano campi dell'Atlante. Primo lotto: sito e telefono istituzionale CAI/palestre con salvataggio, storico, pubblicazione esplicita e ritorno al dato Atlas al ritiro; non condividere file col GPX. Il #372 resta spento e non blocca quel lotto; prima dell'attivazione GPX serve la revoca dallo storico dopo nuovo accesso.
- **P1: copertura e qualità geografica.** Estrarre l'indice pubblicabile, a partire dall'inventario nazionale, non continuare a rifinire il solo campione alpino. Una cella elaborata non è una regione coperta: indicare popolata, elaborata senza esiti, mancante o errore; misurare anche le reti regionali, non il totale delle way. Pilota verticale in almeno un'area già nota e una carente, poi lotti per Centro, Sud, Sicilia e Sardegna, con controllo di provenienza, duplicati e ruoli. Distinguere Italia e Alpi confinanti usando geometrie e confini reali, non il nome della cella.
- **P1: completezza CAI e ferrate.** CAI: riconciliare sezioni/sottosezioni con ID e sezione madre, prima di foto e rifiniture. Ferrate: matrice unica per identità/area/ruolo/copertura GPX; importare file riutilizzabili, non sostituirli con link. Priorità di consegna: collaudare #335 per la prossima finestra, poi altri lotti autorizzati; #369 è lavoro editoriale e non sostituisce le tracce.
- **Dopo:** Focus 2.0, lotti di dettaglio Palestre, profilo Community e rifiniture già pronte restano in coda, senza confondere le bozze con il sito live. Analytics #325 chiuso. Un rilascio effettivo alla volta; verifiche concentrate sugli esiti, non ripetute per ogni cambiamento.

## Diagnosi verificata

1. Il legacy riusa i dati caricati dalla vista per lista e ricerca, e limita le celle allo zoom/viewport (`src/App.tsx`, `src/lib/routeTiles.ts`). Era già annotato il 4 dicembre; non era stato sostituito con una ricerca sull'archivio. Manifest main del 5 dicembre sera: **41.460 record, 50/107 celle lavorate, 48 popolate**. Da 44° in su **38.714 record**; a 43° 2.745 e a 40° un solo record. Esistono Alpi occidentali e Appennino settentrionale: il problema non è «zero fuori Nord-Est», è la scopertura quasi totale più a sud. Sono record importati, non itinerari indipendenti e verificati. Il raccoglitore scrive ogni percorso soltanto nella cella del centro della bounding box (`scripts/harvest_routes.py`): cercare solo nella cella del punto perderebbe attraversamenti.
2. Il pianificatore già esistente usa BRouter esterno per più tappe e non costruisce ferrate; non è il nuovo motore. Il [catalogo nazionale OSM #186](https://github.com/MatteoCurro/cima-becco/pull/186) è separato dalla pipeline pubblica. Il grafo a ID nodo era un pilota G0 e [#76](https://github.com/MatteoCurro/cima-becco/pull/76) ha in seguito prodotto solo candidati senza routing o itinerari canonici. La somma «record importati» non prova né copertura operativa né concatenazione.
3. Il legacy concatena estremi entro circa 12 m e chiama «partenza» il primo punto geometrico (`scripts/import_osm_routes.py`, `src/lib/routes.ts`). La prossimità non attesta un incrocio né che un utente possa raggiungere il punto. Un frammento in quota rimane un frammento; per una ferrata accesso, attacco, tratto attrezzato e rientro sono ruoli distinti.
4. CAI: 533 schede censite di fonte nazionale; 160 strutturate verificate e 373 di base. Non sono tutte le sottosezioni: nel lotto della [macroimportazione](CAI_NATIONAL_MACRO_IMPORT_20261203.md), 131 candidate, 46 con sezione madre riscontrata, 0 codici figli verificati in quel lotto. #371 arricchisce due identità esistenti, #336 recapiti e audit, nessuno aumenta il censimento base. Il bilancio 2025 è un confronto storico, non un denominatore deduplicato attuale. Le sei regioni con differenze da riconciliare nominativamente sono Liguria, Lombardia, Lazio, Campania, Sicilia e Sardegna. Periodico CAI resta spento.
5. Ferrate: 86 G2 del corpus VieFerrate (74 ferrate e 12 sentieri attrezzati), 17 territoriali G2 da non sommare senza riconciliazione. Le 249 relazioni censite della fonte non costituiscono totali nazionali univoci. [#307](https://github.com/MatteoCurro/cima-becco/pull/307) ha cinque GPX locali PAT verificati online; [#335](https://github.com/MatteoCurro/cima-becco/pull/335) aggiunge in bozza Canalone e Dino Buzzati. Sono cartografia del tratto documentato, non registrazioni GPS dei giri completi. Il [registro riuso GPX](FERRATE_GPX_HANDOFF_V1.md) distingue originali disponibili ma bloccati per riuso da download non raggiungibili.

## Contratto di ricerca e concatenazione

- Indice leggero di riferimenti con geometrie/bbox **assegnate per intersezione** e dedup per ID stabile; nessuna richiesta di tutte le tracce d'Italia. Verifica finale distanza da **segmenti**, non solo dai vertici. Rispettare parti e lacune del dato originale. Nessun fallback «mostra tutto» quando il cerchio è vuoto. «La zona non è ancora coperta» e «Nessun risultato nei dati disponibili» sono stati distinti.
- Collegare per ID nodo condiviso o connessione esplicitamente provata dalla fonte. Niente unione per solo incrocio visuale, codice CAI, quota o pochi metri. Cicli, bivi, ordine ambiguo, discontinuità, ponte/tunnel e direzione richiedono evidenza. Partenza documentata indipendente dal primo vertice; anche su un percorso continuo l'accesso può essere sconosciuto. Niente indicazioni di viaggio automatiche verso un estremo non verificato.
- Accettazione minima: cerchio su mobile e desktop con dimensione in pixel invariata e raggio in metri aggiornato a ogni zoom; percorso che attraversa il cerchio anche se non ha vertici interni e lo shard di origine è altrove; geometrie spezzate senza ponte inventato; cerchio in zona senza copertura; tratti in quota non promossi a partenze; separazione ruoli ferrata; nessun rilancio al semplice pan; ricalcolo nello stesso centro a fine zoom; nessuna regressione su link, renderer o rilascio Atlas già attivo.

## Titoli geografici per Atlante e tracce Community

[Wikiloc](https://help.wikiloc.com/article/880-how-does-wikiloc-suggest-the-trail-name-and-description) suggerisce il nome da inizio, fine e waypoint. Cima Becco usa lo stesso principio, ma distingue **estremi della registrazione**, **partenza/accesso documentato** e **destinazione**. Non ricava la partenza dal primo vertice importato o la meta dal punto più alto. Non usa un generatore libero: la risoluzione geografica documentata alimenta poche frasi in italiano, verificabili e riproducibili.

| Evidenza disponibile | Esempio di risultato illustrativo |
|---|---|
| Nome ufficiale utile o titolo scelto dall'utente | Si conserva. Aggiungere località o segnavia come sottotitolo, filtro o termine di ricerca se aiutano a distinguere. |
| Itinerario senza nome, accesso e meta distinti e confermati | «Da Passo Giau a Rifugio Averau». |
| Anello effettivo, partenza documentata, con meta intermedia significativa | «Anello da Passo Giau via Rifugio Averau». Se la difficoltà descritta dalla fonte è compatibile e non contraddetta: «Anello facile da Passo Giau via Rifugio Averau». Altrimenti niente «facile». |
| Andata e ritorno sovrapposti, non un anello | «Da … a …, andata e ritorno», solo con meta confermata; gli estremi uguali non bastano per dire «anello». |
| Estremi o direzione dubbia, oppure segmento in quota | «Sentiero 415 in Val …» o «Tratto di rete in Val …». Niente «da», indicazioni verso l'estremo o promozione a itinerario. Una ferrata mantiene nome/ruolo fonte; non chiamare il tratto attrezzato giro completo. |
| GPX utente senza nome utile | Suggerire dagli estremi **della geometria finale dopo il ritaglio** e dai waypoint scelti, con contesto geografico; rendere sempre modificabile e non sovrascrivere un titolo manuale. Un semplice salvataggio non diventa né uscita dichiarata né partenza ufficiale. |

**Come scegliere i toponimi.** Usare prima relazioni e punti ufficiali già riconciliati (accesso, rifugio, passo, località). Solo per una traccia con geometria compatibile si può proporre la località dell'estremo da un indice geografico condiviso. La vicinanza a un rifugio, senza evidenza di ruolo e senza coerenza col percorso, non autorizza «da/per il rifugio». Se due identificazioni sono in concorrenza, usare comune/valle e non scegliere a caso; se manca anche quello, mantenere il segnavia o una dicitura neutra. Separare nome ufficiale, titolo mostrato, fonte/ID toponimi, loro ruolo, confidenza e versione della regola.

**Loop e privacy testabili.** Rilevare anelli da una geometria continua che chiude su se stessa e non ripercorre prevalentemente la stessa linea al ritorno; un singolo estremo vicino, un'interruzione, una forma troppo breve per la precisione del GPS o un tracciato tronco non bastano. Verificare su tracce reali prima di fissare soglie. Per le tracce utente usare suggerimenti locali o sul nostro indice, niente coordinate private inviate a geocoder terzi. Il titolo pubblico suggerito usa solo toponimi generali o punti pubblici esplicitamente selezionati; niente indirizzi privati o coordinate. Calcolare il suggerimento condivisibile solo dalla porzione che può essere pubblicata; profilo pubblico non equivale a consenso alla condivisione.

**Ricerca e SEO, un titolo per scheda.** Il fallback di `src/lib/routeEditorial.ts` oggi usa segnavia e contesto; `scripts/build_seo.mjs` ha una funzione separata. Far convergere UI, ricerca e generazione SEO sulla stessa proiezione, senza rinominare slug o URL esistenti. Indicizzare nella ricerca titolo, nome precedente/ufficiale, segnavia, toponimi e alias di partenza/arrivo, accent insensitive, e territorio. Per gli omonimi aggiungere una sola disambiguazione reale (comune, valle o segnavia). Titolo/H1 descrittivi e coerenti, senza liste di keyword, come da [Google Search Central](https://developers.google.com/search/docs/appearance/title-link). Un buon titolo non supera il gate dati: segmenti G0, tracce private o non approvate non entrano in sitemap né negli indici pubblici. Una traccia Community idonea e pubblicata esplicitamente resta separata dall'Atlante ufficiale.

**Primo lotto di accettazione:** rivedere il risultato su itinerari lineari, anelli reali, A/R coincidenti, segmenti in quota, due toponimi omonimi, estremi presso abitazioni, alias con accenti, un nome ufficiale già buono e un titolo utente modificato. Misurare quanti titoli anonimi vengono migliorati, quanti restano generici per dati insufficienti, falsi accessi/anelli, collisioni e capacità di ritrovare una scheda con vecchio nome, segnavia e località. Non fare rinomina massiva prima di confrontare questi esiti.

## Impegno Cima Becco: tag nostro, spiegazione misurabile

Non confondere il **grado tecnico di fonte** (CAI, SAC o scala originale ferrata) con una **stima dello sforzo fisico**. Riutilizzare `routePhysicalEffort` in `src/lib/routeClassification.ts` per sentieri, ferrate e attività Community; non creare un secondo calcolo in SEO/filtri. In `routeEditorial.ts` separare la scelta del tag fisico dal ramo CAI e dall'interpretazione della scala ferrata. La difficoltà originale rimane con scala, attribuzione e data se disponibile; se manca, mostrare «Grado tecnico non verificato». Non convertire la distanza o il dislivello in E/EE/EEA/KS o in una dichiarazione di sicurezza.

**Base V1 da verificare su un campione reale:** riusare i livelli esistenti: contenuto sotto entrambe le soglie intermedie; intermedio da 7 km o +400 m; elevato da 12 km o +800 m, oppure 160 m D+/km su almeno 2 km. Vince il fattore più impegnativo; non sommare scale, non confondere D+/km con pendenza dei singoli passaggi. Arrotondare in presentazione, non nel calcolo. Esporre due dimensioni su lista, mappa e scheda: «Impegno Cima Becco · MERENDEROS» / «NON SPIANA» / «STRATTONA» come progressione editoriale da validare, con etichetta parlante «contenuto / intermedio / elevato» e motivazione sintetica. Esempio: «STRATTONA · impegno elevato: 9,2 km e +870 m; pesa soprattutto la salita.» Un sentiero CAI E e una ferrata senza grado, a parità di dati comparabili, ricevono lo stesso impegno fisico, non lo stesso grado tecnico.

**Controllo dei dati.** Lunghezza e D+ sempre della stessa geometria e dello stesso perimetro: giro completo, solo avvicinamento, solo tratto attrezzato o traccia parziale. Per ferrate/segmenti dichiarare il perimetro accanto alla stima; un tratto attrezzato corto non può ricevere un bollino rassicurante da estendere al giro e non entra nel filtro «impegno contenuto» dei giri completi. Calcolare sui segmenti reali senza attraversare buchi; trattare quota assente, degradata o falsamente zero come sconosciuta. Se manca un dato niente «contenuto» per difetto; un valore alto già documentato può dare solo «almeno elevato sui dati disponibili» per il perimetro noto. Gli itinerari tecnici brevi restano tecnici, inclusi quelli di ferrata con esposizione o scale ufficiali elevate; non dedurre questi elementi dalla geometria.

**Titoli, SEO e filtro.** Usare «anello breve» se è comprovata la distanza, oppure il tag nel riquadro di scheda o in una meta description coerente. Non usare «facile» nel titolo basandosi sul solo tag. Filtri di impegno fisico e difficoltà tecnica distinti; testo sintetico identico negli elementi che descrivono lo stesso perimetro. Raccogliere nei test: giro lungo quasi piatto, traccia corta con molta salita, ferrata corta ma tecnica, metriche parziali e quota sconosciuta, stesso GPX con CAI differente, tag stabile con diversa precisione di arrotondamento.

**Stato:** audit e primo nucleo geometrico su ramo isolato; non è ancora una schermata utilizzabile né copertura nazionale pubblicata.

## Misura del primo clic · 6 dicembre, candidato
Misura offline sull'archivio esatto di 41.460 record e sui 57 pacchetti, cerchio di raggio 5 km, primo clic e cache fredda. I candidati sono la preselezione delle celle nel rettangolo che contiene il cerchio, non i risultati esatti. Dimensioni gzip locali: non sono tempi di rete né l'intero costo di pagina.

| Centro | Pacchetti indice gzip | Shard legacy da leggere | Geometrie legacy gzip | Candidati preliminari |
| --- | ---: | ---: | ---: | ---: |
| Cortina (12.1357, 46.5405) | 7.975 B | 12 | 1.714.142 B | 178 |
| Courmayeur (6.969, 45.794) | 16.160 B | 12 | 1.405.999 B | 156 |
| Monte Grappa (11.8, 45.87) | 3.682 B | 5 | 605.452 B | 110 |
| Ascoli (13.577, 42.853) | 92 B | 0 | 0 B | 0 |
| Etna (15.005, 37.751) | 0 B | 0 | 0 B | 0 |

Il costo è nelle geometrie degli shard legacy, non nell'indice. Non collegare la schermata al caricamento passivo di tutti gli shard. Primo candidato: pacchetti geografici con geometria locale per la verifica del cerchio e metadati minimi, senza unire parti interrotte né semplificare in modo da alterare il filtro; traccia completa solo su apertura/anteprima. Misurare i tre casi densi prima di integrare e recuperare copertura distinta da «nessun risultato»: i due test meridionali senza record non certificano assenza di itinerari.

[Wikiloc](https://help.wikiloc.com/article/688-passing-area-web) separa partenza e passaggio e permette di mostrare le tracce su richiesta. [Komoot](https://support.komoot.com/hc/en-us/articles/10207999797530-Find-routes-and-inspiration-on-komoot) usa la mappa come accesso diretto alla scoperta. Adottiamo la distinzione di Wikiloc e l'accesso diretto dalla mappa di Komoot, ma non aggiungiamo aree multiple, suggerimenti al primo caricamento o ricerca automatica al pan. Il cerchio resta ancorato al punto manuale e mantiene la propria dimensione sullo schermo.

### Prova geometrie locali
Solo misurazione offline su archivio, nessuna nuova risorsa sul sito. `node scripts/measure_trail_area_local_geometry_v1.mjs public/data <indice-generato>` confronta il trasferimento di interi shard con la serializzazione minima delle sole celle consultate. I frammenti contengono coppie originali lon/lat e non raccordano segmenti; nessun arrotondamento o semplificazione aggiuntiva nella prova. Il formato non comprende il manifest, HTTP o la traccia completa, e non prova ancora la parità del filtro finale sul browser.

| Centro | Celle con dati | Candidati | Geometria legacy gzip | Geometria locale gzip |
| --- | ---: | ---: | ---: | ---: |
| Cortina | 4 | 178 | 1.714.142 B | 82.501 B |
| Monte Grappa | 4 | 110 | 605.452 B | 65.318 B |
| Courmayeur | 4 | 156 | 1.405.999 B | 68.600 B |
| Attraversamento tra due zone | 2 | 85 | 529.372 B | 25.412 B |

Si può proseguire con il caricamento per celle; next gate: limite effettivo di richieste e byte con manifest, equivalenza del filtro su geometrie intere/frammenti vicino al bordo, prove su punti/accessi distinti e stato copertura incompleta. Nessun risultato ad Ascoli/Etna nei campioni è una lacuna del dataset; non si tratta di assenza documentata di sentieri.

### Prima prova del pilota in browser · 6 dicembre, superata dalla correzione zoom sotto
La schermata riusa l'indice Sentieri, la mappa 2D esistente e la lista del tema. L'opzione locale apre una mappa senza tracce; clic o centro mappa da tastiera fissano un cerchio di diametro 10 km. Il clic carica manifest e celle locali, zoom e pan successivi non cambiano la selezione. Mostrare un tratto è esplicito, la traccia intera si apre da link, nessun accesso in quota dedotto. Il pilota mostra passaggi su geometrie d'archivio, non partenze verificate o copertura nazionale.

Preparazione locale, non aggiungere i JSON generati al commit:
1. `node scripts/stage_trail_search_index_v1.mjs public/data package-index`
2. `node scripts/stage_trail_search_pilot_v1.mjs public/data package-index package-pilot`
3. Solo su checkout di prova, copiare il contenuto in `public/data/trail-search-pilot-v1/`, avviare Vite con `VITE_TRAIL_AREA_PILOT=true`, e aprire `/?zona=1#routes`. Il pilota non si attiva nelle build di produzione.
4. `CB_TRAIL_PILOT_PROOF=true npx vitest run src/lib/trailSearchPilotProof.test.mjs`; browser su porta 5497: `CHROME=<browser locale> node tests/fixtures/trail-area-pilot-browser.mjs`.

Prova: 22 celle delimitate, 14 con geometria; due generazioni identiche, parità esatta dei risultati con le geometrie intere su sei centri. Chromium desktop ha verificato mappa iniziale senza tracce e senza fetch legacy, clic a Cortina con 39 passaggi (18 mostrati nella prima pagina) in 5 richieste, geometria del cerchio invariata a zoom +1 e diametro in pixel raddoppiato. MapLibre reale in browser con sfondo di test, non un test su iPhone o dati di basemap live. Mancano collaudo mobile/accessibilità, separazione UI delle partenze documentate e copertura affidabile nazionale prima del rilascio. Il censimento dei segmenti tecnici ferrate resta distinto.

### Correzione del comportamento zoom · 6 dicembre
La decisione attuale sostituisce il primo esperimento a diametro fisso in km. Il cerchio è una sovrapposizione di raggio 56 pixel CSS ancorata al punto scelto; il raggio a terra si ricava dalla scala della mappa proprio in quel punto. Lo zoom aggiorna celle e filtro una sola volta al termine, il pan da solo no. A zoom troppo distante il pilota invita ad avvicinarsi, senza scaricare celle di un'area troppo ampia. 5 km sono solo il limite massimo del campione, non il diametro o il raggio imposto a ogni ricerca. Nessun avvio automatico prima di scegliere un punto.
L'[aiuto Wikiloc web](https://help.wikiloc.com/article/688-passing-area-web) e [per app](https://help.wikiloc.com/article/685-passing-area-app) documenta lo zoom prima della selezione nelle zone troppo ampie, la scelta dell'area e la distinzione tra partenza e passaggio. La misura in pixel è la decisione di Cima Becco, non un valore attribuito a Wikiloc.

Verifica desktop Chromium a Cortina: raggio visivo 56 px a entrambi gli zoom; raggio al suolo 2.941 m → 1.470 m. Nessuna richiesta al solo pan o a zoom troppo ampio; confermati esclusione dei segmenti più distanti e 26 casi mirati verdi. Bozza, nessuna pubblicazione.

### Verifica mobile e primi candidati per «Partono qui»
Chromium touch a 390 px: tap sulla mappa, raggio visivo 56 px invariato, raggio in metri da 2.941 a 1.471 allo zoom successivo, aggiornamento della ricerca, selezione anche via pulsante e tastiera, nessun overflow orizzontale né richieste a shard legacy. Ricetta uguale al desktop con `CB_PILOT_MOBILE=true`. Emulazione, non prova su iPhone fisico.

Censimento mirato, senza integrazione in mappa: nel catalogo Trekking ci sono 980 record distinti per progetto+slug, 660 con nome di partenza, geometria e identità di tappa marcate come validate. Solo quattro di questi presentano anche luogo di partenza riconciliato all'Atlante nel ruolo esplicito `stage_start`. Per tutti e quattro il primo punto del tracciato risulta vicino al luogo dichiarato e l'ultimo è a chilometri di distanza:

| Tappa Sentiero Italia | Partenza citata dalla fonte | Distanza tra primo punto della traccia e rifugio |
| --- | --- | ---: |
| SI C18N | Rifugio Alpe di Tires | 30 m |
| SI C19N | Rifugio Sasso Piatto | 33 m |
| SI C21N | Rifugio Puez | 71 m |
| SI B04 | Rifugio Lagazuoi | 57 m |

Controllo su dati già adottati: `trekking-projects.json`, quattro file di tappa sotto `trekking-tracks/sentiero-italia` e punti dell'Atlante in `alpine-places.json`. Queste sono partenze **di tappa**, non accessi da valle, parcheggi, attacchi ferrata o garanzia di percorribilità. Non classificare le altre 656 per il solo primo vertice; non contare queste quattro come già ricercabili. Il prossimo adapter dovrà preservare il tipo tappa, la fonte e il permalink e tenerlo distinto dal semplice passaggio di una linea legacy.

### Pilota «Partono qui» · 6 dicembre
Il manifest opzionale del pilota include le quattro partenze di tappa già riconciliate. L'adapter legge i dati locali adottati: ruolo esplicito, nome del luogo, identità+fonte della tappa e permalink esistente. Usa il punto del rifugio nell'Atlante; la geometria verifica solo identità e direzione (primo vertice entro 100 m, ultimo fuori), non determina la partenza. Un dato incoerente ferma la generazione invece di essere trasformato in una partenza. Nessuna nuova copia di GPX, nessuna richiesta in più o modifica del dataset pubblico. I punti documentati sono indipendenti dalla copertura delle celle con geometrie legacy.

Nello stesso indice si sceglie «Passano qui» oppure «Partono qui»; una partenza è etichettata come tappa e apre la scheda Trekking, non una traccia legacy. Il filtro Ferrate non presenta le tappe escursionistiche. Lo zoom filtra col raggio a terra corrente; la scritta di zero partenze specifica che la copertura è incompleta. Il pilota non propone accessi da valle né certifica apertura o sicurezza. Campione di quattro, non censimento nazionale.

Verifica: TypeScript, unitari di selezione e tre casi con l'archivio effettivo (inclusi ruolo mancante e tracciato invertito). Chromium a 1440 px e in emulazione touch a 390 px: da un punto vicino a Lagazuoi la tappa è visibile a zoom 10, scompare al filtro Ferrate e dopo zoom 11, ritorna cercando sul punto documentato e il link apre la scheda corretta. Il diametro visivo resta uguale e nessuno shard legacy è richiesto. Tutti e quattro i permalink esistenti hanno restituito HTTP 200 con il titolo di tappa atteso. Solo la ricerca resta in bozza/anteprima locale.

### Pilota «Passano qui» e prova fuori dalle Alpi · 6 dicembre
Il pilota distingue tre ruoli: «Partono qui» per le quattro partenze di tappa documentate, «Passano qui» per l'allineamento cartografico verificato del Colodri, «Tratti di rete» per i risultati legacy senza dossier verificato. Il Colodri è riconciliato con ID Atlante `cb-ferrata-0014`, slug `colodri-colt`, codice PAT `O431B`, ruolo e licenza dal registro di pubblicazione già adottato. Il compilatore legge il GPX locale con digest verificato e lo indicizza per cella senza raccordare segmenti. Il dossier scarica il **file originale già pubblicato**, non un nuovo export: 207 punti, identità SHA-256 verificata. È una conversione di cartografia PAT, accuratezza dichiarata 50 m, non una registrazione GPS, un giro completo o un accesso verificato. Non cambia la qualità o lo stato di percorribilità della scheda.

Prova fuori dalle Alpi: nell'area marchigiana il Sentiero 114A (OSM 7427298) è restituito nella cella attraversata, nonostante l'archivio originale sia in una zona adiacente. Ad Ascoli il campione non restituisce tracce e dichiara che la copertura è incompleta. TypeScript, unitari e confronto con le geometrie intere su sei centri; verifica Chromium a 1440 px e in emulazione touch a 390 px con link al dossier Colodri e download effettivo con controllo digest. Il pilota resta locale e non certifica la copertura delle Marche o dell'Italia. Per estendere il dataset riusare i registri autorizzati e validare identità, ruolo e licenza di ciascun lotto.

## Candidato build, campione limitato

L'anteprima riusa l'indice Sentieri, la mappa topografica 2D e la UI comune. Il punto selezionato resta fisso; a ogni incremento dello zoom il cerchio resta largo 112 CSS px e la distanza sul terreno si dimezza circa. Il pulsante «Usa il centro della mappa» offre la stessa operazione da tastiera. Come nel [flusso Wikiloc](https://help.wikiloc.com/article/688-passing-area-web), «Partono qui» e «Passano qui» non sono intercambiabili, e visualizzare la traccia sulla mappa non equivale ad aprirne la scheda.

- **Partono qui:** partenze di tappa da fonte CAI, non accessi da valle; nessuna partenza viene dedotta dagli estremi di un segmento.
- **Passano qui:** il campione contiene l'allineamento cartografico provinciale della ferrata Colodri; non equivale a percorso completo con avvicinamento e rientro.
- **Tratti di rete:** attraversamenti della rete cartografica separati dagli itinerari. L'opzionale campione Abruzzo mantiene i confini incompleti e l'attribuzione ODbL.
- Zona non coperta, ricerca senza risultati, zoom non sufficiente e errore di rete sono stati distinti. Un errore permette un nuovo tentativo sul medesimo punto.

La funzione è disabilitata per impostazione predefinita. Nessun dato nazionale, permalink o sitemap viene modificato; il job Pages corrente non viene cambiato. Preparazione ripetibile del solo campione principale a partire dall'archivio già presente nel checkout:

```sh
staging=$(mktemp -d)
node scripts/stage_trail_search_index_v1.mjs public/data "$staging/index"
node scripts/stage_trail_search_pilot_v1.mjs public/data "$staging/index" "$staging/pilot"
VITE_TRAIL_AREA_PILOT=true CB_TRAIL_PILOT_PACK="$staging/pilot" npm run dev -- --port 5497 --no-open
# Aprire http://localhost:5497/?zona=1#routes ; per un build statico usare npm run build
# con le stesse due variabili.
```

Per l'opzionale regione, aggiungere `VITE_TRAIL_REGION_NETWORK_PILOT=true` e `CB_TRAIL_REGIONAL_PACK=/percorso/abr13` puntando al pacchetto regionale originale di [#378](https://github.com/MatteoCurro/cima-becco/pull/378). Il build con funzione attiva si ferma se manca un pacchetto configurato o se le celle non corrispondono al manifest; il build normale non include i pacchetti. Prima di un'eventuale attivazione regionale rivedere la licenza e mantenere il credito all'origine del dato, come da Bibbia.

### Attivazione Pages (solo campione principale)

`config/trail-area-pilot.json` è il solo interruttore di Pages. Con `enabled: true`, la build rigenera il campione dai dati già versionati nel checkout, senza scaricare dati: stage in una directory temporanea, poi Vite controlla digest e presenza degli asset. Con `enabled: false`, non genera né copia il pacchetto e scompare il comando nell'indice. Nessun aggiornamento alle sitemap e nessuna attivazione del pacchetto Abruzzo.

Entrata unica da **Sentieri → Cerca in una zona**. Link diretto sul dominio: `/?zona=1#routes`. Il percorso diretto rispetta lo stesso interruttore e la stessa indicazione «Ricerca sperimentale: copre solo zone campione, non tutta Italia.»
