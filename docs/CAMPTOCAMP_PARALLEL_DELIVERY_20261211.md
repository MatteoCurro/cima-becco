# Camptocamp — piano operativo 11 dicembre 2026

Mandato del titolare: completare in parallelo trasferimento, riconciliazione, pubblicazione e collaudo dei contributi sul sito pubblico, senza nuove conferme per ogni lotto. Non riaprire il CMS o duplicare importatori; PR #447 archivio in HOLD, nessun nuovo crawl.

## Punto zero verificato
- Archivio G0 finale: run 48242891291, artifact 16266717006, ultimo report 20.410 documenti e pending=0. Artifact finale risulta non scaduto, scadenza 9 marzo 2027; checkpoint temporanei in scadenza dicembre. Backup privato durevole e verifica hash ancora da completare.
- Supabase: 15.082 documenti C2C, 926 decisioni riconciliate (900 bozze, 26 identità preesistenti), 14.156 review; 800 cime, 100 itinerari in bozza.
- #474 merged c65204505fe092e41893b51cf4a6b238dc5dd8ac; deploy 48659046069 verde. Coda 400 ready_for_shadow, release head senza staging, 0 nuove cime live. Non duplicare coda.
- #472 draft con conflitti: integrare solo componenti necessari, riutilizzando writer e migrazioni già applicate; non unire indiscriminatamente il ramo.

## Corsie simultanee (una sola release attiva)
A. Archivio: preservare artifact finale, verificare integrità SQLite e manifest; chiudere trasferimento del residuo per famiglie intere, distinguendo esclusi territoriali/diritti/tipologia. Non ricontattare provider. Batch sealed e journal reversibile, budget storage già stabilito.
B. Riconciliazione: cime residue 4249; passi 965; escursioni 1288; alpine_route 2534; ski_tour 4996; ferrate 124. Eseguire crosswalk con catalogo intero e legacy, verificare identità, quote, geometrie, relazioni esplicite; promuovere soltanto equivalenze o nuove identità comprovate, isolare dubbi. Integrare poi rifugi/bivacchi/falesie/laghi/palestre dall'archivio. Distinguere alpinisti (213) e prime ascensioni (60) storici. Non inventare tracce o relazioni, non pubblicare itinerari navigabili privi di traccia reale. Preservare URL, ID, revisioni e dati migliori.
C. Pubblicazione: consumare 400 cime già in coda con Deploy sul main corrente; readback pubblico, poi seconda tranche 400; proseguire per categorie man mano validate con l'adapter canonico. Mai alterare publication_state direttamente né aggirare gate. Correggere blocker per famiglia senza fermare le altre. Crediti puntuali nel registro /fonti-e-crediti/ nel rispetto delle licenze; nessuna nota redazionale nei corpi, confrontare e integrare semanticamente descrizioni esistenti in italiano, preservare originali privati e traccia delle revisioni.

## Criterio di completamento
Per ciascuna release: commit/run, batch UUID, conteggi iniziali/finali, stato DB, SHA dei JSON pubblici, HTTP 200 e pagina con dati realmente visibili, ricerca/mappa/relazioni/traccia (ove applicabile), crediti e assenza di regressioni. Fornire URL canonici di almeno 3 nuove schede e una arricchita per categoria; distinguish noindex da non pubblicato. Non dichiarare live da queue/export. Rendicontare esclusi con motivo; nessuna ripetizione di audit senza azione.

Il presente commit documentale non modifica codice, dati pubblici o gate; il push su main può attivare il workflow Deploy per consumare il lotto già approvato. Verificare che non vi siano release concorrenti e lasciare al publisher l'attivazione dopo readback.

## Checkpoint 11 dicembre, ore 08:15 CET
- Archivio originale completo e backup privato Drive verificato per SHA-256; 133 record bike esclusi. Target utile 20.277.
- 18.019 fonti in DB al primo controllo. Workflow residuo 48728972193: rifugi 652, bivacchi 8, falesie 457, laghi 398, palestre 2 tutti sealed; completamento famiglie miste in corso. Non riacquisire.
- Pubblicazione 50/800 cime completata con readback dei 5 JSON live e attivazione release 3c322e92c2c1bf7c5703361ac9862b595112af553913e71d3ba077c474d9699b (run 48728405393). 750 bozze residue, successivo lotto da 50 già accodato e snapshot-valid; questo aggiornamento attiva Deploy. Non duplicare coda o rilascio.
- 81 rifugi riconciliati in un unico batch sealed e6a5441e-8299-4f1a-8fe2-c1145532cb14 (identità esatta/alias, distanza <=100m, quota <=10m, corrispondenza univoca). 1.010 decisioni complessive riconciliate, di cui 900 nuove entità (50 pubblicate e 850 bozze), 110 associazioni preesistenti. Associazione non equivale a descrizione pubblicata; arricchimenti richiedono revisione e publisher.
- Limite risorse store HTTP 546 con lotto 400: lotti tecnici di 50 provati, obiettivo eliminare intervento manuale e rendere drain del lotto approvato event-driven dopo attivazione readback. Non ampliare autorizzazioni, non pubblicare stati a mano; usare test di regressione e release canonica. Tenere traccia di tutte le 750 bozze anche se una è sospesa per qualità. Verificare anche la classificazione semantica dei titoli anomali (es. Fort de Bard classificato summit da C2C), senza perdere la fonte.
- Priorità riconciliazione massiva per famiglia: strutture e falesie con identità, itinerari/ferrate con traccia reale, sci e alpinismo separati, passi/laghi e 499 cime su marker legacy preservando identità. Conservare tutti i casi incerti in review con motivazione, 213 persone + 60 prime ascensioni in un registro separato. Non riaprire CMS.
