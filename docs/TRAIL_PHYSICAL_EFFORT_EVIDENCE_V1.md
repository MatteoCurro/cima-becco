# Impegno fisico Cima Becco · contratto V1 in prova

Un solo calcolo delle soglie, riutilizzato da `routePhysicalEffort`. La funzione legacy non cambia i risultati. Il nuovo contratto `scopedRoutePhysicalEffort` è collegato a due sole schede nella modalità di sviluppo. Non modifica filtri pubblici, titoli o sitemap.

- Le misure hanno un identificativo di base comune: la stessa geometria o lo stesso dato ufficiale per lo stesso perimetro. Prove incompatibili, valori invalidi e assenti non diventano zero. Lo zero esplicito è lecito solo con evidenza a monte, per esempio come ascesa effettivamente misurata.
- Perimetri: giro completo, tappa completa, solo avvicinamento, solo tratto attrezzato, traccia parziale. Solo giro o tappa completi con entrambe le misure entrano nei filtri di impegno complessivo. I tratti tecnici non ricevono un tag contenuto da proiettare sul giro.
- Soglie invariate: intermedio da 7 km o +400 m; elevato da 12 km o +800 m o +160 m/km su almeno 2 km. Su dati parziali solo un valore alto già documentato può dare «almeno elevato», non in base al rapporto della salita media.
- MERENDEROS, NON SPIANA, STRATTONA sono nomi del solo impegno fisico. La motivazione riporta la misura influente; non comunica grado CAI, esposizione, stato degli ancoraggi, accesso o percorribilità. Non usare «facile» nei titoli in base a questi tag.

[Wikiloc](https://help.wikiloc.com/article/476-search-trails-app) e [AllTrails](https://support.alltrails.com/hc/en-gb/articles/37227964040852-How-to-use-filters-to-find-trails) tengono separati i filtri di lunghezza, dislivello e difficoltà. Adottiamo la distinzione, non le loro scale complessive: il [CAI](https://organizzazione.cai.it/commissione-centrale-escursionismo-cicloescursionismo/documenti-cce/difficolta-escursionsistiche/) resta riferimento quando è attestato il grado tecnico. Test con [P10](https://sentieroitalia.cai.it/track/si-p10/) e [P11](https://sentieroitalia.cai.it/track/si-p11/): lo stesso tag fisico può risultare da fattori diversi; per P11 pesa soprattutto lo sviluppo. Non vengono importate tracce o replicati testi.

Prossimo gate: classificare in scheda un sentiero e un caso ferrata su dati documentati di ambito coerente, senza toccare la visualizzazione del grado tecnico già presente. Non classificare in blocco l'archivio G0.

## Prova verticale nelle schede

Solo Vite DEV con `?impegno=1`; nessuna impostazione o pubblicazione live. Il blocco riusa il testo e le metriche del dossier, senza CSS, chiamate o raccolte dati aggiuntive.

- [SI P11 CAI](https://sentieroitalia.cai.it/track/si-p11/): usa esclusivamente 13 km e +183 m dichiarati per la stessa tappa, non il D+ di un segmento GPX diverso. «STRATTONA · tappa completa», con la distanza come fattore.
- [Colodri · Garda Trentino](https://www.gardatrentino.it/it/activity/via-ferrata-colodri-colt_8275): 4 km e +280 m del giro completo, già adottati dal dossier. «MERENDEROS» riguarda soltanto l'impegno fisico del giro; il grado tecnico originale A/B resta nelle metriche e nei fatti. Non usa il GPX provinciale del tratto attrezzato come sorgente del giro.

Chromium su tappa a 390 px con touch emulato e ferrata a 1440 px, parametri ON e OFF. Verificati ambito, motivazione, metriche, grado originale invariato (ferrata) e nessuna eccedenza orizzontale. TypeScript OK. Vite porta 5498 e `CHROME=<eseguibile locale> node tests/fixtures/route-effort-dossier-browser.mjs`. Non è un rilascio o una verifica sul campo.
