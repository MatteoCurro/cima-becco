# Suggerimenti per titoli sentieri · motore V1 in prova

Nessuna rinomina o modifica a URL, sitemap o dati live. Il fallback editoriale oggi usato resta invariato; il modulo puro prepara una proiezione da condividere, dopo il collaudo, fra UI, ricerca e SEO. Mantiene identici i titoli scelti e ufficiali. Per un titolo importato conserva il nome descrittivo, ma può proporre la forma da/a, anello o andata e ritorno quando ci sono prove.

- [Wikiloc](https://help.wikiloc.com/article/880-how-does-wikiloc-suggest-the-trail-name-and-description) suggerisce con estremi e punti di passaggio, sempre modificabili. [AllTrails](https://support.alltrails.com/hc/en-us/articles/360019246371-Trail-route-types) distingue anello da ritorno sul percorso di andata. Adottiamo suggerimento e distinzione, ma non un punto «popolare» senza ruolo riconciliato.
- Una sola geometria completa, senza interruzioni apparenti. Prima soglia conservativa: almeno 500 m, niente salti oltre 250 m o precisione dichiarata peggiore di 20 m; chiusura entro 35 m. Tra 35 e 70 m: incerto. Confronto di campioni su distanza reale, secondo tratto rispetto al primo: sovrapposizione alta anche al ritorno speculare per A/R; bassa per anello. Nei casi intermedi niente titolo topologico. Sono soglie pilota da calibrare con geometrie pubbliche, non un criterio di percorribilità.
- Da/a, anello e ritorno sono emessi solo con i toponimi necessari del ruolo esplicito, non con un rifugio vicino. Se due identità competono, resta il segnavia o una dicitura neutra con zona documentata; alias non duplicati per accenti. Non si aggiunge «facile» dalla forma o dal tag di impegno.
- Per Community, solo geometria finale esplicitamente ammessa a condivisione e toponimi generali o luoghi pubblici scelti dall'utente. Nessun geocoder, dato privato o coordinata nel titolo. Il helper non autorizza la pubblicazione.
- Il calcolo riusa il matcher geometrico esistente, con la stessa firma compatibile già provata in #374. In test: P11 reale dal catalogo CAI con proposta «Da Rifugio Duca degli Abruzzi a Pietracamela» soltanto a titolo di verifica; anello/A–R/lollipop su fixture sintetiche, nomi preservati, gap, omonimia e privacy. Nessuna promozione dei segmenti in quota. Prossimo gate: confrontare più geometrie reali di anello e ritorno prima di collegare titoli o filtri pubblici.

## Audit su 8 GPX pubblicati dalle rispettive fonti · 6 dicembre

Tracce lette in locale solo per misurare, senza commettere file, coordinate o testi. La fonte di forma è indipendente dal calcolo. Quando contraddice la geometria, il nuovo veto restituisce un titolo neutro: non usa la dichiarazione per far diventare una traccia incompleta un anello.

| Formato dichiarato / campione | Esito geometrico | Suggerimento dopo il controllo |
| --- | --- | --- |
| [Giro del Lago di Ledro](https://www.gardatrentino.it/it/activity/giro-del-lago-di-ledro_8175), anello | Anello, 9.467 m; chiusura 25 m, salto massimo 48 m | Anello |
| [Rifugio San Pietro](https://www.gardatrentino.it/it/activity/trekking-al-rifugio-san-pietro_8482), andata e ritorno | Andata e ritorno, 7.542 m; chiusura 0 m, salto massimo 44 m | Andata e ritorno |
| Corno Grande, anello secondo l’autore della traccia | Ritorno prevalente sulla stessa geometria | Neutro: discordanza, non promozione |
| Fonte Vetica, andata e ritorno secondo l’autore | Estremi distanti 82 m, rilevato aperto | Neutro: discordanza, non promozione |
| Cento Cascate, Madonna Fore in anello, Pietracamela e San Giuliano diretto | Neutro per sospetti salti di 2.233 m, 256 m, 308 m e 346 m rispettivamente | Neutro: nessun raccordo inventato |

I sei casi abruzzesi sono [GPX di AbruzzoParchi](https://www.abruzzoparchi.it/gpxsentieri/?lang=it), letti come esempi pubblicati dai loro registratori, non come prova di apertura o difficoltà attuale. Soltanto due su otto superano il controllo: è una selezione deliberata di casi difficili, non stima della copertura italiana. A metà lotto si mantiene la soglia conservativa: meglio un suggerimento neutro che battezzare falsi anelli.

Prova ripetibile: scaricare dai rispettivi riferimenti pubblici, denominare i GPX come nella fixture e impostare `CB_TRAIL_SHAPE_SAMPLES=/percorso/isolato npx vitest run --config vitest.trail-audit.config.ts tests/fixtures/trailTitleRealProof.test.ts`; nessuna chiamata di rete nel test. La prova Node è opt-in e separata dai test UI e dalla compilazione dell’app; senza la directory esplicita il comando fallisce anziché saltare il campione. 8 prove sui dati reali, 25 prove di regressione mirate includendo la nuova discordanza. Digest dei GPX Garda al controllo: Ledro `faa4aa0a07368fe76cc498238d3103c0cc5b0259fc7d58ab97710d4931cab41e`; San Pietro `f770b800e6ed593f3e753bda13fc891a5974844314be8f8cec6245dec7971eea`. La prova con nomi generici di fixture isola la forma, non riconcilia né pubblica accessi. Prossimo gate: connettere i ruoli documentati al suggerimento nelle schede, poi controllare ricerca con vecchi nomi e segnavia senza cambiare URL.

## Pilota verticale P11: suggerimento e ricerca, non rinomina

Con `VITE_TRAIL_TITLE_PILOT=true` solo in Vite DEV, l’indice Trekking già esistente trova la tappa P11 per segnavia, titolo originale e punti CAI verificati (Rifugio Duca degli Abruzzi e Pietracamela); mantiene filtri, ordinamento e link canonico. Non carica il GPX nell’indice. Nella scheda, il suggerimento si attiva soltanto dopo aver letto la geometria P11 concordante; il titolo ufficiale resta H1. Nessuna modifica di URL, metadati SEO, catalogo o sitemap.

[Wikiloc](https://help.wikiloc.com/article/192-search-trails-website) e [AllTrails](https://support.alltrails.com/hc/it/articles/360035317691-Come-cercare-i-sentieri) trovano itinerari dal nome o dalla zona. Riutilizziamo la barra di ricerca dell’indice e aggiungiamo il segnavia esatto, senza agganciare località non riconciliate o modificare la ricerca generale. La [scheda CAI P11](https://sentieroitalia.cai.it/track/si-p11/) resta fonte di titolo e direzione.

La fixture `tests/fixtures/trail-stage-title-browser.mjs` gira contro Vite su 5498; `CB_EXPECT_TITLE_PILOT=true` verifica il pilota ON e la sua assenza si verifica avviando Vite senza opt-in.

## Ultimo gate: campione di catalogo in sola lettura

`npx vitest run --config vitest.trail-audit.config.ts tests/fixtures/trailTitleCatalogProof.test.ts`. Cinque verifiche su dati già nel repository, senza rete nel test o nuovi GPX. Il confronto manuale con il CAI conferma direzione e metriche. Il controllo HTTP separato ha restituito 200 su tutti e quattro i permalink attuali.

| Fonte | Geometria archiviata | Impegno fisico della tappa |
| --- | --- | --- |
| [CAI P11](https://sentieroitalia.cai.it/track/si-p11/) | 1 parte, 818 punti, lineare | STRATTONA · 13 km / +183 m |
| [CAI B04](https://sentieroitalia.cai.it/track/si-b04/) | 1 parte, 742 punti, lineare | STRATTONA · 17,5 km / +298 m |
| [CAI C18N](https://sentieroitalia.cai.it/track/si-c18n/) | 1 parte, 243 punti, lineare | MERENDEROS · 6,4 km / +243 m |
| [CAI C19N](https://sentieroitalia.cai.it/track/si-c19n/) | 1 parte, 767 punti, lineare | STRATTONA · 13,3 km / +634 m |

Tutti e quattro i titoli esistenti sono preservati; nome localizzato e segnavia rimangono separati da slug e identità. Un dislivello che si riferisce a un altro ambito non produce il tag. Il candidato OSM `osm-hiking-14585072` non diventa dossier; la tappa `DOL1 02`, senza GPX archiviato, resta esclusa dal pilota. Campione locale, non inferenza sulla copertura nazionale. Oltre il pilota P11 non cambia la UI: restano da integrare i suggerimenti per GPX utente e da decidere la promozione pubblica con un campione più largo. I tag indicano solo impegno fisico, non terreno, difficoltà tecnica o condizioni.
