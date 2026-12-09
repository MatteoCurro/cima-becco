# Miniature Palestre: prova artefatto ON, 9 dicembre 2026

Anteprima locale isolata; non è il deploy. Codice del candidato `213c45d2e852ec9d7c83334c4ba07dc84bdab599` applicato a main `16babfe011afc3d17325be3cc4d8f59244b301aa` dopo il dry-run a tre vie; build con miniature ON solo in ambiente di prova, CMS v2 opt-in in sola consultazione. Nessuna modifica al gate versionato OFF, nessun workflow, caricamento Pages o merge.

| Prova | Risultato |
| --- | --- |
| Budget con la misurazione di release | 77.833 file regolari, **639.705.867 byte di contenuto**, **735.989.760 byte TAR non compresso**, passa i limiti 900.000.000 / 1.000.000.000 |
| Integrità | 674 miniature, payload mappa 103.530 byte; ogni derivato presente e più piccolo, tutti gli originali corrispondenti identici per SHA-256 |
| Chromium mobile 390×844, DPR 2, rete locale | /palestre/ richiede una volta la mappa, scarica quattro miniature e un originale senza derivato, tutte HTTP 200 |
| Scheda King Rock | Nessuna richiesta del manifest o di miniature; logo e cinque foto originali HTTP 200 |

Il test locale non misura distribuzione, LCP reale, risultato per un account autenticato o stato live. Non ripete inutilmente l'intera matrice comparativa OFF→ON già passata in bozza. Il prossimo passaggio di rilascio, quando autorizzato nel contesto corretto, è controllare l'artefatto esatto e fare un controllo sul dominio per elenco e galleria. Il manifest sul sito pubblico non era pubblicato al controllo precedente.
