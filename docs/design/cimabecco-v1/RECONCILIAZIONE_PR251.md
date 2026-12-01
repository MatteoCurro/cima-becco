# Chiusura tecnica PR #251 → CimaBecco V1 (#252)

Data: 1 dicembre 2026. Confronto dei **file effettivamente modificati** nelle PR #251 e #252, con verifica diretta del codice ai rispettivi commit.

## Esito e strategia

La PR #251 (`27b260fb0f602f6edccf3a7e49d2071911c39f68`) è ancora draft e non risulta integrata in `main`. La #252 incorpora e amplia gli stessi obiettivi; **non eseguire un merge automatico/cherry-pick integrale** della #251.

| Ambito in #251 | Stato in #252 | Motivazione |
| --- | --- | --- |
| Mappa MapLibre con Terrain v2, DEM e scelta del bearing | Adattamento V1 attivo | Stesse fonti reali, ma prefissi `cbv1-*`, fallback e telemetria di rendering aggiuntivi |
| `TerraFormaLanding` (focus editoriale giornaliero) | Integrata ed estesa | Feed reale conservato; differenziazione V1/classic, preview delle entità, ingresso 3D progressivo |
| `AlpineAtlasMap` | Adattamento V1 successivo | Stabilità camera/hover, Mapbox come provider, QA sullo stato tile, no dati inventati |
| Dossier falesie / foto-topo | Riutilizzati | Template hero V1, shell unica, editor e photo-topos invariati nella fonte |
| Indici / categorie / CAI | Consolidati | `IndexTemplate` e `OrganizationTemplate` condivisi con filtraggio per qualità G0/G1/G2 |
| CSS Terra Forma originale | Conservato (compatibilità) | Le nuove regole CimaBecco V1 risiedono soltanto nel tema canonico, non negli override del prototipo |
| Permalink, fonte, storico, privacy | Conservati | Nessun change di backend o generazione di coordinate, GPX, foto o licenze fittizie |

## Regole di integrazione

1. Il vecchio ramo resta **riferimento storico**, non destinatario di ulteriori commit del restyling.
2. Una eventuale funzionalità esclusiva della #251 va estratta solo con un confronto per file e una prova riproducibile, non con un merge cieco.
3. Il commit di pubblicazione deriva dalla #252 dopo gate `verify` verde e QA Mapbox sull'origine autorizzata.
4. Su `main` resta sempre disponibile `?design=classic` come fallback; migrazione default V1 solo dopo canary e verifica mobile.

**Limite attuale:** l'audit dei sorgenti e la CI non costituiscono una prova che tile Mapbox da domini autorizzati o rilievo DEM siano stati renderizzati correttamente sul sito pubblico; serve ancora test reale.
