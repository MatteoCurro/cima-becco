# Cima Becco — capacità misurata e rilascio falesie G1 (30/11/2026)

## Base realmente verificata

Indice nazionale immutabile crag.guide: **2.460** URL sorgente, SHA256 `cc81e9b6d7903fc11357418ae5f7e89ec359a2ab0c70139d9ab81eee1b466538`. Sharding deterministico `i % 96`: shard 0–59 contengono 26 root, shard 60–95 contengono 25 root. Non moltiplicare i root per il numero di livelli figli: alcuni URL madre sono distretti, non falesie.

Lotto nazionale già elaborato **shard 2–13**: 12 × 26 = **312 root**; 735 pagine recuperate, 7.365 osservazioni, 3.976 nuove candidate tecnicamente approvate, 3.389 candidate in review. Nuove **80** entità sito (catalogo finale 81 includendo Rocca Pendice preesistente), e 3.494 nuove route G1 (catalogo finale 3.672 incluse le 178 precedenti). L'import ha lasciato invariati nomi, ID sorgente e gerarchie, 0 sameAs inventati.

La release **PR #212** e **PR #215** sono state integrate in main il 30/11/2026, e GitHub Pages Action **#46365104236** ha completato build+deploy con successo, includendo nel `dist` 81 site, 419 sector, 3.672 route (4.172 record G1) ed escludendo i quattro file statici source-only G0. Sono presenti 3.221 lunghezze individuali con URL di fonte, 9 conteggi numerici spit documentati, Rocca Pendice/Trachite in scope sito. Le review non sono fisicamente presenti nella build pubblica. La coda Supabase admin-private va alimentata separatamente.

## Dimensione scelta per un singolo lotto

**24 shard** (14–37 inclusi) = **624 root esatti**. In base ai rapporti OBSERVATI nel lotto precedente, a parità di popolazione fonte e qualità:
- circa 1.470 pagine sorgente (`735 / 12 × 24`), non numero garantito;
- circa 160 nuove falesie G1 (`80 / 12 × 24`), non promessa e non sinonimo di root;
- circa 6.988 vie nuove (`3494 / 12 × 24`), ipotesi statistica;
- fino a 6.000 pagine **per un singolo passaggio bounded** (24 × 250); gli shard con `pendingPages` non vengono promossi ma conservati e ripresi da checkpoint.

Configurazione: max-parallel=2, spacing=1.2 secondi fra richieste per worker, massimo 250 nuove pagine a shard, robots/rate-limit, esito fail-closed, riuso indice 2.460 root. Se emergono errori, duplicazioni, pagine invalide o limiti sorgente, si riduce la produttività anziché la qualità.

L'esecuzione reale è **Action #46365241934** sul ramo `feat/climbing-curated-national-batch-14-37-20261130`, workflow `.github/workflows/cragguide-national-curated-batch-14-37-v1.yml`. Riprende separatamente un eventuale checkpoint per ciascuno dei 24 shard. La matrice non è autorizzata a fare merge/deploy.

## Gate tecnico obbligatorio

1. Acquisisci l'intera gerarchia originale root→settori→sottosettori→vie e UUID reali. Non prendere un URL di distretto per la posizione di una parete.
2. Estrai **lunghezza via** in metri, spit NUMERICI, tiri, roccia dichiarata, tipi chiodatura. Non trasformare genericamente `spit` in `numero spit`; un campo assente rimane null.
3. Valida entità e catena parent, posizioni sorgente o reference etichettate. Se mancano, non creare geometrie nuove.
4. Ogni `approvedCandidate` conserva `factProvenance[field]`; boolean `sourceOnly:false` soltanto per entità G1 realmente approvate.
5. Deduplica su ID fonte e genitore; collisioni e nomi incerti devono finire in audit review privato, non nel manifest e mai in sitemap. La pipeline non deposita ancora i record review in Supabase: quello è uno step separato da verificare.
6. L'aggregatore legge il **manifest MAIN aggiornato al momento del consolidamento**, conserva il baseline (4.172 record) e tutti i facts già verificati, produce un **nuovo manifest G1/noindex** per release, non lo pubblica nel branch di import.
7. Nella release branch data-only esegue `npm ci`, `typecheck`, `npm run build`, controlli schema e assenza dei 4 G0 in `dist`. Soltanto se verde propone PR in `main` al release manager. Merge/deploy da certificare separatamente.

Le nuove vie potranno entrare in G1 anche senza grado, ma mai con nome, parent o identità non verificati. 60–80% del totale nazionale resta obiettivo editoriale, non numero da forzare. La fonte crag.guide è autorizzata; OSM/OpenBeta possono completare altri attributi solo dopo equivalenze ID+parent affidabili e rispetto delle licenze. Non riprodurre in blocco Falesia.it né foto/topo con diritti non verificati.

## Fasi nazionali successive, solo dopo release del lotto precedente

- Shard **38–61**: 22 shard da 26 + 2 da 25 = **622 root**.
- Shard **62–85**: 24 shard da 25 = **600 root**.
- Shard **86–95**: 10 shard da 25 = **250 root**.

Contatori per passaggio: root e pagine source, site/sector/route acquisiti, G1 approvati, review, lunghezze/spit/roccia con provenienza, collisioni, artifact, SHA, PR e deployment Pages. Non aprire una seconda PR basata su baseline precedente né far ripartire un crawler da zero.
