# Fonte ferrate Cortina — import massivo G0, 29 novembre 2026

Riferimento vincolante: Bibbia Cima Becco sezione 12 e sezione 1.2.

## Origine ufficiale

Provider: Cortina Marketing, portale https://cortina.dolomiti.org

- Indice 1: https://cortina.dolomiti.org/it/estate/cosa-fare/attivita/vie-ferrate/percorsi-vie-ferrate/
- Indice 2: https://cortina.dolomiti.org/it/estate/cosa-fare/attivita/vie-ferrate/percorsi-vie-ferrate/2/
- Indice 3: https://cortina.dolomiti.org/it/estate/cosa-fare/attivita/vie-ferrate/percorsi-vie-ferrate/3/
- Articolo singolo osservato: https://cortina.dolomiti.org/it/vie-ferrate/via-ferrata-ettore-bovero/

Il primo audit di tutte e tre le pagine (GitHub Actions 46245092393) ha rilevato **26 schede distinte**, di cui **22 ferrate**, **3 sentieri attrezzati** e **1 itinerario composito** secondo la fonte. Sono identità documentali di tour, **non 26 nuove ferrate G2 o segmenti attrezzati certificati**.

La classificazione originale del fornitore è **Ferrata facile / Ferrata intermedia / Ferrata per esperti / Sentiero attrezzato**. **Non convertirla** in A–F per convenienza, né trattare i dati di durata/dislivello dell'intero itinerario come metriche del cavo. Mancanza di grado tecnico letterale = null.

## Moduli source-only

1. scripts/audit_ferrata_cortina_listing_g0_v1.py: acquisizione delle tre pagine, hash di fonte, key provvisoria per nome sorgente, dedup e difficoltà/metriche della fonte.
2. scripts/audit_ferrata_cortina_details_g0_v1.py: dall'URL originale osservato segue solo i link PRECEDENTE/SUCCESSIVO tra *documenti*. Conserva l'URL di ciascun articolo, titolo originale, categoria, metriche, partenza/arrivo *testuali*, punti d'appoggio testuali, numeri di sentiero menzionati e checksum della descrizione. Non riproduce la guida e non deduce attacco, rientro o connettività.

Tutti gli audit G0 stanno sotto build/via-ferrata-g0 e negli artifact QA GitHub Actions (retention 14 giorni). Nessuna modifica a public, SEO, UI o importatori di altri ambiti.

## Grafo e qualità

- Partenza/arrivo del tour **non** sono l'attacco e l'uscita tecnica della ferrata.
- Punti d'appoggio possono essere hotel, malghe o rifugi. Solo identità controllata permette il collegamento al registro rifugi.
- Numeri di sentiero letterali non sono ID CAT / SAT automaticamente verificati.
- PRECEDENTE/SUCCESSIVO dell'articolo non equivalgono a previous_stage/next_stage: sono link di navigazione editoriale.
- La scheda Cortina che non riporta un grado letterale A–F non può superare l'attuale gate G2 senza una fonte tecnica aggiuntiva o un'evoluzione del modello delle scale originali: nessuna conversione inventata.
- Promuovere relazioni fisiche soltanto dopo identità e prova di ruolo verificati.

Architettura: un parser per **l'intera fonte Cortina**, non un parser ogni gruppo di ferrate.
