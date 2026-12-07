# Cima Becco — Architettura dell'interfaccia e contratto dei contenuti

> Fonte operativa versionata. Ogni nuova tipologia di risorsa deve usare i componenti e i pattern elencati qui. Questa versione sostituisce le decisioni precedenti basate su layout differenziati e `max-width` arbitrari.

## 1. Obiettivo di prodotto

Cima Becco è un esploratore territoriale e cartografico, con risorse individuali raggiungibili da URL propri. La ricerca determina **cosa** si consulta; la struttura non cambia. I dati mancanti vengono mostrati come mancanti, mai inventati.

I principi adottati sono verificabili anche nelle linee guida di:
- Nielsen Norman Group, *Defining Helpful Filter Categories and Values* — https://www.nngroup.com/articles/filter-categories-values/
- Nielsen Norman Group, *User Intent Affects Filter Design* — https://www.nngroup.com/articles/applying-filters/
- Material, *Canonical list-detail layouts* — https://developer.android.com/develop/adaptive-apps/guides/canonical-layouts
- Mapbox, *Store Locator Web App* — https://docs.mapbox.com/help/demo-apps/store-locator-web-app/

Sono riferimenti per la struttura delle informazioni, non per duplicare loghi, estetica, servizi o codice delle piattaforme.

## 2. Due workspace; un sistema visivo

### Esplorazione
- `SiteHeader` include l'identità, ricerca globale e azioni; nessuna navbar specifica per tipologia.
- `ExploreNavigation` è l'unico selettore di categoria; `EXPLORE_CATEGORIES` in `src/lib/exploreNavigation.ts` è l'unico registro delle risorse, utilizzato anche dal menu `SiteChrome`. Prima riga: sentieri, cime, rifugi, bivacchi, paesi, trekking, future falesie e palestre. Seconda riga: faccette che dipendono dalla categoria scelta. Il menu generale `SiteChrome` rimane un punto di accesso, non una seconda navigazione delle faccette.
- Desktop: elenco e mappa affiancati, colonna elenco `42%`, restante mappa. Mobile: elenco/mappa alternativi, categoria e filtri a scorrimento orizzontale senza allargare il documento.
- `FilterBar` contiene le faccette escursioni/cime; `AlpineExplorePage` le faccette foto/recapiti/quota dei luoghi. Sono **adapter di dati** del medesimo schema `ExploreNavigation`, non nav indipendenti.
- Il click su un risultato localizza sulla mappa; `Apri scheda` apre l'URL canonico. Il dettaglio non mostra altri risultati sovrapposti alla mappa.

### Dettaglio
- Desktop: `--cb-detail-column:42%` contenuti a sinistra, `58%` mappa pertinente a destra, **senza limite globale di `max-width`** e senza pannelli informativi sopra la mappa.
- Mobile: due sezioni a larghezza piena; la posizione della mappa nella colonna verticale può essere adeguata al contesto, mantenendo hero, contenuti e cartografia disponibili.
- Ogni scheda locale ha una **hero fotografica** oppure fallback topografico dichiarato, titolo, metriche e **logo ufficiale solo se verificato e licenziato**. Mai assegnare una fotografia per mera somiglianza del nome.
- Il meteo, i contatti, i prezzi dichiarati, la storia e gli itinerari vicini stanno nell'editoriale e non dentro la mappa. La mappa contiene solo elementi effettivamente selezionati / pertinenti.

## 3. Componenti e singola responsabilità

| Componente | Responsabilità | Modifiche future |
| --- | --- | --- |
| `src/components/SiteChrome.tsx` | Un header/footer riutilizzabile; ricerca sempre disponibile | Niente header duplicati |
| `src/components/ExploreNavigation.tsx` | Registro categorie e filtri contestuali | Aggiungere categorie qui |
| `src/components/FilterBar.tsx` | Filtri di sentieri e cime | Mai ripristinare `mode-switch` alternativo |
| `src/components/AlpineExplorePage.tsx` | Adapter catalogo località OSM, filtri luoghi, lista+preview | Non duplicare un secondo Atlante |
| `src/components/AlpineAtlasPage.tsx` | Dossier `PlaceDetail`, trekking e collegamenti SEO legacy | Dati specifici nel template comune |
| `src/components/DetailPrimitives.tsx` | `DetailLayout`, `DetailMetrics`, `DetailFacts` | Sezioni opzionali, nessun nuovo layout |
| `src/components/RoutePanel.tsx` | Contenuti itinerario/GPX sia preview sia dettaglio | Varia solo la modalità `fullDetail` |
| `src/components/VenueDetail.tsx` | Dettagli cime con foto, recensioni e indicazioni esistenti | Hero+info+mappa con workspace comune |
| `src/components/AlpineAtlasMap.tsx` | Mappa località, rifugi, trekking e sentiero singolo con livelli acqua/GPX | Sovrapposizioni come dati, non nuove mappe |
| `src/components/MiniMap.tsx` | Mappa geografica della cima, con controlli cartografici | Solo POI selezionato |
| `src/App.tsx` | Router SPA, stato mappa avanzata, permalink itinerario | Non concentrare ulteriore UI qui |
| `src/lib/navigation.ts`, `src/lib/mapIntent.ts` | Costruzione URL canonici vs intenti transitori di ricerca | Nessun `window.location.hash = pathname` |

## 4. Stili: proprietà e limitazioni

| File | Proprietà |
| --- | --- |
| `src/styles.css` | Base originale ed elementi storici non ancora migrati |
| `src/design.css` | Componenti storici. Non include più selettori di header/footer/wordmark. |
| `src/components/siteChrome.css` | Proprietario esclusivo di header, footer, wordmark, menu Esplora e geometrie del chrome | 
| `src/components/fontAwesome.css` e `FaIcon.tsx` | Iconografia Font Awesome Free SVG locale, senza webfont o emoji di sistema (CC BY 4.0) | 
| `src/components/detailSections.css` | Proprietario dell'indice Vai a e del ritmo delle sezioni, senza regole 42/58 | 
| `src/cimaSystem.css` | Variabili e primitive UI condivise |
| `src/cimaWorkspace.css` | **Unica proprietà** della griglia delle schede e della colonna cartografica `42/58`, anche per cime |
| `src/exploreNavigation.css` | Unico selettore categorie e filtri contestuali |
| `src/alpineExplore.css` | Lista, card e switch mobile del catalogo luoghi |
| `src/alpineMap.css` | Base della mappa località / acqua, importata dal componente mappa |
| `src/locationProfile.css` | Solo stile del contenuto locale, hero e contatti, niente struttura grid |
| `src/routeDetail.css` | Solo personalizzazione di `RoutePanel` nel dettaglio, niente layout duplicati |
| `src/alpineAtlas.css` | Solo presentazione dell'Atlante trekking / dati locali |

Le dimensioni delle colonne sono governate da **una variabile**, non da numeri diversi per pagina. Limitare la larghezza *del testo* può avere senso in articoli editoriali, ma non deve restringere il `main`, il documento o la mappa. Prima di qualsiasi nuova regola CSS verificare specificità e proprietà esistenti; non introdurre `!important` come fix rapido.

## 5. Identità, dati e URL

- `/route/:slug/` per sentieri censiti in build; `/#route/:slug` per percorsi della comunità finché non hanno prerender; GPX locali senza falso permalink pubblico.
- `/rifugi/:slug/`, `/bivacchi/:slug/`, `/borghi/:slug/` per tutte le voci del catalogo `alpine-places.json`; per borghi poco documentati file fisico disponibile ma `noindex,follow`. Questo impedisce link rotti senza creare SEO seriale ingannevole.
- `/trekking/:slug/` per itinerari a tappe. `#atlante/rifugi|bivacchi|borghi` viene ricondotto al catalogo unificato.
- Cime: manteniamo URL `#venue/:slug` e pagine `/place/:slug/` dove prerenderizzate; l'oggetto `VenueDetail` conserva metadati, foto, recensioni, favoriti. Una migrazione ulteriore degli URL richiede un progetto SEO separato.
- Acqua: `alpine-water.json` fornisce coordinate reali e potabilità OSM; `route.waterSources[].slug` è la relazione per abbinarli al percorso. Niente coordinate inventate, né codici OSM come unica modalità di fruizione. Marker cliccabili espongono nome e stato, non una garanzia di sicurezza.

## 6. Estensioni future

- **Falesia:** nuova tipologia geografica nel registro; scheda territoriale con foto verificata, map marker, numero vie, gradi, esposizione, roccia, accesso e disponibilità delle info, senza costruire un nuovo `DetailLayout`.
- **Palestra arrampicata:** località fisica con indirizzo, orari, contatti, servizi e geometria del luogo; struttura identica, faccette differenti.
- Separare sempre *metadata import*, *tipo di risorsa*, *faccette disponibili*, *renderer del dettaglio* e *sovrapposizioni mappa*.

## 7. Gate di rilascio

1. TypeScript, Vitest, Vite + SEO, check CSS, `scripts/check_permalinks.mjs` per ogni voce del catalogo (campione obbligatorio `borghi/osm-n-240044790/`).
2. Playwright Chromium e WebKit desktop/mobile alle larghezze 320, 375, 390, 768, 1024 e 1440 px; controllare larghezza reale di header, lista, pannello, mappa e `scrollWidth`.
3. Ricerca da home con `?utm...`, click scheda da esplorazione, permalink diretto, ritorno e ricerche da dettaglio, filtri contestuali e disattivazione categorie ancora prive di dataset.
4. Niente risorse false: assenza di foto/quote/potabilità/orari esplicita, attribution OSM/Commons conservata.
5. Non dichiarare "testati iOS Safari" se è stata eseguita solo la suite WebKit.

**Debito tecnico residuale separato:** eliminazione progressiva delle regole morte dentro il corposo `design.css` e `styles.css`, da guidare con analisi delle dipendenze e test browser. Non rimuovere funzionalità che ancora vi si appoggiano.

## Diagnosi del contenitore rifugio (screenshot 27 novembre 2026)

L'elemento `AlpineExplorePage > main.cb-explore-detail-shell` veniva
definito due volte, nei file `locationProfile.css` e `alpineExplore.css`.
La definizione successiva imponeva `max-width:1300px; margin:auto;
padding:20px clamp(16px,3vw,40px) 65px`. La griglia figlia 42/58
occupava quindi solo l'antenato ristretto; `width:100%` non significava
100% della viewport.

**Contratto corretto:** `src/alpineExplore.css` è l'unico proprietario
di `.cb-explore-detail-shell`: `width:100%`, `max-width:none`,
`padding:0`, `margin:0`. I margini editoriali appartengono a
`.cb-location-content`. In `DetailLayout` il breadcrumb è un figlio
della colonna sinistra, non un fratello della griglia: non genera una
riga sopra la mappa.

Il test Playwright `permalink rifugio: header e griglia flush` misura
le bounding box effettive a 1664/1280/390 px e segnala ogni antenato
che restringe il contenuto, senza ricorrere a `overflow-x:hidden`.

## Congelamento grafico — 27 novembre 2026

Dopo la correzione della regressione altimetrica e dell'header si congela
la struttura UI generale: niente nuovi layout, spaziature globali o barra
di navigazione alternativa finché non sarà definito e completato il
modello dei dati strutturati per l'importatore vero.

## Contratto della camera MapLibre — 30 novembre 2026

Le mappe interne di sentieri, tappe, ferrate, falesie, settori e vie riusano
`AlpineAtlasMap` e la funzione pura `src/map/atlasCamera.ts`.
L'inquadratura è governata da una **chiave geografica per valore**: coordinate
del focus, estensione dei punti, dei percorsi o delle aree e parametri di framing.
Non è governata dall'identità referenziale di array e oggetti React. Ne conseguono:

- **Hover, focus visuale, variazione dei dati editoriali e stato del profilo
  altimetrico non spostano né allargano automaticamente la vista**.
- Una selezione cartografica **esplicita** può centrare il nuovo punto, ma non
  riduce lo zoom manuale; il comando condiviso **«Inquadra»** ripristina
  volontariamente l'estensione o la scala iniziale.
- Modifiche **geografiche reali** (filtri che cambiano l'estensione, scelta di
  un altro settore o via, selezione di un perimetro documentato) possono
  reinquadrare la vista. L'evidenziazione è un effetto separato.
- Attivare l'overlay nazionale delle 1.243 way OSM **G0** nelle ferrate non
  comporta lo zoom out verso l'intero territorio: sono linee di fonte
  indipendenti dalle ferrate G2 e non diventano tracciati percorribili.
- `src/map/MapView.tsx` ha già una gestione distinta di hover e camera,
  e conserva il controllo manuale in esplorazione; non replicare lì la logica.
- Test di regressione: `src/map/atlasCamera.test.ts`, oltre alla verifica
  delle referenze React nell'indice `ClimbingCuratedPage.camera.test.tsx`.

**Contratti funzionali da preservare:**
- `ElevationProfile → App.routeHoverIndex → AlpineAtlasMap.hoverPoint → route-hover`:
  il punto evidenziato nel grafico compare nello stesso indice GPS sulla
  mappa del permalink; la direzione inversa passa da `onRouteHover`.
- La fonte del punto vicino è `src/lib/routeHover.ts`, lo stesso modulo
  usato dalla mappa di esplorazione. Il marker è `addRouteHoverLayer`
  in `src/map/layers.ts`.
- Nessun `max-width` sulla ricerca dentro `SiteHeader`: il massimo
  editoriale della ricerca home non deve ereditarsi nelle schede.
- La griglia editoriale/mappa e il selettore contestuale sono stabilizzati;
  successive modifiche estetiche solo per bug riproducibili e con test.
- Future attività: definire provenienza, schema, deduplica, relazioni
  fra luoghi/percorsi e arricchimenti, quindi il sistema di importazione,
  preservando interfaccia e URL canonici.

Questo congelamento non riguarda bug funzionali, sicurezza, accessibilità
o regressioni: vanno sempre corretti prima di importare nuovi contenuti.

## Refactoring architetturale del chrome e della navigazione (27/11/2026)

- La cascata storica presentava 114 regole concorrenti o ridondanti su
  SiteHeader, SiteFooter, wordmark e menu esplorazione. Sono state rimosse da
  design.css e sostituite da un solo modulo siteChrome.css, non accodate come override.
- Header e footer occupano la viewport; min-width:0, max-width:none e
  spaziatura interna solo dei figli. Nessun width:100vw che amplifichi la scrollbar.
- I componenti di navigazione interna non possono creare hash #id:
  il router SPA interpreta gia l'hash come rotta. Usare bottoni e scrollToDetailSection,
  che misura lo scroll-container e l'header sticky reali (anche l'overlay Venue).
- Per le icone comuni il componente FaIcon usa SVG di Font Awesome Free
  (Fonticons, Inc., CC BY 4.0, https://fontawesome.com/license/free).
  Le icone sono locali e indipendenti dai font/emoji di iOS e Android.
  Il marchio Cima Becco resta un SVG proprietario.
- Le schede seguono: sintesi, dati, contatti, territorio, itinerari,
  relazioni documentate, media, fonti. Non mostrare sezioni senza dati.
- I test statici in uiCssArchitecture.test.ts proteggono la proprieta
  degli stili del chrome; gli E2E misurano viewport, scroll e SVG.

Proprieta esclusiva: design.css non puo piu definire site-header,
site-footer, wordmark o cb-explore-menu; la griglia 42/58 resta
in cimaWorkspace.css. Le sezioni non modificano la larghezza dei main/aside.

## Workspace editoriale V1 — iterazione 1/4

`src/cimabecco-v1/theme/_editorial-workspace.scss`, caricato una sola volta da `theme.scss`, è il proprietario della presentazione della console, panoramica, catalogo, shell condivisa e navigazione I miei contenuti. Le palette account sono alias dei token esistenti in `_tokens.scss`, non una seconda palette. Rosa: accento per selezione/identità, non superficie o CTA ordinaria. Verde scuro per azioni primarie, superfici chiare, stati di errore semantici distinti.

I componenti React restano view; route e funzioni di lettura/scrittura restano in `src/lib`, le autorizzazioni server-side sono invarianti. Nessuna nuova voce di navigazione senza funzionalità reale, nessun contatore inventato. I componenti specifici di media, bacheche e moduli account mantengono le proprie responsabilità di layout: il loro consolidamento funzionale appartiene alle iterazioni successive. Non reintrodurre i cinque CSS sostituiti.

Accettazione: apertura della console come anonimo e come admin autorizzato, Panoramica → Riscatti/Incarichi/Contenuti/Media, gestione assegnata e Il mio Becco; controllare desktop/mobile, focus tastiera, contrasto di CTA e campi, nessuna perdita di stato o modifica di permessi. I test su account reale e il deploy sono distinti dal commit.

## CMS editoriale — iterazione 2/4

- Modello e gateway server: `src/lib/editorialCms.ts` (definizioni, adapter, RPC e controllo revisione attesa). I nuovi tipi/campi vengono esposti solo con un contratto backend e una proiezione pubblica verificati. La configurazione dei pannelli (contenuto, cronologia, proposte, foto e incarichi) vive nello stesso registro adapter, senza menu o permessi paralleli.
- Controller: `src/lib/useEditorialRevision.ts`, una sola bozza per scheda, cronologia, stato di caricamento, salvataggio/ripristino, scarto locale e lock condiviso con adozione/pubblicazione. Una risposta incerta non cancella la bozza. Nessun permesso è derivato dalla view.
- View: `EditorialFields.tsx` rende campi da definizioni esistenti, riusati dall'editor e dalle proposte; `EditorialRevisionHistory.tsx` presenta diff e conferma; `OrganizationEditorialCms.tsx` compone i pannelli esistenti (media, proposte, incarichi, pubblicazione). Un editor per tipo, non un nuovo CMS per categoria.
- Notizie: mantenere il motore Tiptap e il contratto JSON già approvati; disabilitare anche i comandi della toolbar durante operazioni pendenti. Le descrizioni Atlas restano testo semplice finché la relativa persistenza/renderizzazione strutturata non è verificata; non scrivere HTML in campi testuali.
- Recapiti: dipendenza aperta #416 (toggle OFF, da riallineare prima del merge). Non duplicare migrazioni, pubblicazione o flag; il form comune può ricevere la lista dei due campi e il controller deve continuare a usare la validazione dedicata al momento dell'integrazione.
- Il ramo 1–2 è un unico candidato non pubblicato. Il supporto effettivo resta CAI, palestre, rifugi e bivacchi secondo i gate esistenti, non tutte le entità Atlas. Media, riscatti, bacheca, revisioni e autorizzazioni già disponibili restano i rispettivi moduli; nessun upload universale o nuovo privilegio introdotto.

## Community e profili — iterazione 3/4

`src/lib/accountNavigation.ts` è il registro condiviso di navigazione personale e scrivania contenuti, senza nuovi hash/router. Le pagine mantengono le autorizzazioni esistenti. `_dossiers-and-profile.scss` assorbe la presentazione del diario e delle impostazioni account (eliminato accountDiary.css); il tema e i token restano unici.

Il profilo pubblico riusa `ProfileTemplate`, `DossierPageShell`, `ActivitySpotlight` e `AlpineAtlasMap`. L'anteprima lazy condivisa con il diario privato (sentieri) carica soltanto geometria Atlas pubblica dal tile del percorso selezionato, mai GPX privati o coordinate dell'utente. Il controller verifica slug, tipo, geometria e stato. Il click mantiene la mappa selezionata anche uscendo dalla lista; l'hover rimane transitorio. I preferiti non sono attività svolte. L'immagine identità è l'iniziale; non leggere avatar privati. Il default dei profili confermati resta quello della migrazione 20261130133545 (pubblico solo nickname/bio, decisioni pregresse immutate); le condivisioni ulteriori sono separate. Non sovrascrivere #401 (impostazioni e stato confermato) o #426 (titoli dei preferiti), da riallineare prima del collaudo.

Foto: estensione trasversale documentata in COMMUNITY_PHOTO_CONTRIBUTIONS.md, stessa Libreria Media con coda separata e stesso diario contributi. Preparazione locale e test delle regole in questo ramo; upload, Storage, RLS, proiezione e coda non sono ancora implementati/attivi. Nessun pulsante fittizio o simulazione di successo.

## Chiusura iterazione 4/4 — candidato di rilascio

Main riallineato senza sovrascrivere cambiamenti concorrenti. Correzione del test SCSS: lettura dei sorgenti reali in ambiente Node, non import raw trasformato da Vitest. Riuso selettivo dei moduli #401 (visibilità confermata) e #426 (titoli pubblici), senza importare branch storici o pipeline. Prima di aggiornare la lista preferiti pubblica la proiezione viene disabilitata; si riabilita soltanto dopo esito confermato del refresh. Nessuna nuova tabella o privilegio. Il merge richiede la CI esistente verde sul candidato, nessun bypass.

Foto community: preparazione e contratto presenti, servizio upload/moderazione non attivo; rinviare la pubblicazione delle foto a un pilota Storage/RLS separato, non aggiungere pulsanti privi di backend. GPX #432 e recapiti #416 non abilitati né assorbiti in questo candidato. Gamification avanzata rinviata, con piano in COMMUNITY_ENGAGEMENT_ROADMAP.md. Nessun punto inventato, nessuna classifica prestazionale.

## UX approvata — CMS e Il mio Becco

Le due preview HTML approvate sono il riferimento per i flussi (non un secondo tema). Navigazione per categoria nel CMS, tre sole destinazioni primarie nel profilo: Attività, Salvati, Contributi; statistiche dentro Attività, impostazioni nell'header, incarichi raggiungibili dai contributi e dal menu account. Moderazione spostata nella console protetta, non nel diario. Conservare tutti i deep link. UI basata su dati reali, nessuna statistica o azione simulata. I fogli proprietari sono _editorial-workspace.scss e _dossiers-and-profile.scss; modificare le regole originali, niente nuovo CSS o override di fine file.

Il primo lotto cambia i flussi senza modificare RLS, schema, importatori o pubblicazione dei dati. Le altre categorie e l'estensione delle scritture richiedono registry autorevole, validazione server, proiezione pubblica e collaudo; il pilota rifugi/bivacchi resta limitato fino a migrazione verificata. WYSIWYG Tiptap già usato per news: estrarre editor comune, conservare compatibilità testo, non salvare HTML in textarea. Foto, GPX, recapiti e relazioni editabili richiedono i contratti già documentati e il riallineamento dei rami esistenti. Non dichiarare completo il CMS solo perché la navigazione è disponibile.
