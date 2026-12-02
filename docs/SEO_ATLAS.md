# SEO Atlas – contratto e piano operativo (02/12/2026)

## Obiettivo
Un solo publisher canonico, sitemap esaustiva delle pagine realmente indicizzabili, directory HTML paginata e relazioni già documentate. L'esistenza di un record non costituisce titolo all'indicizzazione. Nessun cambiamento a dati, importer, permalink o interfacce di dettaglio.

## Implementazione
- `/sitemap-index.xml`: indice primario annunciato in robots.txt; shard root-level per tipologia, 5.000 URL per file, UTF-8, max 50 MiB, nessun URL duplicato. File vuoti non emessi.
- `/sitemap.xml`: compatibilità con workflow storici che interrogano l'urlset direttamente. Contiene lo stesso insieme finché entro i limiti protocollo; oltre i limiti diventa un indice. Migrare i consumer diretti prima di superare 50.000 URL.
- Nessun lastmod sintetico. Riattivare solo quando il publisher dispone di data di modifica sostanziale verificabile per singola pagina (non data di import/build).
- `/catalogo/`: ingresso raggiungibile da homepage e footer, liste univoche per famiglia in blocchi da 250, link precedente/successiva e salto a ogni pagina. I collegamenti fra dossier sono ricavati dagli anchor del corpo HTML e dai loro inversi di navigazione; non attribuiscono un significato geografico nuovo. Le directory sono leggibili anche senza JavaScript.
- `/catalogo/regioni/` e directory regionali: raggruppamento dei comuni e delle località G2 con gerarchia amministrativa dichiarata e almeno tre schede indicizzabili. Province riportate se disponibili; link ai dossier esistenti, con prossimità esplicitamente distinta da appartenenza. Nessun hub vuoto.
- Report `/data/seo-sitemap-report.json`: URL per categoria, esclusioni, numero di archi HTML fra dossier e numero di schede senza inbound prima della directory.
- Vecchie schede HillGPX internazionali fuori perimetro e schede legacy senza contenuto sufficiente restano accessibili noindex. Identità e qualità G0/G1/G2 definite nella bibbia restano vincolanti; nessuna promozione automatica.

## Passaggi successivi
1. Verificare artifact di build e permalink, poi pubblicare con il normale workflow Pages.
2. In Search Console inviare solo sitemap-index.xml; controllare copertura per famiglia, URL esclusi, soft 404, canonical scelto da Google. Il vecchio file resta disponibile per compatibilità.
3. Estendere gli hub regionali iniziali a valli, gruppi montuosi e province solo usando relazioni canoniche e ID già verificati; migliorare i backlink nel frontend comune. Non dedurre appartenenza o percorribilità da vicinanza.
4. Promuovere falesie, settori, vie e altre entità solo dopo gate editoriale documentato (identità, dati specifici e provenienza), senza keyword template. Nessun profilo community privato, bozza, query o frammento in sitemap.
5. Introdurre immagini sitemap solo per soggetti e diritti verificati, URL crawlable e domini configurati; aggiungere lastmod reale quando disponibile. Niente priorità/changefreq fittizi.
6. Verificare periodicamente Search Console (indicizzate rispetto alle inviate, motivi di esclusione, crescita impression, canonical e orfani). La sitemap è un suggerimento, non garanzia d'indicizzazione.

Riferimenti Google: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
https://developers.google.com/search/docs/crawling-indexing/links-crawlable
https://developers.google.com/search/docs/essentials/spam-policies
