# Focus 2.0: inquadratura geografica senza tracciati parziali

Bozza isolata, non montata nella home. L'adattatore del renderer condiviso accetta un profilo Focus esplicito, non impostato da Home V1, e lascia invariati i comportamenti di selezione e filtro dell'Atlante.

- Il profilo dichiara gli ID dei tracciati previsti. Un ID duplicato/non previsto, una geometria non valida o un set incompleto non attiva la nuova inquadratura; l'app può continuare a mostrare V1.
- Quando anche l'ultima traccia è disponibile, l'inquadratura include tutti i vertici e i POI originali, senza tagliare GPX o aggiungere pin. Una scena soltanto a punti non aggiunge una traccia.
- La chiave geografica è stabile per uno stesso riquadro nella stessa scena, anche con oggetti nuovi. Una scena differente produce una nuova chiave. Il successivo controllo di sicurezza visiva dovrà invece invalidare le proprie misure quando cambiano geometria, viewport, ingombri o terreno, non soltanto il riquadro.
- Il risultato è un'intenzione geografica, non una garanzia sull'area visiva a inclinazione elevata. Il passo successivo è collegare l'adattatore al renderer e verificare margini in pixel e interruzione, con il riferimento reale dell'anteprima e terreno; nessuna attivazione, pubblicazione o variazione meteo in questa bozza.

## Prova del 5 dicembre ore 12:51

14 controlli verdi: gli 11 controlli del ramo sul renderer con Focus attivo e inattivo, più tre letture dal checkout esatto della prova pubblicata. Puez e San Nicola non hanno tracciati; Siusi mantiene entrambe le tracce (74 vertici); con una sola si attende senza accorciare l'inquadratura. Bounds di Siusi: [11.552004,46.5356]–[11.635903,46.57144]. Le scene private non sono state copiate nel repository. La prova non misura il 3D.

## Baseline della camera dell'anteprima

Collaudato in Chromium 158 il bundle esatto dell'anteprima con dati Siusi e immagini di elevazione Terrarium effettive del fornitore (fondo cartografico neutro nel test, niente meteo). A 390 px con movimento ridotto seleziona la posa statica (`reduced`); a 390 px un click durante il movimento lo interrompe (`cancelled`); a 1440 px completa (`done`). Il terreno era attivo. Questo misura il riferimento da riprodurre, non dimostra l'integrazione di questo ramo o la resa delle tile satellitari.


## Prima prova sul renderer integrato

Collaudo locale di sola osservazione, non attivo nella home pubblica. Il fixture della home riusa il primo territorio del feed V1 («Intorno a Sesto») e carica il suo tracciato dal catalogo, senza duplicare il renderer. Chromium con movimento ridotto, stile base neutro e tile di elevazione Terrarium effettive: a 390 px (mappa 390 × 558) e 1440 px (mappa 878 × 900), la camera a 60° ha misurato `fit` con 16 px di margine dai bordi e 8 px in più per il simbolo dei punti. Quota del centro misurata dal renderer: circa 2902 m; zoom circa 11,20 e 11,99. La sonda chiama l'API di proiezione del renderer con il terreno attivo, soltanto dopo l'arresto della camera.

Questo verifica il perimetro di una posa statica, non ancora gli ingombri delle schede sovrapposte, l'occlusione del terreno o tutta la rotazione. Con movimento normale, la rotazione esistente si è fermata a 16° e ha misurato ancora `fit` per entrambe le larghezze; il layer del percorso conteneva tutti i 207 vertici in entrambi i casi. Prima di attivare Focus 2.0 misurare gli ingombri reali della UI e ripetere su una seconda scena, senza dare per scontati i fotogrammi intermedi. Nessun cambio al meteo, alle opzioni cartografiche, alla home pubblica o ai dati dell'Atlante.


## Sovrapposizioni della home, 5 dicembre ore 22:50

Sulla stessa scena, con terreno effettivo e rotazione arrivata a 16°, ho confrontato i rettangoli DOM reali di foto e meteo con la proiezione dei quattro punti e dei 206 segmenti del tracciato, usando margini di 8 px per i simboli e 3 px per la linea. A 1440 px nessuna sovrapposizione rilevata. A 390 px il meteo copre il punto del bivacco (`cai-922000802`); la foto non copre punti e nessun tratto interseca foto o meteo in questa posa. Il precedente `fit` misurava soltanto i bordi della mappa.

Spostare solo il meteo in una riga sotto la mappa non basta: nella prova esplorativa, con canvas ridotto, la card fotografica può coprire lo stesso punto. Il candidato da verificare separa entrambi i riquadri dalla mappa a larghezza mobile, conserva le informazioni e non cambia la disposizione desktop. Nessun aggiornamento in produzione.


La variante con foto e meteo affiancati fuori dal canvas, a 390 px, non copre nessuno dei quattro punti o dei 206 segmenti a fine rotazione (16°, terreno attivo). I 207 vertici sono invariati. In compenso la mappa utile è scesa da 558 a 443 px e lo zoom da 11,20 a 10,88: questa è una base reversibile, **non** una proposta pronta da attivare. La classe è inattiva fuori dal fixture. Prima di attivarla, contenere la perdita di dimensione/zoom e ricontrollare almeno una seconda scena e la rotazione. Il fixture non usa una risposta meteo reale: non dimostra l'equilibrio delle righe con ogni condizione o il comportamento delle transizioni.


## Altezza originale recuperata, variante mobile

La fascia di foto e meteo resta in coda alla mappa, nello scorrimento normale. L'altezza viene dalla stessa variabile della shell, non da una seconda misura della home. Le regole si attivano solo sul candidato; la home di produzione e le condizioni del meteo non cambiano.

In Chromium, 390 × 900, con DEM Terrarium reale e sfondo neutro: Sesto torna a 558 px di canvas e zoom 11,20, con quattro punti e 207 vertici in quadro a fine rotazione (16°); Moena a movimento ridotto ha 558 px, zoom 11,14, quattro punti e 158 vertici in quadro. In entrambe le scene nessun punto o segmento è coperto; i riquadri iniziano 4 px sotto la mappa. «Espandi vista» porta il canvas a 842 px conservando i riquadri sotto. Resta da agganciare questa composizione al candidato completo del calendario e verificare il flusso reale in SAT, senza stili e dati meteo simulati. La verifica di bordi e riquadri non certifica l'occlusione del terreno o tutti i fotogrammi intermedi.


## Scene del calendario pronte per l'Atlante condiviso

La funzione `resolveFocusPilotAtlasScene` riceve una singola scena già scelta: produce punti, tracce, permalink canonici e la richiesta d'inquadratura per il renderer esistente. Rifiuta invece geometrie non supportate, URL fuori categoria, duplicati e caricamenti incompleti. Il calendario e le date non sono attivi sulla home.

La prova con i file effettivi del loader dei sentieri ha rilevato che i due sentieri di Siusi hanno le stesse coordinate orizzontali della revisione ma quote aggiornate nei tasselli. Il comando offline `node scripts/prepare_focus_map_rehearsal.mjs <calendario> <routes.json>` confronta l'impronta integrale approvata con l'archivio e solo allora aggiunge l'impronta delle coordinate orizzontali, quelle usate dalla visualizzazione aderente al terreno. L'originale non cambia; una posizione o un ordine cambiati restano rifiutati. La verifica del loader ha risolto 9 scene su 9, incluse due tracce su Siusi (14 e 60 vertici) e due su Familienrundweg (40 e 51). I quattro tracciati coincidenti sono stati ricontrollati anche sui tasselli della main dopo l'import del 5 dicembre. TypeScript e 5 test mirati verdi. Resta montare il risultato nella home di prova e controllare satellite/meteo reali, senza rilasciare il calendario.


## Siusi dal calendario nella home, SAT e meteo reali

Una scena già validata ora può essere passata esplicitamente a HomeV1: titolo, lista, mappa e link si riferiscono alla stessa selezione. Il percorso normale non passa questa opzione e conserva il feed V1, senza flag pubblico o data di avvio. Il fixture locale ha risolto Siusi con il caricatore normale, selezionato SAT dal menu e usato le risposte vere di Esri, Terrarium e Open-Meteo (sfondo neutro solo per lo stile iniziale non satellitare).

A 390 px, con movimento ridotto: 5 pin, i due sentieri di 14 e 60 vertici, pitch 60°, zoom 11,30, toponimi SAT nascosti. Ricevuti 8 tasselli satellitari e 5 DEM; meteo mostrato −4 °C, Sereno, 00:15 locale. La prima verifica partiva prima dell'assestamento DEM e conservava `clipped` mentre la proiezione finale non tagliava nulla. Il controllo in bozza attende ora 180 ms dall'ultimo assestamento e ricalcola dopo `moveend`, senza muovere la camera. Sul rerun nessun punto o vertice ai margini e stato `fit`, senza cambiare lo zoom. La prova non copre ancora tutte le scene o il passaggio fra due condizioni meteo. Nessuna pubblicazione.


## Passaggio di territorio e di condizioni, prova controllata

Nel fixture Chromium a 390 px ho mantenuto la stessa istanza della mappa passando da Siusi (due tracciati) a Puez (sei punti, nessun tracciato). La mappa ha mostrato i sei punti nuovi senza trattenere i sentieri della scena precedente. Fondi satellitari e rilievi effettivi; condizioni di prova riproducibili: pioggia seguita da neve, trattenendo la seconda risposta. Durante l'attesa il motore è rimasto su pioggia. Dopo la risposta ho registrato dieci fotogrammi intermedi con entrambe le intensità positive, quindi neve 1 e pioggia 0. Il passaggio a Topo ha disattivato l'atmosfera. Questa prova misura la continuità del renderer in una transizione, non la resa estetica su ogni dispositivo, né attiva il calendario. L'osservazione reale precedente rimane una verifica separata del fornitore.

Il prossimo candidato deve collegare in un unico passaggio il calendario offline e l'ingresso esplicito nella home, proteggere il fallback V1 prima/dopo le date, e documentare il modo di disattivarlo. Evitare nuovi ambienti e non confondere il ramo con un rilascio.


## Candidato a finestra esplicita, sospeso per impostazione iniziale

Il punto di accesso comune non richiede alcun calendario senza una data civile valida in `VITE_CIMABECCO_FOCUS_PILOT_START`. Nella finestra dei nove giorni a Roma può leggere lo stesso file statico `/data/home-focus-pilot-v2.json`; fuori finestra non lo richiede. Dati assenti, non validi, incompleti o lenti mantengono V1. La pagina aperta ricalcola il giorno a Roma al minuto e al cambio di visibilità, soltanto con configurazione valida. Non ricicla il calendario. Disattivazione: build senza la data e senza l'asset. Non ci sono variabili salvate, cron, nuovi endpoint o asset pubblicati da questa prova.

Il comando di preparazione, esclusivamente offline, resta `node scripts/prepare_focus_map_rehearsal.mjs <calendario revisionato da #348> public/data/routes.json --browser`. Produce su stdout una proiezione delle nove scene, senza audit e hold; deve essere inclusa nell'artefatto solo per l'eventuale rilascio pilota autorizzato. Il calendario non è in `public` su questo ramo. Qualunque rilascio deve prima usare la main corrente, verificare canonical e geometrie rispetto al build effettivo e ispezionare la stessa home candidata. Nessuna data di uso reale è stata impostata.

TypeScript e 9 test mirati verdi. Chromium a 390 px con l'ingresso reale della home: prima dell'avvio e dopo il nono giorno V1 e zero richieste calendario; durante la finestra Siusi; con asset 404 dentro la finestra V1. I giorni del test sono simulati. La doppia richiesta durante lo sviluppo è il rimontaggio StrictMode (la prima viene annullata), non una seconda richiesta periodica. Non è stato eseguito un deploy o cambiato il workflow di produzione.

## Gate nel workflow Pages esistente

I deploy automatici dell'Atlante possono sovrascrivere l'artefatto durante la finestra: per questo lo stesso workflow prepara l'asset a ogni build, senza creare un altro flusso di pubblicazione. Il pilota resta spento senza entrambi gli ingressi deliberati: la data civile nella repository variable `CIMABECCO_FOCUS_PILOT_START` e la copia del calendario revisionato nel percorso versionato non pubblico `docs/data/home-focus-pilot-approved.json`. Né data né calendario sono impostati da questa bozza.

Prima di Vite lo script controlla data, nove scene e impronte delle tracce. Dopo la build pubblica solo la proiezione ripulita e solo se tutti i permalink hanno la scheda nell'artefatto. Un controllo non superato lascia l'asset assente, mantiene la home V1 e non blocca un aggiornamento dell'Atlante. Il controllo del peso di Pages continua dopo l'eventuale aggiunta. Per disattivare anticipatamente, svuotare la variabile e usare il deploy ordinario; dopo il nono giorno la home smette comunque di richiedere l'asset, che le build successive non includono. Non impostare la variabile per ottenere una semplice anteprima.

## Verifica visuale su main `800157b76`, prima di ogni attivazione

Ripresa la bozza #368 esatta (`d3c3665d51`) sulla main corrente. Il layout mobile è rimasto invariato: nella scena revisionata di Siusi (390 px) la mappa è ancora alta 558 px e il riquadro meteo comincia 4 px sotto il canvas. Nessun punto del catalogo risulta coperto; i due tracciati conservano 14 e 60 vertici. Nella stessa mappa i layer geometria e punti sono sopra il layer atmosferico; Topo passa ad atmosfera disattivata. Il pilota usa le scene revisionate, non una carta o tracce inventate.

La prova desktop di Puez, a tasselli assestati, ha trovato un punto sotto la scheda meteo. Il candidato usa la stessa fascia esterna al canvas già adottata su mobile, senza spostare i pin, introdurre nuovi layer o cambiare il meteo. Su desktop la fascia occupa solo la propria altezza e la mappa prende lo spazio restante; mobile mantiene il canvas originale. La verifica Chromium a 1440 × 900 misura 821 px di canvas, 4 px fra canvas e scheda meteo, 0 punti coperti dal riquadro e atmosfera disabilitata tornando a Topo. Il controllo di sicurezza della camera segnala però ancora margine insufficiente su Puez (gruppo Corvara vicino a bordo/comandi) e il fornitore ha restituito alcuni tasselli in ritardo: non è un via libera per attivare tutte le scene.

La prova si ripete con `tests/fixtures/focus-calendar-visual-check.mjs`: avviare Vite in locale su porta 5488 con `VITE_CIMABECCO_FOCUS_PILOT_START=2026-12-01`, preparare il calendario revisionato con `scripts/prepare_focus_map_rehearsal.mjs … --browser`, passare il percorso in `FOCUS_REHEARSAL_PAYLOAD` e l'eseguibile Chromium in `CHROME`. Le date e la pioggia sono controllate in prova; DEM e tessere satellitari sono quelli effettivi. Gli screenshot restano fuori dal repository. La prova non cambia flag o asset pubblici.

La build completa ha generato le pagine di tutte le 48 voci linkate dalle nove scene e il gate ha accettato il pacchetto in prova. Nessuna scena o fotografia di terzi è inclusa in questa revisione.

Rollback invariato: svuotare la data opzionale prima del deploy ordinario elimina il calendario dall'artefatto e ripristina V1; anche un calendario mancante o fuori finestra mantiene V1. La data test non va impostata su Pages.
