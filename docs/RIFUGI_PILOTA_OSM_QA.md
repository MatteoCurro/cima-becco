# Controlli del pilota OSM dei rifugi

Il workflow di staging conserva due verifiche, entrambe obbligatorie:

1. **Riproduzione del pilota storico**: `public/data/alpine-places.json` nel commit `2b414ce79535197f8b034d6a9a0f7ee28833b7c1`
   (blob Git `f7ae7a4aed32da4136b43b323723ff7689af0534`, snapshot `2026-11-30`, 359 rifugi e 143 bivacchi).
   Si carica l'esatto blob dal repository, non un export OSM live. L'import deve
   riprodurre 359 rifugi, il publisher di staging usa ancora il minimo 359,
   la stessa tolleranza di quarantena e verifica noindex/ODbL. Questo non è
   il publisher di produzione: il minimo di produzione resta **400**.
2. **Integrità dello snapshot corrente**: gli ID OSM storici devono essere ancora
   presenti nel gruppo rifugi+bivacchi; lo staging deve contenere esattamente i
   rifugi OSM correnti, con G0, noindex e fonte ODbL. Nuovi ID ben formati sono
   ammessi e segnalati. Perdita di un ID, dubbio sul tipo, duplicato, coordinate
   invalide, perdita della provenienza o omissione dal normalizzatore bloccano
   la verifica. La verifica non accetta un semplice conteggio equivalente.

## Dato osservato il 3 dicembre 2026

Il refresh `3ce5b5b3e6c2` da `ad95879b2971` non perde nessuno dei 502 ID
(rifugi e bivacchi insieme); aggiunge [Trenser-Joch-Biwak][trenser], feature
`way/369013157` v2, `amenity=shelter` e `shelter_type=basic_hut`.
I valori passano da **359 rifugi + 143 bivacchi** a **356 rifugi + 147 bivacchi**
per questi cinque cambi di *tipo nello snapshot*:

| Identità | Da → a | Tag nella cronologia primaria OSM, ricontrollata il 3 dicembre |
|---|---|---|
| [Blondeleine-Alm][blond] | rifugio → bivacco | `way/148898617`, v2: `tourism=wilderness_hut` |
| [Pitzingeralm][pitz] | rifugio → bivacco | `node/7857094858`, v1: `tourism=wilderness_hut` |
| [Sterzinger Hütte][sterz] | rifugio → bivacco | `node/2397050017`, v6: `tourism=wilderness_hut` |
| [Winterraum][winter] | rifugio → bivacco | `node/8735866880`, v1: `tourism=wilderness_hut` |
| [Biwak Mintl][mintl] | bivacco → rifugio | `way/43330269`, v4: `tourism=alpine_hut`, operatore descritto come `Selbstversorger Biwak` |

Questi sono delta documentati della fonte OSM, **non** classificazioni
ufficiali, conferme di accessibilità o promozioni editoriali. In particolare,
[Alpenverein Südtirol][avs], gestore della Sterzinger Hütte, la documenta
come struttura autogestita: non confondere la descrizione del gestore con il
valore di un tag OSM. Nessuna scheda, etichetta, query OSM, licenza o soglia di
produzione viene modificata da questo intervento.

Per rimuovere un'identità storica o accettare un nuovo cambio di tipo: aprire
una revisione con ID, prima/dopo, versione e fonte primaria, motivare se la
struttura è stata rimossa/sostituita o se è cambiata soltanto la tassonomia.
L'eventuale eccezione deve essere direzionale per quell'ID ed esplicita, non
una riduzione della copertura minima o un allineamento al checksum dell'ultimo
refresh. Il pilota storico resta riproducibile anche dopo l'aggiornamento
del controllo operativo.

[trenser]: https://api.openstreetmap.org/api/0.6/way/369013157/history.json
[blond]: https://api.openstreetmap.org/api/0.6/way/148898617/history.json
[pitz]: https://api.openstreetmap.org/api/0.6/node/7857094858/history.json
[sterz]: https://api.openstreetmap.org/api/0.6/node/2397050017/history.json
[winter]: https://api.openstreetmap.org/api/0.6/node/8735866880/history.json
[mintl]: https://api.openstreetmap.org/api/0.6/way/43330269/history.json
[avs]: https://alpenverein.it/huette/sterzinger-huette/


## Riesame del 7 dicembre 2026: 30 differenze di interpretazione OSM

Incrocio esatto tra lo snapshot immutabile e il main `87305f10`: 30 riclassificazioni aggiuntive, tutte `rifugio → bivacco`. Nessun ID OSM storico perso. I 30 oggetti sono stati riletti direttamente dall’API OSM con due richieste raggruppate; tutti hanno `tourism=wilderness_hut`. Le versioni verificate precedono il 30 novembre: non sono 30 cambi recenti dei gestori o di OSM, ma la diversa interpretazione dei tag nei nostri snapshot. 17 erano già visibili nel registro G0 locale; i 13 assenti da quello specifico registro compaiono comunque nella fonte primaria. Licenza ODbL 1.0, fonte OpenStreetMap contributors.

Questa prova giustifica solo le 30 transizioni direzionali nell’audit **della fonte OSM**. Non modifica classificazione editoriale, titolarità, apertura, recapiti, dati pubblici, permalink o soglie. Margherita Bedin (#399) e Capanna Punta Penia (#397) hanno decisioni editoriali indipendenti; ad esempio il tag OSM di Punta Penia non supera la fonte del gestore. La regola continua a respingere un nuovo ID che cambia categoria senza evidenza, la direzione opposta e la perdita di ID.

| ID e URL di versione immutabile | Versione | Data UTC | Tag verificato |
| --- | ---: | --- | --- |
| [node/11077000110](https://api.openstreetmap.org/api/0.6/node/11077000110/1.json) | 1 | 2023-07-30T15:10:42Z | `tourism=wilderness_hut` |
| [node/1261908246](https://api.openstreetmap.org/api/0.6/node/1261908246/3.json) | 3 | 2025-09-30T08:27:52Z | `tourism=wilderness_hut` |
| [node/14344305435](https://api.openstreetmap.org/api/0.6/node/14344305435/1.json) | 1 | 2026-11-03T07:15:41Z | `tourism=wilderness_hut` |
| [node/6524253891](https://api.openstreetmap.org/api/0.6/node/6524253891/2.json) | 2 | 2019-07-25T18:38:28Z | `tourism=wilderness_hut` |
| [way/1163083715](https://api.openstreetmap.org/api/0.6/way/1163083715/2.json) | 2 | 2025-04-07T19:06:27Z | `tourism=wilderness_hut` |
| [way/175876228](https://api.openstreetmap.org/api/0.6/way/175876228/8.json) | 8 | 2020-04-09T17:25:37Z | `tourism=wilderness_hut` |
| [way/199050050](https://api.openstreetmap.org/api/0.6/way/199050050/6.json) | 6 | 2026-08-20T12:43:50Z | `tourism=wilderness_hut` |
| [way/199052540](https://api.openstreetmap.org/api/0.6/way/199052540/4.json) | 4 | 2024-06-07T20:50:02Z | `tourism=wilderness_hut` |
| [way/199052559](https://api.openstreetmap.org/api/0.6/way/199052559/9.json) | 9 | 2023-10-27T18:53:47Z | `tourism=wilderness_hut` |
| [way/199054410](https://api.openstreetmap.org/api/0.6/way/199054410/8.json) | 8 | 2024-10-24T19:40:22Z | `tourism=wilderness_hut` |
| [way/199054434](https://api.openstreetmap.org/api/0.6/way/199054434/4.json) | 4 | 2020-04-09T17:04:39Z | `tourism=wilderness_hut` |
| [way/199054447](https://api.openstreetmap.org/api/0.6/way/199054447/6.json) | 6 | 2026-10-20T09:27:12Z | `tourism=wilderness_hut` |
| [way/199054531](https://api.openstreetmap.org/api/0.6/way/199054531/3.json) | 3 | 2017-09-29T08:59:15Z | `tourism=wilderness_hut` |
| [way/199488213](https://api.openstreetmap.org/api/0.6/way/199488213/7.json) | 7 | 2025-06-09T10:17:47Z | `tourism=wilderness_hut` |
| [way/199488229](https://api.openstreetmap.org/api/0.6/way/199488229/5.json) | 5 | 2026-04-21T10:46:27Z | `tourism=wilderness_hut` |
| [way/199488989](https://api.openstreetmap.org/api/0.6/way/199488989/3.json) | 3 | 2022-11-14T14:42:17Z | `tourism=wilderness_hut` |
| [way/199506056](https://api.openstreetmap.org/api/0.6/way/199506056/7.json) | 7 | 2024-07-19T08:59:21Z | `tourism=wilderness_hut` |
| [way/355470717](https://api.openstreetmap.org/api/0.6/way/355470717/3.json) | 3 | 2021-11-01T11:38:58Z | `tourism=wilderness_hut` |
| [way/366431762](https://api.openstreetmap.org/api/0.6/way/366431762/2.json) | 2 | 2025-05-22T22:14:28Z | `tourism=wilderness_hut` |
| [way/378755179](https://api.openstreetmap.org/api/0.6/way/378755179/3.json) | 3 | 2024-08-15T16:17:40Z | `tourism=wilderness_hut` |
| [way/438248493](https://api.openstreetmap.org/api/0.6/way/438248493/4.json) | 4 | 2026-09-14T19:11:18Z | `tourism=wilderness_hut` |
| [way/457171919](https://api.openstreetmap.org/api/0.6/way/457171919/2.json) | 2 | 2023-09-04T12:55:57Z | `tourism=wilderness_hut` |
| [way/476171140](https://api.openstreetmap.org/api/0.6/way/476171140/2.json) | 2 | 2024-10-31T12:19:58Z | `tourism=wilderness_hut` |
| [way/484073982](https://api.openstreetmap.org/api/0.6/way/484073982/3.json) | 3 | 2021-10-09T21:25:45Z | `tourism=wilderness_hut` |
| [way/59411694](https://api.openstreetmap.org/api/0.6/way/59411694/10.json) | 10 | 2024-08-19T19:05:18Z | `tourism=wilderness_hut` |
| [way/61319179](https://api.openstreetmap.org/api/0.6/way/61319179/5.json) | 5 | 2026-04-19T16:03:44Z | `tourism=wilderness_hut` |
| [way/67535840](https://api.openstreetmap.org/api/0.6/way/67535840/5.json) | 5 | 2024-07-04T08:19:29Z | `tourism=wilderness_hut` |
| [way/75093426](https://api.openstreetmap.org/api/0.6/way/75093426/3.json) | 3 | 2012-05-08T17:53:17Z | `tourism=wilderness_hut` |
| [way/75093447](https://api.openstreetmap.org/api/0.6/way/75093447/3.json) | 3 | 2012-05-08T17:53:18Z | `tourism=wilderness_hut` |
| [way/81246071](https://api.openstreetmap.org/api/0.6/way/81246071/4.json) | 4 | 2015-11-06T20:23:07Z | `tourism=wilderness_hut` |
