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


## Revisione dell'inventario di ricerca — 27/12/2026

Il report Coverage consegnato dall'owner riporta 8.701 pagine indicizzate l'8 dicembre e 5.263 al 21 dicembre, 18.070 rilevate e 3.455 scansionate ma non indicizzate, 612 escluse per noindex, zero errori server. Nessuna azione manuale dichiarata dall'owner. Il rilascio anti-spam dell'8–9 dicembre coincide temporalmente con la caduta; non dimostra causalità. Al 27 dicembre la sitemap live conteneva 25.532 URL, 21.933 dei quali /route/.

- `seo_index_policy.mjs` applica la politica SEO separata dalla pubblicazione canonica. Non si modificano i gate del database o i dati di origine. Gli URL source-only, non canonici, insufficienti o privati rimangono esclusi.
- La decisione viene applicata dopo i renderer tardivi degli itinerari, scialpinismo, vie alpinistiche e alpinisti. La sitemap raggruppa le pagine e i relativi indici per famiglia; i percorsi legacy documentati nel catalogo escursioni restano esattamente agli stessi URL /route/ ma nello shard itinerari. La rete e i relativi indici paginati restano accessibili con noindex,follow. Non modificare la mappa, il contenuto o gli URL per ridurre la sitemap.
- I dossier di palestra validati, le sezioni CAI con recapiti documentati e gli itinerari C2C pubblicati e deduplicati con fatto tecnico specifico sono candidabili. Non si promuovono automaticamente le cime C2C con frase standard di quota, falesie source-only o indici news/corsi che non contengono ancora dati editoriali statici sufficienti.
- Il catalogo HTML già esistente non viene rigenerato in un layout nuovo: il passaggio SEO conserva il corpo HTML e i permalink. Le pagine paginabili della rete mantengono le loro liste, restando noindex. Il report espone `searchPolicy.previousTotal/promoted/demoted/reasons` e la copertura finale; nessun lastmod sintetico.
- Rollback: revert della modifica ai generatori, nessuna migrazione o cancellazione.
- Verificare su Pages: sitemap index, shard tematici, canonical, assenza di noindex nelle pagine ammesse, noindex nelle pagine rete, URL e GPX invariati. In Search Console utilizzare sitemap-index.xml e confrontare per categoria indicizzate/viste e impression nel tempo; la richiesta di indicizzazione non è garanzia di ranking.

## SEO semantico, geografia e persone — 27/12/2026

Il layer `seo_semantics.mjs` riusa il generatore dei metadati e i campi canonici. Titoli e snippet devono descrivere fatti specifici già mostrati nel dossier; il grafo JSON-LD lega WebPage, entità primaria, breadcrumb, persone, luoghi e organizzazioni con ID locali stabili. Non si aggiungono recensioni, servizi, orari, relazioni amministrative, gradi, accessi o licenze non documentati. Le licenze traccia sono attribuite per fonte effettiva. Un sindaco è una carica documentata dal DAIT dentro il Comune, non un profilo turistico separato.

Le falesie nominate con punto di fonte e almeno una via con grado documentato possono entrare nella sitemap; settore e singole vie restano source-only noindex. L'indice e le schede falesia contengono i link alle entità reali già pubbliche. Le biografie di alpinisti già licenziate e con identità/relazioni documentate hanno permalink individuale con suffisso QID stabile; gli URL hash storici continuano a funzionare. I profili senza biografia sostanziale restano noindex. Nessun gate di pubblicazione dei dati è modificato.

La prossimità tra coordinate di luogo e partenza della traccia è una distanza in linea d'aria, non un accesso né appartenenza. I collegamenti calcolati fra dossier indicizzabili sono reciproci, limitati e distinti da quelli documentati dalla fonte: vengono integrati nel read-model e nel modulo AtlasRelated già esistenti, senza mutazioni del DB o nuovi layout.
