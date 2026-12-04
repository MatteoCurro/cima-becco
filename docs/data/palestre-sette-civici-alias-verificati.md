# Palestre: geocodifica civica su sette alias verificati

Controllo del 4 dicembre 2026. Nessuna ricerca del punto della palestra: il geocodificatore ha unito **comune, strada, civico e suffisso** agli indirizzi pubblicati dagli operatori. Ammessa la forma con il solo cognome se il civico sulla strada ufficiale è univoco e l'operatore pubblica quell'indirizzo. Nessun geocodice Google, nessun centroide di via/comune, nessun punto d'ingresso dichiarato.

- Dati civici: Agenzia delle Entrate / Istat (ANNCSU), [rilascio originale 2 novembre 2026](https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json), CC BY 4.0. SHA-256 integrale ZIP: `d2220dc3d92af0c12b42e5d238a536253ab290cd6a4f5b5419ee125a745bb01a`. Selezione e strutturazione dei soli civici utilizzati.
- Riscontro comunale: [confini generalizzati Istat 2026](https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip), SHA-256 `b011a590656c3a3ebc297fba80726a376aa843b6f164641cf6a4a990021a81d6`, poligono valido del codice ISTAT e accesso almeno 100 m all'interno (distanza in UTM 32N).
- Sciorba: “Gilberto” corretto in “Gelasio” sulla base delle fonti primarie Comune e MiC: unico cambio testuale, insieme al suo punto civico.
- Scartati per ora: Berardino/Bernardino Vecchioni, dato storico divergente; Appiano 25 vs 25/B, fonte comunale più precisa; Anzio 6 vs 6/A; Nove e Treviso Via/Viale non riconciliate; Vaccari 43 con specificità separata; numeri rossi/neri ambigui e altre duplicazioni.
- Fonti ufficiali regionali future: Bolzano (CC0), Genova (CC BY 4.0), Perugia (CC BY), Lombardia IODL, Piemonte BDTRE (CC BY 4.0), Friuli IODL, Toscana Geoscopio. Non sono state importate né attribuite ad ANNCSU: richiedono un contratto di provenienza separato.

```json
[
  {
    "id": "it-gym-0058",
    "name": "Sciorba · Sala di arrampicata",
    "city": "Genova",
    "before": "Via Gilberto Adamoli 57, Genova",
    "after": "Via Gelasio Adamoli 57, Genova",
    "civic": {
      "municipalityIstat": "010025",
      "street": "VIA GELASIO ADAMOLI",
      "number": "57",
      "suffix": null
    },
    "position": {
      "lat": 44.4454924,
      "lng": 8.9698105,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "2177661",
      "surveyMethod": 4
    },
    "boundaryDistanceMetresRounded": 1048,
    "addressEvidence": [
      "https://censimentoarchitetturecontemporanee.cultura.gov.it/scheda-opera?id=4242",
      "https://appalti.comune.genova.it/PortaleAppalti/it/ppgare_esiti_lista.wp?actionPath=%2FExtStr2%2Fdo%2FFrontEnd%2FEsiti%2Fview.action&codice=G01377&currentFrame=7&ext="
    ]
  },
  {
    "id": "it-gym-0084",
    "name": "Gekoclimb",
    "city": "Modena",
    "before": "Via Cassiani 161, centro Sport Village, 41122 Modena",
    "after": "Via Cassiani 161, centro Sport Village, 41122 Modena",
    "civic": {
      "municipalityIstat": "036023",
      "street": "VIA GIULIANO CASSIANI",
      "number": "161",
      "suffix": null
    },
    "position": {
      "lat": 44.66579,
      "lng": 10.924,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "35562093",
      "surveyMethod": 4
    },
    "boundaryDistanceMetresRounded": 4667,
    "addressEvidence": [
      "https://www.wesportmo.it/struttura/sportvillage-161/",
      "https://www.gekoclimb.com/"
    ]
  },
  {
    "id": "it-gym-0111",
    "name": "Mondi Verticali",
    "city": "Teramo",
    "before": "Via Riccioni 1, San Nicolò a Tordino, 64100 Teramo",
    "after": "Via Riccioni 1, San Nicolò a Tordino, 64100 Teramo",
    "civic": {
      "municipalityIstat": "067041",
      "street": "VIA CARLO RICCIONI",
      "number": "1",
      "suffix": null
    },
    "position": {
      "lat": 42.6918231,
      "lng": 13.781276,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "2159063",
      "surveyMethod": 3
    },
    "boundaryDistanceMetresRounded": 523,
    "addressEvidence": [
      "https://www.mondiverticali.com/"
    ]
  },
  {
    "id": "it-gym-0123",
    "name": "Palestra CAI Pordenone",
    "city": "Pordenone",
    "before": "Via Molinari 37",
    "after": "Via Molinari 37",
    "civic": {
      "municipalityIstat": "093033",
      "street": "VIA ANTONIO MOLINARI",
      "number": "37",
      "suffix": null
    },
    "position": {
      "lat": 45.96477,
      "lng": 12.65802,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "3003647",
      "surveyMethod": 4
    },
    "boundaryDistanceMetresRounded": 1707,
    "addressEvidence": [
      "https://caipordenone.it/strutture/boulder-2/",
      "https://www.comune.pordenone.it/api/it/amministrazione/attivita-e-progetti/paes/piano-energia-approvato/b-piano-azione-energia-sostenibile-allegato-schede-azione.pdf/%40%40download/file/B%2520Piano%2520Azione%2520Energia%2520Sostenibile%2520ALLEGATO%2520SCHEDE%2520AZIONE.pdf#page=46"
    ]
  },
  {
    "id": "it-gym-0153",
    "name": "Sala Boulder CAI Pallanza",
    "city": "Verbania",
    "before": "Via Cadorna 17",
    "after": "Via Cadorna 17",
    "civic": {
      "municipalityIstat": "103072",
      "street": "VIA LUIGI CADORNA",
      "number": "17",
      "suffix": null
    },
    "position": {
      "lat": 45.9221201,
      "lng": 8.5501592,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "11739958",
      "surveyMethod": 4
    },
    "boundaryDistanceMetresRounded": 993,
    "addressEvidence": [
      "https://www.cai-pallanza.it/palestra/",
      "https://www.ilcai.it/sezioni"
    ]
  },
  {
    "id": "it-gym-0178",
    "name": "Orizzonti Verticali · Palamazzalovo",
    "city": "Montebelluna",
    "before": "Via Malipiero 125/A",
    "after": "Via Malipiero 125/A",
    "civic": {
      "municipalityIstat": "026046",
      "street": "VIA GIAN FRANCESCO MALIPIERO",
      "number": "125",
      "suffix": "A"
    },
    "position": {
      "lat": 45.769103,
      "lng": 12.046685,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "6326690",
      "surveyMethod": 1
    },
    "boundaryDistanceMetresRounded": 2626,
    "addressEvidence": [
      "https://orizzontiverticali.tv.it/palestra-arrampicata/",
      "https://www.ufficiocamerale.it/6033/orizzonti-verticali-scuola-d-arrampicata-societa-sportiva-dilettantistica-a-rl"
    ]
  },
  {
    "id": "it-gym-0228",
    "name": "Climbers Triuggio",
    "city": "Triuggio",
    "before": "Via Kennedy 9",
    "after": "Via Kennedy 9",
    "civic": {
      "municipalityIstat": "108043",
      "street": "VIA JOHN FITZGERALD KENNEDY",
      "number": "9",
      "suffix": null
    },
    "position": {
      "lat": 45.6553541,
      "lng": 9.2711832,
      "provider": "anncsu",
      "precision": "address",
      "source": "https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json",
      "license": "CC BY 4.0",
      "release": "2026-11-02",
      "accessId": "28705983",
      "surveyMethod": 4
    },
    "boundaryDistanceMetresRounded": 243,
    "addressEvidence": [
      "https://www.climberstriuggio.it/la-palestra/"
    ]
  }
]
```
