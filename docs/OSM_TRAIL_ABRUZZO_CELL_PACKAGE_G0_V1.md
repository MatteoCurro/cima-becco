# Rete sentieri G0: primo pacchetto regionale Abruzzo

Solo staging: non cambia né il sito né il pilota #374. Dopo l'[audit delle 20 regioni](OSM_TRAIL_REGIONAL_COVERAGE_G0_V1.md),
per l'Abruzzo prepariamo i dati da caricare per piccole aree, non
un secondo renderer o un corpus di itinerari.

**Fonte:** archivio OSM/Geofabrik 20261129, © OpenStreetMap contributors,
ODbL 1.0; confini statistici Istat 01/01/2026 generalizzati, CC BY 4.0.
Per licenze, manifest e checksum vedi l'audit già versionato.
Entrano solo le way con geometria completa, con appartenenza esplicita a
relazioni escursionistiche OSM e linea di lunghezza positiva nell'area.
La linea è tagliata al confine statistico, senza raccordi: i punti di
taglio non sono nodi di giunzione e non consentono routing.

**Contratto:** stessa griglia del pilota (0,125°), un manifest e file
indirizzati dal contenuto. Ogni riga è `[idWay,idRelazioni,partiLinea]`.
La stessa way è una riga per cella, con riferimenti agli ID semantici
sorgente, senza unire parti interrotte. L'intersezione degli effettivi
segmenti assegna le celle; il manifest distingue cella interna, cella
di confine, cella elaborata senza linee e cella assente. I frammenti
conservano interi segmenti che intersecano la cella, non i bordi
rettangolari come geometria del sentiero. Tutto rimane G0: nessuna
partenza, permalink, accesso, ferrata, approvazione o percorribilità
ricavati dagli ID o dalla geometria.

**Verifica riproducibile:** stesso ambiente Python dell'audit regionale
(PyShp, PyProj, Shapely); database nazionale in sola lettura. Non
commettere i JSON generati, né scriverli in `public/`.

```sh
python scripts/stage_trail_region_network_g0_v1.py italy.sqlite Reg01012026_g/Reg01012026_g_WGS84.shp 13 abr13
python scripts/prove_trail_region_network_g0_v1.py italy.sqlite Reg01012026_g/Reg01012026_g_WGS84.shp abr13
python -m unittest discover -s tests -p 'test*trail*py' -v
```

Per l'integrazione successiva, collegare «Tratti di rete» all'indice senza
toccare gli altri filtri. Riutilizzare il raggio e il matcher del pilota,
dare uno stato distinto all'area fuori pacchetto e non generare link a
schede inesistenti. Buoni riferimenti territoriali per l'identità
successiva: il [catasto CAI INFOMONT](https://www.cai.it/sentieri-e-rifugi/infomont/) con licenza ODbL dichiarata,
e l'[app REASTA del Collegio Guide Alpine Abruzzo](https://www.guidealpineabruzzo.it/app-reasta/)
come riscontro, senza importare i file REASTA finché licenza e ambito
non siano verificati.

## Misura su archivio reale

19 test mirati verdi. Estratte 11.551 way di 1.057 relazioni, coerenti
con l'audit nazionale; 91 celle con linee, 12 elaborate senza linee,
56 celle di confine (interne alle due categorie precedenti).
Il manifest misura 2.125 byte gzip, le celle sommate 2.484.567 byte
gzip. La singola cella più pesante misura 96.578 byte gzip: misura
offline, non traffico HTTP.

Con raggio di 3 km, il confronto indipendente con tutte le geometrie
regionali ritagliate restituisce esattamente gli stessi ID delle celle:

| Centro campione | Relazioni intersecate | File celle | Celle + manifest, byte gzip |
| --- | ---: | ---: | ---: |
| Gran Sasso | 29 | 1 | 89.028 |
| Maiella | 6 | 2 | 101.307 |
| Pescasseroli | 18 | 1 | 55.922 |
| Fuori regione | 0 | 0 | 2.125 |

Il test è offline con proiezione equidistante locale. Non prova ancora
latenza, interazione da mobile o copertura reale. Nessuna ricerca deve
scaricare tutto il pacchetto regionale in blocco.
