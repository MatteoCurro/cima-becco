# Esplorazione Sentieri: zona esplicita, schede di indice condivise

## Riscontro
Lo screenshot iPhone tra Lombardia e Svizzera alterna un livello vuoto a pillole di centinaia di “routes”; la vista nazionale mostra “2087 routes”, distinto dal totale vero dell’Atlante. Il vecchio controller passava allo stesso GeoJSON fino a 6.000 tracce accumulate da zone visitate. L’elenco, a zero corrispondenze locali, tornava silenziosamente ai dati caricati altrove. Il selettore delle celle prendeva le prime nove senza dire che il risultato era incompleto, e un click sul gruppo poteva leggere il centro memorizzato al momento della creazione. Le geometrie fuori campo sono adesso escluse anche quando il loro solo rettangolo tocca la vista.

## Riferimenti e scelte
- [Wikiloc: esplora la mappa](https://help.wikiloc.com/article/479-search-trails-routes-world-map): sposta senza rifare ogni ricerca, azione esplicita nella zona e anteprima prima del dettaglio.
- [Wikiloc: area di passaggio](https://help.wikiloc.com/article/688-passing-area-web): zoom richiesto a scala troppo ampia; partenza e passaggio sono due ricerche diverse. Manteniamo il cerchio fisso già implementato e non deduciamo partenze dalla sola prima coordinata.
- [AllTrails: ricerca dalla mappa](https://support.alltrails.com/hc/en-gb/articles/360034969432-How-to-use-map-view-to-search-for-trails): mappa ed elenco come viste della stessa ricerca, dettagli su richiesta.
- Non importiamo icone, stili, ranking proprietari o dati. Titolo e fatti (km, D+, tempo indicativo e grado originale quando disponibile) precedono la foto o la mini-mappa, nel solo componente condiviso di riga dell’Atlante.

## Contratto dalla prima anteprima
1. Prima ricerca automatica soltanto con un’inquadratura idonea; dopo uno spostamento significativo compare «Ripeti la ricerca qui». Una richiesta obsoleta non ripopola l’inquadratura nuova.
2. Una sola area interrogata, fino a nove celle, quattro shard simultanei al massimo per batch. Se la vista è troppo ampia o il disegno eccede 140 tracce / 90.000 vertici, chiediamo di ingrandire; non presentiamo una selezione troncata come il totale. I numeri sono un budget conservativo iniziale, non un benchmark del dispositivo. L’elenco e la scheda selezionata restano utilizzabili.
3. Totale nazionale indipendente dalla mappa. Stato caricamento, assenza/limite di copertura, risposta parziale e risultato vuoto non si confondono. La ricerca geografica non prova apertura o accessibilità.
4. Questa modifica non importa nuove geometrie né ricostruisce un indice nazionale delle intersezioni fra celle; una traccia proveniente da una cella non interrogata può rimanere assente. Per la copertura nazionale completa serve l’indice spaziale per estensione della geometria già previsto, non una libreria di mappe nuova.
5. Verifica: test di intersezione reale, cap densità, nessun download di shard oltre la soglia e test browser mobile della riga condivisa. Prova di accettazione: panoramica, zoom, doppio spostamento su mobile, nuova ricerca, zero risultati, dettaglio GPX invariato. Controllare anche almeno due indici non Sentieri prima del rilascio.
