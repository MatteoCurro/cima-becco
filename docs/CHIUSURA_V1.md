# Cima Becco: chiusura e verifica della V1

## Risultato da ottenere

L’atlante deve aiutare chi va in montagna a partire da un luogo, trovare itinerari e punti d’appoggio pertinenti, e valutarli con dati leggibili e fonti verificabili. Niente nuova categoria se non migliora questa esperienza. Un catalogo più ampio ma incerto non è un rilascio migliore. La V1 chiude il nucleo pubblico; la community evolve senza rallentarlo o alterarne automaticamente i fatti.

Le regole di modello e qualità restano nella [Bibbia](MODELLO_METADATI_E_LAYOUT.md); le decisioni visive nella [specifica V1](design/cimabecco-v1/SPECIFICA_UI.md). Questo documento non cambia le due fonti: stabilisce come dimostrare che il prodotto è pronto.

## 1. Un sito coerente

- Usare la [PR Sass #262](https://github.com/MatteoCurro/cima-becco/pull/262) come punto di ripartenza. Aggiornarla a main senza perdere i cataloghi pubblicati; non riaprire un’implementazione parallela. I controlli verdi di un commit precedente non certificano la combinazione con main corrente.
- Confrontare [#257](https://github.com/MatteoCurro/cima-becco/pull/257) con il codice e con i permalink live; recuperare solo fix e test ancora necessari. Non ripescare in blocco i vecchi rami del tema. Una V1, niente tema portato da parametri di navigazione.
- Smoke dopo deploy, su mobile e desktop: home, ricerca → indice → scheda → entità correlata, due permalink municipali (Montorso Vicentino e Cassago Brianza), una falesia con topo, una ferrata, un dossier CAI. Controllare che menu e filtri non coprano mappa e contenuti, che i controlli restino accessibili e che non spariscano attribuzioni necessarie. Confrontare con le demo approvate, non con una pagina presa a caso.
- Pubblicazione attestata da run Pages e prova sulle URL esatte, con commit. WebKit automatizzato e iPhone fisico sono prove distinte.

## 2. Un catalogo affidabile

- Campionare sentieri e tappe, cime, paesi, rifugi, bivacchi, ferrate, falesie e CAI. Riportare per categoria: schede pubbliche, schede indicizzabili, coordinate o tracce mancanti, relazioni non verificate e primo errore che rende una scheda inutile. Usare dati verificati, conservare gli incerti fuori dall’indice e non inventare collegamenti.
- CAI: il censimento di 533 sezioni e la verifica delle sottosezioni sono traguardi distinti. Confermare le route pubbliche, i dati effettivi nei dossier e il rapporto con i rifugi; non riaccendere il monitor periodico di avanzamento. Falesie: niente nuovo import nazionale per alzare i conteggi, prima deduplica e qualità delle schede esistenti. Ferrate: non sostituire una traccia con una linea supposta.
- La V1 non richiede una foto o una traccia per tutti. Richiede che una mancanza sia espressa onestamente e che il percorso principale della scheda funzioni.

## 3. Scoperta e risultato reale

- Prima: controllare URL pubbliche, status, canonical, noindex coerente, sitemap, linked data e pagine isolate. Non usare il numero di URL generate come metrica di successo.
- Poi: baseline di 28 giorni in Search Console, se disponibile, con proprietà e finestra esplicite: pagine indicizzate tra quelle desiderate, impression, click non di marca e CTR per gruppo di pagine. Se l’analitica già autorizzata lo consente, misurare anche passaggi da una scheda a una correlata e interazioni utili (apertura percorso o accesso). Non attivare nuovi servizi a pagamento per ottenere la baseline.
- Ordinare le prossime modifiche per problema osservato: query senza una pagina adeguata, landing con impression ma pochi click, percorso da ricerca a scheda che si interrompe. Misurare il cambiamento nella finestra seguente prima di moltiplicare landing o categorie.
- Il successo non è garantito da un deploy. È vedere più persone trovare pagine utili e riuscire a passare da un luogo alla prossima azione, senza aumentare contenuti fragili.

## Protocollo di consegna

Riunire lavoro, controlli e pubblicazione in blocchi completi. Ogni blocco chiude con PR, commit, esiti, URL provate ed eventuale prossimo passo. Se serve un test sul telefono, inviare un solo collaudo con link e casi precisi. Se il problema è un check tecnico, identificarlo e correggerlo senza passaggi di routine a Matteo. Niente nuove spese, variazioni del perimetro o esposizione di dati non verificati a nome della V1.

## Controllo trasversale delle icone

I simboli grafici dell’interfaccia sono SVG del set condiviso, non emoji o frecce ottenute da caratteri del font. Vale per menu, overlay mappa, filtri, indici, schede, metadati e azioni. Parole, unità, simboli tecnici come ° e punteggiatura non sono icone e non si rimuovono. Non riscrivere i contenuti editoriali o le etichette delle fonti per far passare l’audit.

Usare lo stesso significato ovunque: freccia obliqua per apertura esterna, chevron per espansione, icone di categoria distinte per rifugio, bivacco, sentiero e palestra. Per i metadati dell’arrampicata, lunghezza con una misura lineare e rinvii con un rinvio riconoscibile; non confondere rinvii consigliati e numero di spit. Se manca un’icona convincente, privilegiare un’etichetta leggibile rispetto a un disegno ambiguo. Nuovi SVG: stesso viewBox e spessore del set attivo, colore ereditato, nessun bordo tagliato a dimensioni reali, leggibili anche non colorati. Le icone con un testo accanto non devono duplicarne il nome accessibile; sui soli pulsanti a icona tenere un nome accessibile esplicito.

Verifica per superficie: desktop e mobile, elenco e permalink diretto, titoli lunghi, righe con dati mancanti, frecce senza sovrapposizioni e controlli distinguibili da tastiera. Mantenere attribuzioni cartografiche. Una scansione del markup è un aiuto, non sostituisce il controllo visuale.
