# Controllo GPX PAT contro il catasto digitale SAT, 8 dicembre 2026

**Solo revisione; nessuna pagina, linea o traccia pubblicata.** Controllati tutti gli 11 file PAT CC0 già preparati in questo ramo; 11 SHA-256 corrispondenti. L’[export SAT](https://www.sat.tn.it/sentieri/mappa-sentieri/) KML del giorno, ODbL/DBCL, serve esclusivamente a verificare; i GPX rimangono i file PAT. Non si presume che SAT e PAT siano rilievi indipendenti. Nessuna coordinata SAT è aggiunta ai GPX o distribuita da questo controllo.

| Esito del confronto | Codice e decisione |
| --- | --- |
| 7 linee coincidenti alla precisione del confronto, su nome e codice esatto | Rio Secco E490, SOSAT O305B (già nella bozza #423: non duplicare); Ettore Castiglioni O321, Bruno Federspiel E616A, Nico Gusella E714, Bepi Zac E637 (prossimo confronto dossier/avvisi, non ancora in mappa); Benini O305 (esclusa per [interdizione comunale](https://www.comune.treville.tn.it/Novita/Comunicati/Cima-Falkner-nel-gruppo-di-Brenta-restano-chiusi-il-sentiero-Benini-e-l-area-della-vedretta-di-Vallesinella-inferiore-e-superiore)). |
| 1 linea vicina con stessi estremi | Livio Brentari O358: P95 circa 5 m nei due versi, massimi 25,52 e 22,99 m. Restano separati i tratti di accesso; non basta a confermare lo stato. |
| 2 divergenze da non pubblicare come tracce aggiornate | Bocchette Alte O305A: estremi uguali, ma PAT 3.042 m vs SAT 2.981 m e fino a 41,30 m di divergenza; SAT documenta [lavori e variante con ponte](https://www.sat.tn.it/percorribilita-via-ferrata-delle-bocchette-alte/). La differenza non dimostra da sola la posizione della variante; attendere riscontro preciso. Cacciatore E742: il primo estremo PAT è a 522,61 m da quello SAT e la linea diverge fino a 496,02 m: niente tagli o raccordi a intuito. |
| 1 senza riscontro per codice | Magnifici Quattro P03: nessuna corrispondenza esatta nello ZIP SAT; non forzare l’abbinamento per nome. |

## Riscontro operativo
L’export presenta lo stesso rosso anche per il Benini, la cui interdizione è documentata: **non leggere il colore dello ZIP come apertura**. Per l’O321 SAT conferma l’identità e il collegamento Agostini–XII Apostoli nel [catasto ferrate](https://www.sat.tn.it/wp-content/uploads/2025/03/Elenco-Vie-Ferrate-SAT-agg.-31.12.2024.pdf#page=1) e nella [deviazione temporanea del luglio 2026](https://www.sat.tn.it/chiusura-temporanea-via-ferrata-dellideale-o304-luglio-2026/); quest’ultima non è uno stato attuale dell’O321. Il GPX di 322 vertici è l’allineamento censito e non tutto il giro da fondovalle, né una mappa precisa dei cavi. Mantenerlo distinto da avvicinamento, uscita e itinerari autonomi.

## Riproduzione
ZIP SAT `71e54633590419e5a4bb6abdf3bb529379d4d3a04160f38140bdb1f7f7e9fcd6`, membro `sentieri_tratte.kml` datato 8 dicembre 2026. Abbinamento esatto univoco su `numero`; confronto locale WGS84 in metri fra ogni vertice e il segmento più vicino, P95 e massimo nei due versi, più estremi appaiati anche invertiti. L’arrotondamento a 0,00 m non è accuratezza sul terreno. Prova e metriche accanto ai file di staging; nessun export di geometria SAT.
