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

## Dato osservato il 6 dicembre 2026

Il blob corrente `443945632fa9313e5747cf0011c4e18ce7eafad7`, identico su
main e sul merge virtuale del candidato titoli, conserva tutti i 502 ID
del pilota e ne aggiunge 6. Contiene 352 rifugi e 156 bivacchi; oltre alle
cinque transizioni già registrate, le quattro qui sotto mantengono lo
stesso ID e slug e passano tutte da rifugio a bivacco. A spiegare il cambio
nello snapshot è il mapping dell'importatore per `tourism=wilderness_hut`,
non un nuovo provvedimento del gestore né una modifica OSM del 6 dicembre.

| Identità | Cronologia primaria OSM, ricontrollata il 6 dicembre |
|---|---|
| Wildbachhütte | [node/6524253891](https://api.openstreetmap.org/api/0.6/node/6524253891/history.json), v2 del 25/07/2019, `tourism=wilderness_hut` già in v1 |
| Taistner Hinteralm | [way/366431762](https://api.openstreetmap.org/api/0.6/way/366431762/history.json), v2 del 22/05/2025, `tourism=wilderness_hut` da v2 |
| Oberseite Alm | [way/59411694](https://api.openstreetmap.org/api/0.6/way/59411694/history.json), v10 del 19/08/2024: `tourism=wilderness_hut`, `access=private`, `shelter=no`. Non è un riparo pubblico; la prova documenta il dato OSM, non lo qualifica come bivacco utilizzabile |
| Ragötzlalm | [way/67535840](https://api.openstreetmap.org/api/0.6/way/67535840/history.json), v5 del 04/07/2024: `tourism=wilderness_hut`; v4 riportava `amenity=restaurant`, non prova di un servizio attivo |

Non si modificano i record, le soglie o le classificazioni in produzione.
Il controllo offline sui due snapshot esatti conferma zero perdite di
identità, esattamente 352 rifugi in staging, zero indicizzabili e fonti ODbL.
Gli altri cambi di tipo restano bloccati se non documentati.
