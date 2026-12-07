# Secondo lotto PAT · revisione, non pubblicato

11 allineamenti cartografici CC0, senza nuove mappe attive o GPX in public/. Il file è convertito dal vettoriale provinciale, non un rilievo GPS; non equivale a cavi, giro completo, prova di apertura, accesso preciso o routing. Dati di origine verificati con SHA-256 e revisione 2026-06-04; attribuzione, metodo, identità, nome e codice in registry.json, hash e misure calcolate in qa.json. Confronto nominale/territoriale con il [catasto SAT](https://www.sat.tn.it/wp-content/uploads/2026/03/7.-Catasto-SAT-al-30.11.2025.pdf) per le voci presenti e la fonte storica già archiviata per ciascuna identità. Il registro è intenzionalmente destinato solo a rivedere le entità G0 e non modifica il catalogo.

- Bocchette Centrali O305C è già in preparazione nel primo pacchetto, non duplicata. Tenere distinte le Bocchette Alte O305A, il SOSAT O305B e il Benini O305.
- Fiamme Gialle ai Vani Alti R31 NON allegata: il riferimento di attacco del dossier dista circa 537 m dal vertice PAT più vicino; non promuovere a traccia tecnica senza una fonte dell’attacco/ambito.
- Bolver Lugli E706 NON allegata: due linee attive con lo stesso numero includono una linea d’accesso e non vanno unite.
- Fausto Susatti O405, Gran Cir e Tridentina non risolti da questo lotto. Nessun file APT importato senza licenza specifica.
- I Magnifici 4 ha passo massimo a 99 m e va rivisto nel collaudo, anche se soddisfa il gate del primo lotto.
- Il catasto SAT è riscontro di identità, non prova dello stato operativo di oggi, e non è fonte dei file GPX. Il dossier di ogni G0 va validato prima di pubblicare.

Riproduzione: usare come input lo ZIP esatto dal registro ed eseguire il convertitore PAT già in scripts/, puntando in una copia di lavoro privata REGISTRY al nuovo registro (non sovrascrivere quello live). GDAL converte 25832→4326, assegna sette decimali e valida singolarità, nome, data, EEA, coordinate e salti. Sono stati confrontati tutti gli undici SHA-256 col contenuto GPX qui in staging.
