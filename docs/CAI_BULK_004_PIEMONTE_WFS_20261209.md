# Lotto CAI 004 · controllo RPE Piemonte e geometrie correnti Liguria

Solo controllo fonti, **0 nuovi ammessi; 354/400 netti** già provati nella build precedente. Nessuna modifica al manifest, alla riserva o al sito. Le geometrie regionali servono per confronto e non vengono copiate.

## Piemonte

- [Registro ufficiale RPE, percorsi](https://www.geoportale.piemonte.it/geonetwork/serv/api/records/r_piemon:77e9d108-c291-4fcf-ba5b-12c1b3251558), dati CC BY 4.0. Il WFS regionale risponde in GML 3.2.1, datatype `ms:Percorsi`, `cod_percorso` con [identificativo regionale a otto caratteri](https://www.regione.piemonte.it/web/temi/ambiente-territorio/montagna/patrimonio-outdoor/codice-percorso). EPSG:4326 GML ordinato latitudine-longitudine, convertito prima della comparazione. Il record non dichiara apertura attuale e il servizio di scrittura regionale non è stato usato.
- 497 relazioni OSM con topologia preliminare SDA3/4 non presenti nel manifest o nel lotto; 475 codici REI completi selezionati e richiesti mediante filtro pubblico di uguaglianza, gruppi fino a 12. Il servizio ha restituito 225 codici unici. I 250 codici non restituiti non sono dichiarati inesistenti.
- 223 non superano il chilometro in una o entrambe le rappresentazioni: 217 sono sotto soglia in entrambe, sei solo nel tracciato OSM2CAI. La soglia del lotto non elimina i raccordi dalla fonte.
- **R30 Cannero–Intra** (7895474, v59, EVBAR300): [identità e perimetro CAI](https://www.estmonterosa.it/catasto-percorsi-vco-alto-verbano-settore-r.html) confermati, itinerario anche sul [portale di Verbania](https://viviverbania.it/percorsi-e-itinerari/r30-delle-genti-tratto-cannero-oggebbio-sacro-monte-sstrinita-di-ghiffa). Tuttavia la way 197854522, Strada Vecchia Comunale, è indicata come accesso privato senza autorizzazione pedonale esplicita. Il cancello distinto ha `foot=yes`, non trasferibile alla way. Non rimuovere, cambiare o ignorare questa evidenza, e non dichiarare l'intero percorso chiuso.
- **306A Montelupo Albese** (12822601, v5, ECNC306A): la linea regionale e il vecchio tracciato CAI sono vicini, ma nella relazione corrente manca una porzione che diverge fino a **331,54 m** dal riferimento OSM2CAI. Non aggiungere un raccordo fittizio né concludere da questa prova che la chiusura comunale sia ancora in vigore.

## Liguria

Ripresi i sei codici REL rimasti sospesi, richiedendo a OSM2CAI e OSM i record correnti, non riusando la fotografia storica. Tutti e sei sono topologicamente continui, ma nessuno ha archi identici fra i due record; massimi campionati fra circa 2 e 15 m, non fratture dichiarate sul terreno. Rimangono candidati da riconciliare senza ridurre il gate tecnico. Il prossimo tentativo deve partire dagli archivi con percorsi completi che espongono un perimetro e accessi verificabili, anziché spendere altro tempo sulle varianti brevi.
