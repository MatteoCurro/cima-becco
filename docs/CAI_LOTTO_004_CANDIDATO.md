# CAI/INFOMONT · candidato lotto 004 ricomposto

**Bozza per collaudo, non attiva.** Il manifest di rilascio del ramo contiene solo i lotti 001–003. Il manifest di anteprima qui separato non attiva la pubblicazione.

- 370 record della bozza originale rimasti identici; 30 sostituiti con riserve documentate. Restano esclusi tutti i divieti specifici, le sovrapposizioni note, tre ID già online e due interpretazioni dubbie. Inventario e fonti sono nel registro iterazioni e nel JSON di prova.
- Una build isolata su base main 44cd60f7: da **19.778 a 20.178**, senza rimuovere ID online; **400** nuove pagine canoniche, **400** in sitemap, **400** geometrie identiche ai dati assemblati.
- Chromium mobile, viewport 390×844: quattro download GPX confrontati con le tracce (M11, 313, 539, 815), estremi coerenti, nessun orario o quota GPS inventati. Test con richieste esterne bloccate: non è una prova della resa delle tile esterne o del dispositivo iPhone.
- Quattro accessi ricontrollati ai veri estremi del grafo, non in prossimità del primo o ultimo segmento del JSON multipart. 7 Pettorano indica «verso il Rifugio La Fascia», senza tracciare un raccordo non documentato.
- Provenienza: © Club Alpino Italiano / INFOMONT e © OpenStreetMap contributors, ODbL 1.0; i dataset di terzi sono stati consultati a confronto, non redistribuiti. La presenza nel catalogo non certifica apertura, non implica inserimento in «Partono qui» e non amplia da sola la ricerca territoriale.

Prova: [dati di build e GPX](data/CAI_BULK_004_RECOMPOSED_PROOF_20261208.json). Per l'eventuale rilascio ricontrollare head/main, conservare flag e sequenza previsti, poi verificare il dominio dopo pubblicazione.

### Controllo dopo il deploy, in sola lettura

Dal ramo che contiene gli otto archivi, eseguire `python3 scripts/verify_cai_004_public_v1.py --expect absent` prima dell'attivazione, oppure `--expect present` dopo. Se si dispone del manifest pubblico precedente, passarlo con `--preserve-manifest` per assicurarsi che gli ID preesistenti non spariscano. Con `--dist PATH` si può provare su un pacchetto generato, senza collegarsi al sito.

Con `present` verificare 400/400 identità nel manifest, indice titoli e sitemap, 400/400 coordinate identiche negli shard CAI e quattro pagine HTTP 200 con URL canonico indicizzabile. Con `absent` devono essere a zero e le quattro pagine a campione 404. Un totale nazionale diverso non sostituisce queste prove. Il controllo non simula un download GPX in browser, non attiva 004 e non attesta l'accesso sul campo.

## Verifica successiva sulla base `4f336dd9` · 8 dicembre, 19:54 CET

**Non attivare il manifest di anteprima originario.** Il catalogo pubblico mostra già 66 dei 400 ID, nelle celle 41/13 e 41/14. Il confronto con i sette file di geometria pubblici rileva nomi e coordinate diversi per tutte le 66 identità: è un confronto esatto, non prova che i percorsi sul terreno siano differenti. Lasciare intatte le versioni pubbliche, non sommarle al lotto né sovrascriverle automaticamente.

Build locale con 004 attivo soltanto in memoria di prova: **20.270 voci pubbliche esistenti preservate → 20.604 nella build**. Sono esattamente **334 nuovi** ID, 334 titoli identici al pacchetto, 334 geometrie esatte, 334 URL in sitemap e quattro canonical campionati HTTP 200. Il controllo pubblicazione per tutte e 400 ha correttamente bloccato l'accettazione. Il manifest sul ramo resta fermo a 001–003. [Evidenza e coda di riserva](data/CAI_BULK_004_BASE_DRIFT_20261208_1954.json).

Ne mancano **66** per la soglia concordata. Dalla coda con geometria già ricostruita: 68 ID ulteriori, 13 con restrizioni o verifiche già registrate, quindi **al massimo 55** prima ancora di provare accesso e nomi. Non contare gli 8 SDA4 come accessi confermati; verificare prima i pochi riferimenti stradali non sospesi, poi recuperare altre geometrie reali dalla coda più ampia. Nessun sito, manifest attivo o GPX live modificato.

## Riserve: prova stradale ed espansione del campione · 8 dicembre, 20:22 CET

Il manifest live ha ancora 20.270 voci e lo stesso hash. I due ID non sono pubblici. Non scambiare **prova di collegamento** con nuovo record nel lotto: 334 in anteprima, nuovi pacchetti non ancora assemblati.

- **R9B / 9857528:** in OSM v6 il primo nodo (256387748) è condiviso con la SR 5 bis Vestina Sarentina; il termine è il nodo della cima Monte Ocre. Il [Comune di Ocre](https://comune.ocre.aq.it/luoghi/2895582/rete-sentieristica) documenta tre GPX con lo stesso bivio (vertice più vicino 2 cm, estremi comunali a circa 7,5 m). La [traccia CAI Sulmona](https://caisulmona.it/download-tracce-gps-sentieri/tracce-gps-sentieri-parco-naturale-regionale-sirente-velino/) conferma l'intera estensione. Il [Parco](https://www.parcosirentevelino.it/sentiero.php?id_iti=4387) riporta aperto per il proprio percorso: il suo GPX termina ~201 m prima, quindi non estendere quello stato al tratto aggiuntivo. Titolo proposto: «R9B · Dalla SR 5 bis al Monte Ocre via Acquazzese». Non inferire parcheggi o un tratto a piedi lungo la regionale.
- **341 / 14745265:** OSM v11 collega il primo nodo (1711480391) alla SP47. Il [Parco](https://www.gransassolagapark.it/albOnline/2015/PNGSLdocumento30809-allegato4.pdf) distingue la prima parte Padula–La Fronte–La Fiumata e la parte alta La Fiumata–Monte Gorzano; la scheda [CAI Ascoli e Teramo](https://www.caiascoli.it/wp-content/uploads/2023/10/2023.10.21_22PadulaRelazione.pdf#page=4) documenta il collegamento Padula–Fiumata e la cresta per la vetta. L'ultimo nodo si ferma a 16,23 m dal punto OSM della cima: nessun raccordo artificiale. Titolo proposto: «341 · Da Padula verso il Monte Gorzano via La Fiumata». Nessuna data recente d'apertura attestata.
- **Campione aggiuntivo:** dalla coda qualità, 42 ID con lunghezza dichiarata e almeno 1 km, esclusi tutti gli ID già pubblici o già nel lotto/riserve. Controllo nodi OSM senza rami/duplicati, catena unica, salto massimo 180 m e lunghezza entro 350 m o 12%, poi confronto dei segmenti esatti con CAI. 10 catene aggiuntive identiche (perlopiù partenza da bivio, nessuna ammissione automatica); 28 divergenze, 2 scarti distanze e 2 senza identità CAI riconciliata. Le 28 restano in verifica. Tre candidati differiscono al massimo di 3 m in entrambi i confronti vertice–segmento: 12675318 (bivio SP22), 12697347 (bivio 416A), 11373828 (Madonna del Pollino). Dare precedenza ai due con partenza riconoscibile, verificando i nodi reali, i due estremi, le eventuali restrizioni e i duplicati geometrici; non allentare il filtro di pubblicazione.
- [Evidenza di verifica](data/CAI_BULK_004_RESERVE_AUDIT_20261208_2022.json). Le copie GPX di confronto non sono incluse nel pacchetto, il manifest e gli otto archivi sono invariati.
