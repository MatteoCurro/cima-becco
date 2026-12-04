# Pagine statiche: un solo foglio pre-render e limite artefatto

Nel build di release `25c0a80`, l'artefatto Pages originale verificato conteneva 1.237.012.151 byte di contenuto su 73.947 file; il TAR non compresso era 1.332.695.040 byte. Per questo confronto usiamo **byte non compressi**, non il peso dello ZIP di Actions.

Il generatore scrive il CSS pre-render identico in un unico asset con nome basato sull'hash. Un link allo stesso origin lo carica nel medesimo ordine (prima degli asset dell'app) anche da permalink profondi e usa il base path di Vite. Rende ancora leggibile l'HTML prima di JavaScript. L'asset viene scritto dopo il calcolo della quota SEO così da non sottrarre URL. Non cambiano testo, dati, snippet, canonical, robots, JSON-LD, link, crediti o regole sitemap. La home interattiva e il pannello non cambiano codice.

Il controllo di Deploy è subito prima dell'upload: misura la somma apparente del contenuto e conta, in streaming senza scrivere un secondo archivio, l'effettivo TAR che il runner produrrebbe con le stesse esclusioni. Fallisce se il contenuto supera 900.000.000 byte o se il TAR raggiunge 1.000.000.000 byte; avvisa avvicinandosi a una delle due soglie. Riproduzione: `node --test scripts/test_pages_artifact_budget.mjs`, `node scripts/check_pages_artifact_budget.mjs dist`.

## Misura della bozza su una build locale

| Misura | Originale verificato | Candidato locale |
| --- | ---: | ---: |
| File | 73.947 | 73.948 |
| Contenuto non compresso | 1.237.012.151 B | 722.880.866 B |
| TAR non compresso | 1.332.695.040 B | 817.254.400 B |

In 70.401 pagine, il blocco da 7.361 byte è sostituito da un link. Il foglio candidato ha lo stesso SHA256 dell'inline originale, `a88481622ed0dfa8af4d2fef7844fffd1cda6da5e0b01a79f505f02d643f8909`. Il risparmio attribuibile alla sola sostituzione è 514.131.142 byte. La differenza fra questo risparmio e la differenza di contenuto osservata è 143 byte; non attribuirla al CSS. Build locale con dominio e flag pubblici attesi, chiave Supabase fittizia in loopback, nessuna variabile Mapbox/GIS o credenziale di produzione: i nomi hash del bundle JS possono differire.

Smoke HTTP isolato senza JS: un percorso e una falesia rispondono 200, con titolo/canonical/JSON-LD nel documento e CSS 200 `text/css` caricato dallo stesso origin. I controlli generatore sitemap e i 22.888 permalink noindex di falesie passano nel build. Nessuna pubblicazione è eseguita da queste verifiche; verificare il guard sul candidato esatto del runner prima di esporre un artifact.

## Verifica indipendente dell'artefatto precedente

Confronto con il vero ZIP di Actions di `25c0a80`: tutte le 72.046 pagine HTML coincidono dopo le sole due normalizzazioni dichiarate (blocco CSS inline/link e suffissi hash degli asset Vite CSS/JS preesistenti). Il manifesto SHA256 è `91402714f5b63e447751732ee662b705e66454357a75b87448145d6b8b4a9fbd`. Anche i 26 sitemap XML e robots.txt coincidono byte per byte; manifesto SHA256 `74c6b74cf164ba7f02bc4f61e47e0209859f2b7754efe6776cb0d61401fb669c`.
