# Miniature indice Palestre · staging non attivo

Prova iniziale: cinque copertine reali ridotte a 560 px WebP q76, da 581.578 a 136.714 byte (−76,5%). I byte non rappresentano il primo caricamento. L'elenco usa già lazy loading, ma oggi usa gli originali.

Il piano riusa i convalidatori del catalogo e l'identità delle foto locali, senza eseguire il generatore SQL. Il renderer richiede Python con Pillow e crea **solo** una nuova cartella di staging (non in `public`), senza rete e senza toccare originali o licenze. Le foto che non si possono ridurre in modo utile conservano l'originale. Le miniature si collegano in un passo successivo **solo dopo** la scelta della foto già moderata da `selectPresentedGymPhotos`; nessuna promozione, aggiunta all'editor o modifica della galleria.

```sh
node scripts/plan_gym_index_thumbs_v1.mjs >/tmp/cb-gym-photo-plan.json
python scripts/stage_gym_index_thumbs_v1.py --plan /tmp/cb-gym-photo-plan.json --public public --out /tmp/cb-gym-thumb-stage
```

Per l'integrazione successiva: misurare tutte le foto locali, misurare limite dell'artefatto Pages, controllare casi mobile/DPR e le sei esclusioni editoriali. Una miniatura mancante usa l'originale della medesima foto consentita. Il gate Pages è versionato e resta disattivato; nessun URL pubblico cambia con il gate spento.

## Misurazione completa · 7 dicembre 2026

A commit `2831687`, 708 originali locali letti, 674 derivati WebP a 560 px; 34 originali mantenuti perché non riducibili o già più convenienti. Peso effettivo se si percorresse ogni foto: 58.345.816 → 21.655.812 byte (−62,9%). Per le 159 copertine iniziali prima degli override di moderazione: 13.471.048 → 4.762.196 byte (−64,6%). Mediana derivato 26.886 byte; i 674 file pesano 20.402.556 byte in aggiunta agli originali. Una mappa compatta sola-corrispondenza misura 103.505 byte non compressi, 18.928 gzip. Questi sono lotti completi, non il primo caricamento. Per ogni derivato: dimensioni reali, WebP, SHA originale e riduzione >20% verificati; nessuna modifica a public. Prima della distribuzione costruire lo stesso artefatto Pages e verificarne la dimensione totale, e provare il caricamento richiesto da una singola scheda senza doppia richiesta per la stessa foto.

## Integrazione Pages (flag OFF)

`config/gym-index-thumbs.json` controlla con un solo valore il bundle e la produzione degli asset: OFF non installa Pillow e non produce asset; ON genera i soli derivati e il manifest compatto, poi passa dal limite Pages già esistente. Galleria, schede dettaglio e fonti restano immutate. Non confondere la configurazione in bozza con la pubblicazione.

## Prima apertura mobile senza scorrere · 8 dicembre 2026

Confronto Chromium 390×844, DPR 2, cache fredda, due bundle Vite di produzione dello stesso candidato `159f09f`, serviti in locale. Backend sintetico con risposta editoriale vuota, dati del catalogo identici al dominio (blob Git `1e63b124`), altre origini bloccate. Non si sono viste foto entro la piega, ma il browser ne ha precaricate **cinque** appena sotto: stesse identità in ON e OFF, 4 ridotte e 1 originale già ottimale, zero richieste duplicate.

| Corpo delle risposte conteggiate | OFF | ON |
| --- | ---: | ---: |
| Cinque foto richieste | 366.220 B | 155.158 B |
| Manifest aggiuntivo, non compresso | 0 B | 103.530 B |
| Totale foto + manifest | 366.220 B | 258.688 B |

**−57,6% per le foto**, **−29,4% includendo il manifest non compresso**. Il manifest misura 19.476 B con gzip locale; il sito comprime il catalogo JSON già online, ma il manifest delle miniature è tuttora 404, quindi non attribuiamo la stessa compressione al rilascio futuro finché non viene provata. Nessuna conclusione per la velocità percepita, LCP, altre schermate, meteo o mappe.

Per ripetere: preparare gli asset della modalità ON, costruire con `VITE_GYM_INDEX_THUMBS=false/true` in directory separate, servire via HTTP locale con fallback a `index.html` su `/palestre/`. Entrambi i bundle usano `VITE_EDITORIAL_ADMIN_ENABLED=true`, `VITE_SUPABASE_URL=http://fixture.localhost:5412` e una chiave sintetica. Passare le due origini in ordine OFF, ON con `CB_GYM_QA_ORIGINS` a `node tests/fixtures/gym-index-first-load.mjs`; `BOARD_QA_CHROMIUM` può indicare il Chromium locale.
