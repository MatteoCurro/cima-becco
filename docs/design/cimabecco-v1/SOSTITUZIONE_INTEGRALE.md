# Sostituzione integrale del tema — 1/12/2026

Decisione del titolare: niente mantenimento di classic o Terra Forma come temi runtime. Il recupero avviene da Git. Nessun terzo progetto grafico. Demo 00 e 03 sono il riferimento per componenti e navigazione, demo specialistiche per dossier/profili/editor.

Primo commit: rimozione dei due CSS Terra Forma e del bootstrap con preferenze tema; V1 unico, home sul medesimo AtlasShell con regole originali del laboratorio 00, nav flottante e mobile del 03, palette e tipografia originali. Dati, fonti, MapLibre, GPX, permalink e importatori invariati. Il vecchio componente Landing e la home Terra sono sostituiti.

**Non ancora certificato:** migrazione integrale dei moduli interni di dossier e dei filtri, rimozione dei rami JSX legacy residui, adeguamento test che asserivano il rollback classico, confronto browser con le demo, verifica Mapbox sul dominio. Non fare merge finché questi punti non sono chiusi. Issue #254. Baseline di recupero `27c4ff41a26a9ded2769ea01e5c8d4d77734c5d9`. PR #253 sospesa perché il nuovo bootstrap la supera.
