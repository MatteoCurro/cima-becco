# Rete sentieri G0: confronto sulle 20 regioni, non sui centri degli shard

**6 dicembre 2026 · Solo audit, nessuna pubblicazione.**
Lo snapshot Geofabrik 29/11 e i tile legacy 05/12 non sono della stessa
data: confrontiamo insiemi e ID osservati, non stimiamo una percentuale
di copertura reale né una lista certa di omissioni. Per ogni regione
contiamo una sola volta una relazione escursionistica OSM se un membro
way con geometria completa (archivio), o almeno una parte conservata
(legacy), interseca la regione per un tratto di lunghezza positiva.
Niente attribuzioni per centroide, bounding box, semplice contatto
puntuale o raccordo tra parti. Una relazione interregionale compare in
più righe: non sommare come totale nazionale. In legacy contiamo solo
slug che dichiarano esplicitamente l'identità di relazione OSM
escursionistica; gli altri tipi non sono coperti dalla misura. È una
mappa del materiale disponibile, non un giudizio di qualità, gestione
CAI o stato di apertura.

- Fonte confini: [Istat, confini a fini statistici, 01/01/2026, generalizzati](https://www.istat.it/notizia/confini-delle-unita-amministrative-a-fini-statistici-al-1-gennaio-2018-2/),
  [CC BY 4.0](https://www.istat.it/dati/open-data/). SHA-256 ZIP
  `b011a590656c3a3ebc297fba80726a376aa843b6f164641cf6a4a990021a81d6`.
  Letta la proiezione dal file .prj e trasformata in WGS84 lon/lat;
  generalizzazione dichiarata, non catastale.
- Archivio: [Geofabrik Italia](https://github.com/MatteoCurro/cima-becco/releases/tag/geofabrik-italy-index-g0-20261129), © collaboratori OpenStreetMap, ODbL 1.0.
  Dataset legacy esatto: commit `64c986f925e6646eea9c9d0192f7c16ef61bae3b`,
  manifest del 05/12, 41.460 record complessivi, non tutti utilizzati qui.

## Due controlli di identità e ruolo

- **Ascoli, 456 / OSM 11202772.** I due membri misurano circa 454 m.
  Il [CAI Ascoli](https://www.caiascoli.it/sentiero-della-memoria/)
  descrive un percorso complessivo di diversi chilometri dal monumento.
  La [scheda ANPI](https://www.memo.anpi.it/percorsi/265/sentiero-della-memoria/)
  elenca separatamente i numeri 456 e 472, ma usa anche dati OSM: non
  è conferma indipendente dei vertici. Inferenza: la 456 è un segmento
  del percorso, non l'itinerario completo con quella partenza. I tag
  OSM degli estremi citano inoltre il n. 455; non certificare quale
  numero attuale sia quello principale senza riscontro del catasto.
- **Etna, 722 / OSM 7849458.** Nome e riferimento coincidono con
  il [Parco dell'Etna](https://unescoparcoetna.it/sentieri/tagara-del-leone/),
  e la lunghezza sommata è compatibile (7,32 km contro 7,4). Tuttavia
  OSM indica Pizzi Deneri → Monte Baracca, mentre la pagina indica
  Monte Manfrè → Case Bevacqua. Identità candidata, estensione e
  direzione da riconciliare: nessuna partenza, itinerario ufficiale
  digitale o accesso pubblicato. Il nome e la lunghezza da soli
  non risolvono il conflitto.

## Riproduzione

Richiede Python con PyShp 3.0.3, PyProj 3.7.2 e Shapely 2.1.2 in
ambiente di audit, senza dipendenze runtime per il sito. Scaricare e
verificare le fonti secondo l'[audit G0](OSM_TRAIL_ARCHIVE_GRAPH_AUDIT_G0_V1.md).

```sh
python scripts/audit_trail_region_coverage_g0_v1.py italy.sqlite Reg01012026_g/Reg01012026_g_WGS84.shp public/data
python -m unittest discover -s tests -p test_audit_trail_region_coverage_g0_v1.py -v
```

## Conteggi per intersezione reale

| Regione | Archivio nazionale G0 | Legacy | Identità OSM in entrambi |
| --- | ---: | ---: | ---: |
| Piemonte | 6021 | 5236 | 5236 |
| Valle d'Aosta/Vallée d'Aoste | 1210 | 1068 | 1068 |
| Lombardia | 4876 | 3698 | 3698 |
| Trentino-Alto Adige/Südtirol | 5779 | 4086 | 4086 |
| Veneto | 1945 | 1517 | 1516 |
| Friuli-Venezia Giulia | 1252 | 1017 | 1017 |
| Liguria | 1905 | 1473 | 1473 |
| Emilia-Romagna | 2620 | 2052 | 2052 |
| Toscana | 3548 | 2438 | 2432 |
| Umbria | 750 | 330 | 330 |
| Marche | 915 | 606 | 606 |
| Lazio | 1302 | 1 | 1 |
| Abruzzo | 1057 | 0 | 0 |
| Molise | 124 | 0 | 0 |
| Campania | 712 | 0 | 0 |
| Puglia | 239 | 0 | 0 |
| Basilicata | 211 | 0 | 0 |
| Calabria | 358 | 0 | 0 |
| Sicilia | 857 | 0 | 0 |
| Sardegna | 616 | 0 | 0 |

Otto regioni non hanno una relazione legacy osservata con questo filtro:
Abruzzo, Molise, Campania, Puglia, Basilicata, Calabria, Sicilia e Sardegna.
Il Lazio ne ha una. L'archivio ha materiale in tutte e 20. Questi sono i
primi candidati per import lottizzato, non una sottrazione di itinerari
mancanti. Prossimo gate: suddividere per celle la geometria G0 di una
regione scoperta, iniziando dall'Abruzzo; isolare e misurare i dati
necessari alla ricerca, senza mischiare relazioni, accessi o percorso
completo. Sicilia come secondo caso insulare, con il 722 non promosso
finché gli estremi non sono chiariti.
