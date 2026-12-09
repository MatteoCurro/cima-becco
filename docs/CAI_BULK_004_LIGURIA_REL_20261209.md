# Lotto CAI 004 · confronto con la rete Liguria REL · 9 dicembre 2026

> Per la riserva corrente vedere [correzione Bracciano](CAI_BULK_004_BRACCIANO_ACCESSI_20261209.md): il pacco delle 05:24 è storico e contiene un percorso ritirato.

**Solo bozza: +3, 354 nuovi netti, mancano 46.** Nessun cambio al manifest attivo. L'anteprima privata contiene 20.724 ID contro 20.370 nel manifest di produzione. La build SEO statica con shell locale e dati reali ha verificato titoli, geometrie, flag anello e sitemap per tutti i 354 nuovi; non è una prova interattiva o di agibilità.

## Metodo ripetibile

1. Dataset pubblico [REL DGR 22/2025](https://www.regione.liguria.it/homepage-opendata/item/34429-rel-rete-escursionistica-ligure.html), catalogo regionale CC BY, usato solo per confronto (non ripubblicato). WFS M1630 L4295, 10.211 geometrie con 822 codici: `sortBy=ID1`, `startIndex` 0/5000/10000, verifica 10.211 ID univoci contro il totale del servizio. Senza ordinamento, le pagine ripetevano 73 ID, quindi non sono state usate. I livelli L4909/L9513/L9514 sono segnali di criticità, non prova inversa di apertura.
2. Raggruppare per COD_PERC; concatenare solo estremi coincidenti, senza interpolare gap. 590 gruppi sono una linea unica di almeno 1 km. Incrocio con 153 candidati OSM2CAI SDA3/4 locali, continui per filtro preliminare e ancora non pubblici per ID. 20 confronti preliminari: almeno il 90% della linea in entrambe le direzioni entro 35 m, estremi entro 100 m, differenza di lunghezza entro 13%; **9 già nel lotto**. Per l'ammissione verificare anche codice reg_ref esatto, multinsieme di archi OSM2CAI/OSM identico, assenza di vincoli noti lungo la linea nei livelli consultati, accessi esatti e assenza di duplicazione. I layer non certificano la percorribilità.
3. Per tre nuovi, check geometrico e accessi: confronto con lo shard live (19 tracce) e l'intero gruppo in bozza, nessuna duplicazione sostanziale. GPX/REL regionale non copiato; geometria OSM/INFOMONT ODbL conservata nei due sensi, nessuna quota inventata. Leggere le tabelle macchina per motivi di esclusione, non dedurre 20 nuove pubblicabili.

| Scheda | Codice REL | Prova di accesso/estremi | Lunghezza della linea esatta |
| --- | --- | --- | --- |
| 230 · Anello delle borgate di Pompeiana | GIMA230A9PE | Inizio e fine coincidono sul nodo 9669670267, con due strade residenziali mappate. 674 archi identici. | 9.181 m |
| 116 · Da Olivetta alla strada di Collabassa | GIMA11630PE | Piazza Biancheri 384830240 → Strada Provinciale Collabassa 331622279, 336 archi identici. Il codice vicino GIMA11602PE è un percorso più lungo: non chiamare questo segmento anello. | 5.029 m |
| 103 · Alpi Mare 1, da Via Piazza a strada Marsaglia | GIMA10302PE | Via Piazza 8364340994 → Via Senatore Ernesto Marsaglia 501866107, 1.577 archi identici. | 20.582 m |

157C: criticità puntuali e lineari ufficiali; non contato. 103V: vincolo OSM; non contato. Sei identità conservate per approfondimento, ma con geometria OSM/INFOMONT non identica. Nessun rilascio, nessuna modifica in SQL. I tre flag/ID sono preservati nell'anteprima, incluso il solo vero anello nativo.
