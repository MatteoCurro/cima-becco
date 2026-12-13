# Rio Secco E490 e SOSAT O305B · anteprima GPX e dossier

Sostituisce per il collaudo la bozza solo dossier #422. Include due sole tracce CC0 del lotto tecnico #421; gli altri nove allineamenti non sono copiati nella distribuzione. Le sette tracce già presenti rimangono inalterate. I nomi e gli estremi sono confermati dalle schede SAT e dal registro PAT. Nulla è stato pubblicato.

- `/ferrate/via-ferrata-rio-secco-cadino/`: 92 punti, solo allineamento PAT E490, distinto dal ritorno attrezzato E489.
- `/ferrate/via-ferrata-sosat-dolomiti-brenta/`: 339 punti, solo allineamento PAT O305B, distinti gli accessi/rientri via rifugi.
- Stato **non confermato** per entrambi: le schede SAT non danno una conferma datata valida oggi; il feed CAI risponde «sconosciuto». Non si inferisce l’apertura dal feed geometrico; lo stesso feed include Benini, che ha una chiusura confermata, né dal raster statico servito con ultima modifica 2022. Nessuna via dichiarata sicura o percorribile; Benini resta esclusa.
- Fonte accesso: schede SAT [E490](https://sentieri.sat.tn.it/webapps/schede-sentieri?numero=E490), [O305B](https://sentieri.sat.tn.it/webapps/schede-sentieri?numero=O305B), [avvisi di chiusura](https://www.sat.tn.it/sentieri/sentieri-chiusi/); feed CAI [Rio Secco](https://osm2cai.cai.it/api/v2/hiking-route-osm/7069739) e [SOSAT](https://osm2cai.cai.it/api/v2/hiking-route-osm/1646522). Fonti territoriali nel dossier.

## Prova mirata
Componente reale ReviewedFerrataDetail, useFerrataMappedGpx e FerrataGpxAction (React/jsdom), con GPX effettivo fornito da server HTTP locale e ingresso props osservato al confine MapLibre. L'esatto routeGeometry converte ciascun array in un unico segmento MultiLineString, con rispettivamente 92 e 339 punti; niente pin sostitutivo. Un unico pulsante Scarica GPX con HTTP 200, MIME GPX e SHA-256 uguale al sorgente #421. Test negativo: ID e slug non concordi mantengono il pin e non mostrano download. Le note «Stato di percorribilità non confermato» e «non comprende il giro completo» sono visibili. Non è stato eseguito rendering canvas/WebGL nel browser.
