# Cima Becco — Dizionario dei metadati, dei contenuti e dei layout

**Versione:** 1.0 · **Data:** 27 novembre 2026 · **Stato:** specifica funzionale canonica per la progettazione futura, non inventario di dati già pubblicati.  
**Ambito:** montagne, outdoor a piedi, arrampicata, sci alpinismo e territorio alpino; Italia e aree confinanti.  
**Documenti collegati:** [Architettura UI](ARCHITECTURE.md), [fonti escursionistiche](FONTI_ESCURSIONISTICHE.md), [Bibbia Community, Profili e Social](COMMUNITY_PROFILI_E_SOCIAL.md), tassonomia sperimentale della PR #7 e audit delle fonti della PR #8.

> **Regola di progetto:** Cima Becco è un **atlante di conoscenza della montagna**, non un catalogo di tracce. Prima di disegnare una sezione UI bisogna definirne dati, relazioni, fonte, disponibilità e aggiornamento. Un solo motore di ricerca/mappa e un solo sistema visivo; le sezioni delle schede sono modulari.

## 0. Come leggere questa specifica

**Priorità dei campi**: **P0** = identità/sicurezza/struttura indispensabile; **P1** = informazioni caratteristiche per una scheda di qualità; **P2** = arricchimento distintivo. Non equivale a disponibilità del dato.  
**Collocazione UI**: **H** hero/titolo; **K** metriche rapide; **B** contenuti editoriali; **T** tabella/dati strutturati; **G** grafici; **M** mappa e relazioni; **V** media; **F** filtri; **C** pagina centralizzata **/fonti-e-crediti/**. Crediti e provenienza restano nel modello di ogni elemento, ma si presentano nella pagina centrale (decisione editoriale 27/11/2026).  
**Fonti**: **OSM**, **WD** Wikidata, **WC** Wikimedia Commons, **WP** Wikipedia/archivi, **CAI**, **SAT**, **ISTAT**, **DAIT**, **METEO** Open-Meteo/ARPA/Meteotrentino, **OB** OpenBeta, **OFF** sito/ente ufficiale, **USR** dato verificato da community.

I nomi tecnici proposti sono *chiavi canoniche*, non una migrazione già implementata. Ogni campo opzionale rimane assente se non verificato. **null ≠ 0 ≠ false ≠ dato non aggiornato**. Le grandezze numeriche hanno unità esplicite; le date includono contesto e, se necessario, fuso orario.

## 1. Contratto dati comune a tutte le schede

| Campo canonico | Significato / forma | Priorità | Layout |
|---|---|---|---|
| id | ID interno stabile, **non derivato dallo slug** | P0 | — |
| kind / subtype | Tipologia e sottotipo ontologico; es. municipio ≠ frazione, falesia ≠ settore, sentiero ≠ itinerario | P0 | F |
| name / displayName | Nome documentato, forma estesa per il titolo | P0 | H |
| aliases[] / localNames[] | Varianti italiane, tedesche, ladine, denominazioni storiche con lingua e fonte | P1 | H, ricerca |
| slug / slugAliases[] | URL parlante unico, storico alias e redirect/compatibilità legacy | P0 | SEO |
| shortSummary | Sommario documentato non generico, distinto da contenuti generati automaticamente | P1 | H |
| description / history | Testi editoriali in italiano; lingua originale e fonte archiviate per campo durante import/bonifica | P1/P2 | B |
| textSources[] | Riferimenti verificati a testi riutilizzati con autore collettivo/individuale, URL originale, licenza, lingua, data, QID/ID sorgente e distinzione estratto vs testo editoriale originale; vietata attribuzione per sola omonimia | P1 | B, C |
| geo.point / geo.area | Latitudine, longitudine, eventuale poligono, precisione e metodo | P0 per POI | M |
| elevationM / elevationMethod | Quota, fonte, datum/precisione quando nota; DEM = stima | P1 | K |
| administrativeHierarchy | Stato, regione/provincia, comune e ID ufficiale ove pertinente | P1 | B, F |
| sourceIds{} | OSM, Wikidata, ISTAT, CAI/SAT, GeoNames, OpenBeta, identificativi fornitori | P0 per import | C |
| facts{} | Fatti tipizzati con valore, unità, provenienza, data/validità e confidenza | P0 | K, B, T |
| relations[] | Collegamenti semanticamente tipizzati a entità note | P1 | M, B |
| media[] | Immagini, logo/stemma, foto storiche, video e topo con singola licenza | P1/P2 | H, V |
| weatherRef / climateRef | Serie temporali/meteo separati dalla scheda statica | P2 | G |
| restrictions[] / alerts[] | Limitazioni con territorio/elemento interessato, fonte, validità, ultimo controllo | P0 se presenti | H, B |
| editorialStatus / quality | raw, linked, enriched, reviewed; indicatori di dati insufficienti/confitti | P0 | SEO, interno |
| checkedAt / updatedAt | Ultima verifica del fatto e ultima generazione della scheda | P1 | C |

### 1.1 Struttura minima di ogni fatto

Ogni informazione non banale deve poter conservare: **value, unit, sourceId, sourceUrl, licence, retrievedAt, sourceUpdatedAt, validFrom, validUntil, method (reported/derived/estimated), confidence, notes, rawValue**. Per dati contestati o diversi fra fonti, mantenere **factsAlternatives[]** e spiegazione della scelta editoriale; mai cancellare l'origine.

Le informazioni operative (sindaco, gestore, apertura, prezzo, webcam, chiusure, meteo, ancoraggi segnalati) richiedono timestamp, validità e livello di conferma. Valori sentinella come **-1** vanno normalizzati a null quando significano sconosciuto.

### 1.2 Relazioni semantiche condivise

Tipi richiesti: **located_in, part_of, contains, near (con straightLineKm e metodo), starts_at, ends_at, passes_near, passes_through, ascends_to, accessible_from (solo verificato), managed_by, owned_by, founded_by, first_ascended_by, opened_by, overlaps, alternative_to, stage_of, previous_stage, next_stage, served_by, recorded_by, restricted_by**.

**Estensione tipizzata persone 28/11/2026**: `born_in` / `birthplace_of` (Wikidata P19, solo luogo esatto); `resided_in` / `historical_residence_of` (P551, per profili storici/deceduti); `worked_in` / `workplace_of` (P937, attività attestata). Sono legami biografici, **non** prima ascensione, fondazione, intitolazione o appartenenza provinciale: queste relazioni necessitano di una fonte specifica. Conservare QID persona, identificativo comune ISTAT-QID già riconciliato, ruolo P106, URL, timestamp e gate G1; una persona G1 non diventa pagina SEO prima di una scheda biografica G2. Per i viventi evitare dati di residenza privata o contatti personali.

**Due invarianti**: prossimità geografica **non** prova attraversamento o raggiungibilità; il collegamento di un luogo a una persona **non** si deduce dalla sola appartenenza provinciale.

### 1.3 SEO e permalink

**Sitemap Atlas (02/12/2026):** `scripts/build_atlas_sitemaps.mjs` riusa l’allowlist del publisher SEO e verifica l’HTML finale: canonical assoluto univoco, documento reale, nessun `noindex`/redirect. Indice primario `/sitemap-index.xml` con shard tematici root-level; `/sitemap.xml` resta compatibilità transitoria dei workflow esistenti. Nessuna data `lastmod` sintetica. Il catalogo navigabile `/catalogo/` rende raggiungibili tutte le schede ammesse con paginazione e link HTML esistenti nei dossier, senza inventare legami geografici o duplicare le entità. Le nuove famiglie entrano solo quando i loro gate canonici le autorizzano; G0/G1 non promossi. Dettagli, metriche e piano in [SEO_ATLAS.md](SEO_ATLAS.md).

Title e meta description si basano su fatti specifici; schema.org selezionato secondo tipologia solo con contenuto verificato; canonical, hreflang dove presente, alt fotografici e breadcrumb. **Un URL stabile per entità**; gli ID delle sorgenti non sono rivolti al pubblico. Non cambiare gli URL live senza gestione degli alias e dei redirect. Il contenuto scarso o solo template resta **noindex,follow**, ma accessibile via mappa. Le migrazioni rispetto agli URL oggi in uso sono un progetto SEO separato.

### 1.4 Sistema unico di layout

Conservare il contratto di [ARCHITECTURE.md](ARCHITECTURE.md): dettaglio desktop **42% contenuti / 58% mappa**, senza larghezze globali arbitrarie; mobile con sezioni full-width. Gli stessi componenti **DetailLayout, DetailMetrics, DetailFacts, media gallery, weather charts, RelatedEntities, CreditsAccordion** ricevono adapter diversi secondo kind. Mappa e ricerca condivise, filtri faccettati per categoria. Non riprodurre header, navbar, map engine o CSS strutturali per ogni tipologia.

**Ordine modulare**: hero verificata + titolo → metriche essenziali → contenuto descrittivo → blocco specialistico primario → informazioni operative/servizi → storia e approfondimenti → media/grafici → entità vicine/collegate. Le attribuzioni si consultano nella pagina centrale, non nel dossier. Un alert effettivo e datato è visibile in alto senza essere nascosto nei moduli.

**Gestione coerente della camera cartografica (30/11/2026).** Tutte le mappe
di dettaglio e indice distinguono evidenziazione, selezione e navigazione.
Hover su schede, tracce, settori, punti e profili altimetrici è un effetto
solo visuale: non deve innescare `fitBounds` o azzerare pan/zoom manuali.
Il cambio di entità geografica può centrare la vista mantenendo lo zoom
impostato; un controllo comune «Inquadra» ripristina volontariamente
l'estensione. Gli overlay grezzi G0 non provocano reframe nazionale quando
vengono semplicemente mostrati e non assumono lo stato di tracce verificate.

**Contratto cartografico CimaBecco V1 (1/12/2026, integrazione PR #251 senza portare CSS legacy).** Il renderer unico è **MapLibre**: OpenFreeMap/OpenTopoMap forniscono la base senza credenziali obbligatorie; quando esiste un token Mapbox **pubblico** `pk.` i tileset ufficiali Terrain v2 possono aggiungere curve di livello con quota `ele` in metri e Terrain-DEM può fornire rilievo 3D opzionale. Una quota nella cartografia non è automaticamente un fatto `elevationM` della scheda e non modifica il modello dei dati. Le attribuzioni e licenze dei fornitori restano disponibili nel controllo cartografico e nella pagina centrale dei crediti. Nessuna chiave segreta nel client.

Gli **indici** (rifugi, bivacchi, paesi, falesie e, con i rispettivi adapter, sentieri/cime/ferrate) restano **2D, con nord in alto** nella variante CimaBecco V1, filtri nel rail e camera persistente durante hover e ricerca. Per le **schede geografiche verificate** il 3D è opzionale e revocabile tramite comando 2D; la prospettiva preferita può essere scelta mediante campionamento DEM soltanto quando disponibile e non è una garanzia di linea di vista o accessibilità. La **home** può mostrare una mappa 3D editoriale e tracce GPX originali: il primo click su punto/traccia documentato apre una preview con link canonico verificato, mai un collegamento dedotto per somiglianza. In assenza di token, DEM, foto, WebGL o coordinate documentate valgono fallback dichiarati, **non** pin/curve/quote sintetici. Decisione vincolante del titolare (1/12/2026, successiva al canary): **CimaBecco V1 è l’unico tema runtime**; classic e Terra Forma restano esclusivamente nella storia Git. Le demo approvate sono il riferimento visivo, senza reinterpretazioni. I precedenti parametri `design` non cambiano la presentazione. Il rollback è un revert mirato di release, non un secondo tema. Il contratto dettagliato dei componenti è in `docs/design/cimabecco-v1/SPECIFICA_UI.md`.

### 1.5 Politica unificata di fonti e crediti (decisione editoriale vincolante)

L'attribuzione visibile di **dati, immagini, testi e fotografie** è in una pagina dedicata, `/fonti-e-crediti/`, raggiungibile nel menu/footer e indicizzata. Non inserire crediti fotografici, nomi di autori, licenze, collegamenti alla singola fonte o accordion di crediti all'interno del dossier di ogni luogo. Fanno eccezione i collegamenti **operativi indispensabili** a fonti ufficiali di avvisi/chiusure/restrizioni, il cui contenuto deve essere immediatamente verificabile per ragioni di sicurezza.

La centralizzazione riguarda **soltanto la visualizzazione**, non la conservazione: i campi `facts{}`, `factsAlternatives[]`, `media[]`, `textSources[]`, `geo`, `relations[]` e `sourceIds{}` devono **continuare a contenere fonte, URL, autore, licenza, validità, timestamp, metodo e identità originali**. L'indice pubblico `credits-v1.json` è derivato dagli stessi dati pubblicati, non una seconda verità o una tabella compilata a mano. I contenuti provenienti da CAI conservano gli identificativi ufficiali e il riuso dichiarato dall'utente titolare del progetto; non servono verifiche ripetute sui permessi CAI.

Per le fotografie, la pagina attribuisce ogni media visibile alla sua **scheda concreta**, con autore/licenza/URL originali, filtri di ricerca e limite di caricamento iniziale. Eventuali casi con metadati incompleti vanno revisionati, non mascherati. Per i testi ripresi da Wikipedia, la verifica del QID della voce e la conservazione della licenza CC BY-SA sono indispensabili; un estratto attribuito resta distinto da una sintesi originale e non può sostituire dati demografici ISTAT datati.

---

## 2. Comuni — scheda amministrativa e territoriale

**Identità**: municipalityCodeISTAT (P0, C), name/aliases, provincia/regione/stato, toponimi ladini/tedeschi, confine amministrativo (P1, M).

| Metadati | Priorità | Fonte preferita | UI |
|---|---|---|---|
| quotaCentroM, superficieKm2, coordinateCentro | P1 | ISTAT/geoportale, OSM, DEM dichiarato | K, M |
| popolazione, populationReferenceDate, residenti per età/sesso se disponibili | P1 | **ISTAT ufficiale**, anno obbligatorio | K, G |
| sindacoNome, mandatoInizio/Fine, carica, ultima verifica | P1 | **DAIT**, comune identificato per codice | B, T |
| stemma, logo istituzionale, sede e sito del municipio | P1 | Comune, WC con diritti | H, V |
| frazioni[] / località[] / municipalRelations[] | P1 | ISTAT, OSM, WD | M, B |
| etimologia, prime attestazioni, storia sintetica, tradizioni legate alla montagna | P1 | Archivi locali, WP documentata, siti comunali, ICCD | B |
| patrimonio naturale/culturale, musei e monumenti | P1 | ICCD, OSM, siti ufficiali | B, M |
| alpinisti/guide e personalità montane nate o vissute qui | P2 | WD + riscontri CAI/biografie | B, M |
| connectedPeople[] / relations[] persone | P2 | WD P19/P937/P551 + P106, verifica diretta del QID; futuro riscontro biografico CAI/archivi | B, M |
| temperature e precipitazioni medie mensili, neve caduta vs manto | P1/P2 | METEO con periodo e quota modello | G |
| currentWeather, forecastHourly/daily, stazioni, webcam | P1/P2 | METEO, portali autorizzati | H, G, V |
| cime, rifugi, falesie, palestre, laghi, passi, impianti e sentieri vicini | P1 | Motore relazioni territoriali | M, B |
| galleria recente e archivio fotografico storico con data scatto | P2 | WC, Europeana, archivi locali | V |
| accessi stradali, trasporto, parcheggi, servizi utili | P2 | OSM, GTFS, operatori | B, M |

**Layout**: hero con foto geograficamente verificata e stemma; KPI quota/popolazione/territorio; blocchi **Il paese**, **Storia e toponimi**, **Vivere la montagna**, **Meteo e clima** (grafici con assi e unità), **Luoghi da scoprire**, **Fotografie ieri/oggi**, **Amministrazione**. **Sindaco e popolazione non si ereditano alle frazioni**.

**Stemmi e simboli (importatore 28/11/2026):** il comune è identificato prima con codice ISTAT e Wikidata `P635`; `P94` è **stemma** e `P154` è **logo istituzionale**, non sono sinonimi. Acquisire anche lo stemma nelle immagini della **voce Wikipedia italiana col medesimo QID**, se il nome completo del Comune è esplicito nel titolo del file e il riferimento è araldico; in ulteriore fallback usare una ricerca Commons con conferma incrociata di **nome esatto nel titolo e descrizione araldica del Comune**, senza accettare template o stemmi di territori omonimi. Verificare ciascun file su Commons (autore, licenza, URL). Per SVG originali il frontend usa **solo la miniatura raster** fornita da Commons; non mostra SVG remoti grezzi. Conservare sempre la fonte verificata e la distinzione `symbolType=coat_of_arms|institutional_logo`.

**Fotografie storiche:** due modalità automatiche ammesse, entrambe con licenza/autore Commons verificati e data storica **documentata** (creazione `P571` MediaInfo oppure `DateTimeOriginal`, non la data di upload): (a) `P180` MediaInfo = esatto QID del Comune; (b) file citato dalla pagina Wikipedia italiana con **QID confermato** e **nome completo del Comune nel titolo dell'immagine**. Salvare `capturedAt` con precisione disponibile, `historicalDateMethod`, `subjectMethod` e originale Commons, distinguendo `historical_photo` da fotografia contemporanea. Per questa prima fase la classificazione cronologica conservativa è antecedente al 1975; file ambigui o privi di data rimangono da revisionare, senza età simulata. Archivi comunali, Europeana, ICCD e biblioteche fotografiche locali sono fonti candidate aggiuntive, ma richiedono **licenze e collegamenti oggetto–Comune verificati** prima della promozione G2. Nessuna pagina deve presentare una foto generica delle Dolomiti come immagine storica del centro comunale.

**Avanzamento importazioni:** si parte dall'archivio ISTAT/DAIT nazionale, con pubblicazione delle sole schede che raggiungono G2; G0/G1 non diventano pagine indicizzate. Il cursore `municipality-import-progress-v1.json` registra i Comuni già tentati e il loro stato dopo ogni esecuzione riuscita, per dare precedenza ai **nuovi Comuni** e ritentare più tardi quelli incompleti; il refresh degli G2 viene distribuito su più lotti, senza arrestare la crescita. I candidati storici si scandiscono a rotazione. I grafici di copertura distinguono **numero nazionale ISTAT**, **Comuni effettivamente tentati**, **G2 pubblicati**, **stemmi verificati** e **foto storiche con data**. Le informazioni non presenti nei dataset non vengono inventate.


## 3. Frazioni, borghi, abitati e località

| Metadati | Priorità | Fonte | UI |
|---|---|---|---|
| kindDettagliato: frazione, centro abitato, nucleo, località, toponimo | P0 | ISTAT località, OSM, WD | H, F |
| parentMunicipalityId, parentMunicipalityName | P0/P1 | ISTAT/OSM/WD riconciliati | B, M |
| coordinate, quota e tipo di stima, varianti linguistiche | P1 | OSM, WD, DEM | K, H |
| residentiLocale + anno + perimetro *solo se esistono dati subcomunali* | P2 | Censimento località ISTAT | K |
| storia, etimologia, caratteristiche e ruolo nel territorio | P1 | Archivi locali e fonti documentali | B |
| servizi, parcheggi, fermate, accesso ai sentieri | P1 | OSM/operatori | M, B |
| meteo, clima, immagini, webcam, POI vicini, rifugi e cime | P1/P2 | METEO, WC, OSM | G, V, M |
| personaggi montani collegati specificamente alla località | P2 | WD/CAI/biografie | B |

**Layout**: stessa scheda locale del comune ma senza sezione sindaco proprio; riportare la dicitura **«Frazione/località del comune di …»**. Per omonimi usare slug con disambiguazione territoriale, non ID OSM.

**Applicazione operativa località 2021 (28/11/2026, blocco 4).** La fonte ISTAT ufficiale *Basi territoriali e variabili censuarie 2021* distingue il repertorio regionale `LOC_Rxx_21.csv` (codici e sottotipo) dal prodotto nazionale *Località puntuali 2021* (`LocalitaPuntuali_21.zip`, `Localita_2021_Point.dbf`, shapefile e `.prj`). Quest’ultimo registra `LOC_ID`, `PRO_COM`, `LOC`, `TIPO_LOC`, `NOME`, `POINT_X`, `POINT_Y`, quota `ALTITUDINE` e indicatori `POP21` residenti, `FAM21` famiglie, `ABI21` abitazioni, `EDI21` edifici. **EPSG:32632** è il CRS di origine dichiarato; in archivio web il punto è trasformato in EPSG:4326 con metodo, data e fonte registrati. Non interpretare X/Y UTM come latitudine/longitudine.

**Gate di identità:** `LOC_ID = PRO_COM + LOC` (con riempimento zeri esplicito), coerenza di `TIPO_LOC` e nome completo normalizzato; in caso di contrasto non attribuire coordinate o dati demografici. Il codice e la gerarchia fanno riferimento al 2021; non dichiarare equivalenza amministrativa contemporanea quando un Comune è stato fuso o rinominato. `TIPO_LOC` 1 e 2 sono centro e nucleo abitato; 3 e 4 non diventano automaticamente schede di borgo. L'attributo `CENTRO_CL` non dimostra lo status giuridico di frazione. Conservare i quattro conteggi ISTAT con anno e perimetro di località, distinguendo `0` da assenza del dato e impedendo l'eredità dal Comune.

**Reconciliazione OSM/Wikidata:** il nome comune e la vicinanza sono indizi, non prova. Un collegamento fra località puntuale ISTAT e OSM richiede QID univoco, nome, coordinate congruenti e una relazione amministrativa esplicita (`P131`) verificata contro il Comune; i conflitti restano indipendenti e in revisione. Per pubblicare un dossier G2 iniziale sono inoltre necessari testo della pagina Wikipedia con medesimo QID, immagine Commons `P18` con soggetto/diritti/autore verificati e quote, popolazione e relazione solo dove realmente disponibili. Le persone sono collegate alla località specifica unicamente mediante claim biografici diretti. Le fotografie storiche seguono le verifiche `P180`/P571/DateTimeOriginal della sezione 2; gli stemmi dei Comuni non si ereditano agli abitati. Il corpo del dossier non mostra i crediti, che rimangono per-oggetto in `/fonti-e-crediti/`.

## 4. Cime, montagne e gruppi montuosi

| Metadati | Priorità | Fonti | UI |
|---|---|---|---|
| tipo: cima/sottocima/massiccio/gruppo/cresta | P0 | GeoNames, OSM, WD | H, F |
| elevazioneM, prominenzaM, quota fonte, coordinate o area | P1 | GeoNames, OSM, DEM, cataloghi | K, M |
| gruppo, catena, regione, confini, cime secondarie | P1 | WD, OSM, archivi | B, M |
| etimologia, nomi locali, storia, prime ascensioni documentate | P1 | CAI/biografie/archivi, WD | B |
| primi salitori/anno, vie classiche, pareti, difficoltà originali | P2 | Guide autorizzate, CAI | B |
| sentieri di accesso, vie ferrate, multipitch, rifugi, forcelle | P1 | Catasto rete/relazioni | M, B |
| geologia/litologia, protezione ambientale e limitazioni | P2 | Geoportali, enti parco | B |
| quota del punto meteo vicino, vento, previsione e webcam | P1/P2 | METEO; quota dichiarata | G, V |
| panorami e fotografie georeferenziate, punti di osservazione | P1/P2 | WC e media verificati | V, M |

**Layout**: hero cima → quota/gruppo, descrizione, storia alpinistica, **Come raggiungerla** (solo collegamenti confermati), vie/ferrate, rifugi, meteo in quota, immagini e mappa.

**Contratto operativo cime GeoNames G2 (28/11/2026).** L'archivio grezzo già esistente in `public/data/peaks` resta la sorgente di geometria e dell'identificativo GeoNames; la corrispondenza Wikidata usa esclusivamente la proprietà `P1566` uguale all'ID e coordinate `P625` congruenti (soglia della verifica puntuale documentata). La quota GeoNames `s` (riportata) e `d` (stimata) conserva il metodo; `P2044` Wikidata è un fatto separato `wikidataElevationReportedM`, con unità verificata, **mai** una sostituzione silenziosa. In caso di differenza sostanziale, l'entità resta in revisione. Gruppi montuosi senza perimetro verificato e toponimi omonimi non si pubblicano come G2. Gli archi `near` restano distanze rettilinee, non dimostrano una via di accesso.

**Gate editoriale cime G2 e URL.** Prima dell'indicizzazione servono: ID GeoNames-QID uno a uno, fotografie `P18` della stessa entità con metadati di licenza/autore su Commons, testo enciclopedico della stessa voce con QID `pageprops` verificato, quota con metodo, testo non generico, nessun conflitto di ID o slug. Le informazioni di prima ascensione, vie e accessibilità richiedono una fonte qualificata propria. Il permalink editoriale è `/cime/<slug>/`, con vecchio `/place/gn<ID>-<tile>/` preservato come alias noindex/redirect; l'app conserva il `gn...` come identità tecnica dei pin e dei preferiti. Crediti esclusivamente nel registro centrale `/fonti-e-crediti/`.



## 5. Passi, forcelle, valichi, valli, laghi, cascate, sorgenti, panorami

**Identità**: kind/subtype, nome e varianti, coordinate, quota/estensione, gruppo/valle/comune, accessibilità, ente e aree protette.  
**Campi specifici**:
- **Passo/forcella**: quota, valichi collegati, segnavia, rifugi e itinerari di attraversamento, apertura stradale solo se pertinente, divieti (P1).
- **Valle**: sviluppo ed estensione se documentati, torrente, comuni attraversati, accessi, sentieri, caratteristiche geologiche (P2).
- **Lago**: tipo naturale/artificiale, superficie/profondità se documentate, quota, lago balneabile **solo con fonte**, sentieri di accesso, eventuali interdizioni (P1/P2).
- **Cascata**: salto e regime stagionale *se noto*, belvedere, accessi, restrizioni (P2).
- **Sorgente/fontana**: tipo (spring, drinking_water), coordinate, eventuale potabilità **solo esplicitamente segnalata**, disponibilità stagionale, ultimo controllo (P0 se dichiarata).
- **Punto panoramico**: posizione, orientamento, cime visibili quando calcolate con metodo, accessibilità, foto (P1).
- **Memoriale/luogo storico**: epoca, dedica, storia, fonte, fotografie, preservazione e regole (P1).

**Layout**: hero → pochi KPI appropriati → spiegazione → accesso → natura/storia → dintorni → media; niente campi vuoti o meteo identico duplicato senza necessità.

**Importazione elementi naturali — requisiti operativi (28/11/2026).** Una singola categoria canonica `natural_feature` distingue `mountain_pass`, `saddle`, `lake`, `reservoir`, `valley`, `waterfall`, `viewpoint`, con identificativo stabile indipendente dal nome/slug. **Lago e invaso artificiale non sono sinonimi**, quota assoluta `elevationM` e salto di cascata `waterfallDropM` non sono la stessa misura; un punto rappresentativo estratto dal centro di una way/relation **non** è un poligono lacustre, una riva, una valle delimitata o un accesso. Quote DEM vanno etichettate come stime e mantenute separate dalle quote dichiarate. Per i passi l'apertura, la transitabilità e il collegamento ai sentieri richiedono una fonte appropriata e datata; nessuna apertura viene dedotta dal solo tag di localizzazione.

**Proprietà della fonte e riconciliazione.** Gli elementi OSM usano `sourceIds.osm` con `node/way/relation`; GeoNames usa `sourceIds.geonames`, feature class/codice e origine CC BY 4.0. Identità OSM e GeoNames sono **dataset indipendenti** finché Wikidata e coordinate non confermano il crosswalk; distanza/nome non bastano. `natural=spring`, fontane e rubinetti rimangono nella pipeline `import_alpine_water.py` e in `alpine-water.json`: non creare duplicati di sorgenti nella pipeline di feature naturali, né qualificare l'acqua potabile per sola presenza. I collegamenti `near` sono distanze in linea d'aria, non `accessible_from`. I raw del pilota restano in staging G0/G1 e **noindex**; solo identità verificata, contenuto specifico, media con fonte/licenza e QA consentono future schede G2.

**Gate di riconciliazione ed audit quote dei valichi (28/11/2026).** Una crosswalk GeoNames–Wikidata richiede una corrispondenza biunivoca `wdt:P1566` con l'ID GeoNames e coordinate `P625` nel limite di compatibilità della sottotipologia; una seconda lettura dei claim deve confermare tali condizioni prima di qualsiasi output G2. Un OSM con tag `wikidata=Q...` è comunque un candidato finché QID, tipologia e coordinate non sono stati verificati separatamente; il collegamento finale conserva entrambi gli ID senza forzare la geometria OSM sul punto GeoNames. Estratti Wikipedia solo se la voce dichiara lo stesso QID attraverso `pageprops.wikibase_item`, immagini Commons per soggetto tramite `P18` e per file con autore/licenza, didascalia descrittiva fedele al file fotografico. **Divergenze nella quota `m s.l.m.` descritta nel testo originale** si conservano come `factsAlternatives[]` e non sovrascrivono la quota GeoNames né quella Wikidata; sui valichi una differenza oltre 45 m è criterio di revisione, non dato da mediare. Ciò non rappresenta una misura ufficiale né una conferma di transitabilità. Per laghi e valli senza perimetro/aree certi, il profilo informativo può arricchirsi restando G1 e noindex. 

**Permalink e UI dei passi G2 (contratto implementato il 28/11/2026).** La pagina canonica `/passi/<slug>/` è ammessa solo per i valichi `natural_feature` di sottotipo `mountain_pass` o `saddle` che superano **tutti** i gate precedenti (ID GeoNames e QID verificato, fatto di quota con unità e metodo, foto P18 Commons con soggetto/autore/licenza, voce Wikipedia italiana con QID, assenza di conflitto sulle quote, slug stabile e controlli pre-release). `/passi/` è la lista dei soli G2 pubblicati. Il componente di dettaglio deve riutilizzare `DetailLayout`, lo stesso `AlpineAtlasMap`, la navigazione comune, i sentieri GPX e il catalogo acqua senza nuove pipeline concorrenti; tutti i fatti che riguardano percorribilità, valico stradale, accesso o apertura richiedono una fonte autonoma e non si deducono dalla prossimità. La pagina centrale `/fonti-e-crediti/` resta proprietaria dell'attribuzione delle immagini e degli estratti (non replicare la licenza come badge invasivo); una didascalia Commons deve restare fedele all'immagine effettivamente mostrata. Il publisher rifiuta merge con ID, QID, slug o prove divergenti; lo scheduler quotidiano non deve sostituire dossier G2 validi con profili meno completi. La pubblicazione dei passi **non** autorizza automaticamente l'indicizzazione di laghi, valli o altri sottotipi.



**Gate editoriale G2 dei laghi e invasi — 28/11/2026.** Un lago può avere permalink canonico `/laghi/<slug>/` e scheda nel menu soltanto se supera congiuntamente la verifica di **identità** (GeoNames P1566/P625, ID OSM esatto, QID verificato), **geometria** (MultiPolygon valido con anelli outer/inner, rappresentante GeoNames dentro superficie d'acqua al netto delle isole, `geo.areaSourceUrl` corrispondente allo stesso ID OSM), **metadati** (quota GeoNames con metodo, superficie `osmMappedWaterSurfaceKm2` dichiarata esclusivamente derivata dal perimetro OSM con ODbL, nome e categoria omogenei), **editoriale** (foto Commons P18 e testo itwiki della stessa entità/QID con autore, licenza e originali) e **quality gate** (nessun conflitto, slug unico e commit atomico senza sovrascritture). La fonte acqua potabile resta il catalogo indipendente delle sorgenti/fontanelle; nessuna scheda lacustre inventa balneabilità, riva accessibile, divieti, pesca, proprietà o quote ufficiali. In frontend usare `DetailLayout`, `DetailMetrics`, `AlpineAtlasMap` esistente con layer fill/outline da poligono reale, ricerca comune e relazioni `near` non operative; la provenienza di testo e immagini viene visualizzata soltanto in `/fonti-e-crediti/`. Distinguere una modifica giornaliera di Wikimedia da un aggiornamento della geometria: il **snapshot G1 del perimetro è versionato fuori da `public/`** e non deve richiedere una query Overpass giornaliera; le nuove geometrie ufficiali WFS hanno un adapter indipendente, con ID e precisione propri, prima di confronti o eventuali migrazioni.

**Schede di lago identificato G1 con coordinate puntuali (28/11/2026, fase di completamento).** La mancanza di un poligono OSM/WFS **non impedisce** di presentare un lago già identificato con QID e GeoNames, purché la mappa mostri il **solo punto originale**, non una riva, un centroide inventato o un accesso. Le identità G1 derivano esclusivamente da `GeoNames H.LK` con crosswalk biunivoco `Wikidata P1566/P625` e distanza entro il gate registrato: 13 identità verificate nel campione del 28/11, di cui sei con perimetro OSM riconciliato, sette ancora puntuali e due già promosse a G2. Pubblicare le altre **11 schede documentali G1 non indicizzate** sotto `/laghi/identificati/<slug-parlante>/`, non sotto il permalink G2 `/laghi/<slug>/`; escludere dinamicamente ogni QID e GeoNames ID che acquisisca un dossier canonico. G1 non entra in sitemap e conserva uno schema.org `WebPage` prudente. Ogni quota mantiene la distinzione `reported/estimated`; la superficie OSM compare **solo** se esiste un perimetro verificato, mai ricavata da coordinate puntuali. **Media di G1:** riusare `enrich_natural_wikimedia_v1.py` per Wikidata `P18` dopo la verifica dell'esatto QID, Wikimedia Commons con soggetto/autore/licenza/URL di file, Wikipedia con `pageprops.wikibase_item` dello stesso QID; un toponimo o geotag simile non basta. Quando la fonte non verifica la fotografia, mostrare una grafica non fotografica, non un'immagine generica. Conservare integrali riferimenti e licenze nei fatti/`media[]`/`textSources[]` e nell'attuale registro dei crediti; **non costruire ora accordion di crediti nelle singole schede** (richiesta del titolare, realizzazione differita). Staging GN e MediaWiki originali vanno versionati in `data/snapshots/` alla prima integrazione, poi aggiornati per fonte senza reinterrogare quotidianamente Overpass né retrocedere un QID per un errore temporaneo di Wikimedia. Le 11 schede G1 non si sommano ai 331 preview G0 per stimare il numero di laghi fisicamente distinti: le sovrapposizioni inter-fonte **restano indipendenti** fino a evidenza certa. Test offline, dati reali, browser mobile e SEO devono essere verdi prima di merge.

**Adapter WFS istituzionali indipendenti (pilota G0, 28/11/2026).** Il catalogo pubblico `p_bz:Hydrology:Lakes` della Provincia autonoma di Bolzano espone un servizio WFS e riporta licenza **CC0**; il dataset ARPAV `arpa_ve:idrografia_specchio_acqua` include laghi, lagune e specchi d'acqua naturali/artificiali, con licenza **CC BY 3.0** e scala **1:10.000** secondo RNDT. Sono **due sorgenti distinte**, non due denominazioni dello stesso dataset. L'adapter `scripts/import_official_lake_wfs_v1.py` interroga solo layer effettivamente presenti nelle rispettive `GetCapabilities`, con numero e area pilota limitati; serializza snapshot, hash, feature ID originario, CRS WGS84 esplicito, attributi fonte, poligoni con eventuali isole e area *derivata* con licenza per fatto. Il `feature.id` WFS è **provvisorio** finché non è verificata la stabilità del codice record; nome/centroide/sovrapposizione non attestano identità né sottotipo naturale/artificiale. I dati grezzi WFS restano G0 in `data/snapshots/`, non vengono uniti ai 58 perimetri OSM o alle sei identità GeoNames-QID già approvate, non alimentano il catalogo pubblico **G2** `public/data/atlas/natural-lakes-v1.json` e non generano URL individuali o voci nella sitemap. La pagina G2 richiede comunque l'intero gate originale. **Pilota GetFeature live verificato:** [GitHub Actions #46127602617](https://github.com/MatteoCurro/cima-becco/actions/runs/46127602617) ha interrogato i due WFS reali: **Bolzano 20 oggetti campionati, 17 contorni G0 validi e 3 respinti** per ripetizioni non consecutive di vertici; **ARPAV 20/20 contorni G0 validi**. Il WFS 2.0 di Bolzano usa nell'implementazione corrente il BBOX in ordine longitudine/latitudine; gli scarti restano in audit, non si ricostruiscono geometrie ambigue. L'unica normalizzazione ammessa è eliminare vertici consecutivi esattamente identici (segmenti di lunghezza zero), registrandone il metodo. **37 geometrie accettate in due campioni non equivalgono a 37 nuovi laghi identificati**: restano fonte G0, senza crosswalk, pagine SEO o aggiornamenti del catalogo pubblico. I feature ID istituzionali e la classificazione naturale/artificiale richiedono ancora un audit prima dell'integrazione nel grafo.

**Attributi WFS ufficiali e normalizzazione prudente (28/11/2026).** L'esame di due risposte WFS reali ripetute mostra che Bolzano espone `ID`, `CODE`, `NAME_IT`, `NAME_DE`, `MUNIC_IT/DE`, `BASIN`, `AREA` (m²), `AREA_GEOM` (m²), `VOLUME` (m³), `ELEVATION` (m), `WIDTH`/`LENGTH` (m), `DEPTH`/`MAX_DEPTH` (m, nel campione tutti null), e flag `BATHING`/`STATE_OWN` privi di semantica operativa sufficientemente documentata; ARPAV espone `nome`, `tipo` (`Lago`, `Invaso`, `Bacino artificiale` nel campione), `area_m2`, `hydroidspc` e `codtratvp`. Questi sono **valori rilevati e tipizzati**, non una garanzia di copertura totale né di aggiornamento futuro. Il normalizzatore conserva `officialAreaReportedM2`, `providerGeometryAreaReportedM2`, `officialVolumeReportedM3`, `officialElevationReportedM`, `officialWidthReportedM`, `officialLengthReportedM`, `officialDepthReportedM`, `officialMaxDepthReportedM` con unità, fonte, metodo, licenza e data; li tiene **distinti** da `osmMappedWaterSurfaceKm2` e dalla quota GeoNames. L'area derivata dalla geometria WFS rimane un altro fatto derivato e segnala soltanto discrepanze significative con il dato dichiarato. I nomi multilingui sono varianti **di fonte**, non diventano automaticamente alias canonici. La classificazione `tipo` ARPAV produce una *proposta G0 da revisionare*, mai un sottotipo accertato; `BATHING=1` **non significa balneabilità attuale o autorizzazione alla balneazione**. `Lakes.<ID>` di Bolzano e i `feature.id` ARPAV sono stati confrontati in due campioni consecutivi senza variazioni nei 20 record per sorgente, ma la stabilità di lungo periodo è **ancora da provare**. L'eventuale somiglianza del nome e l'intersezione tra bounding box OSM e WFS producono solo una **coda di revisione** con `identityVerified=false`, non un collegamento nel grafo o una scheda SEO; la riconciliazione richiede referenze indipendenti e univoche. I report e fatti G0 restano fuori `public/`.

**Proiezione cartografica del censimento G0 — restrizioni vincolanti (28/11/2026).** La definizione §30 (“G0 visibile solo in mappa/catalogo”) autorizza una **proiezione minima dei soli perimetri WFS ufficiali già validati** nel dataset autonomo `natural-lake-census-map-v1.json`, non la pubblicazione indiscriminata di dati grezzi né la promozione a entità canonica. L'importatore deve leggere unicamente snapshot regionali immutabili in `data/snapshots/` con licenza, ID e QA, validare nuovamente le geometrie, scartare rigorosamente quelle trattenute in revisione e conservare *solo* ID di fonte, nome/varianti di origine se presenti, poligono originale, classe di origine non riconciliata, area derivata e misure dichiarate con unità e fonte. **Vietati** per ogni record G0: ID canonico del lago, permalink **canonico G2**, `seoIndexable=true`, `same_as`, relazioni al grafo e dichiarazioni operative su accesso/potabilità/balneabilità. **Eccezione documentata su richiesta del titolare (28/11/2026):** è consentita una **scheda tecnica di censimento non indicizzata**, distinta dalle schede canoniche e collocata in `/laghi/censiti/<slug-descrittivo-disambiguato>/`, esclusivamente quando il record WFS ha (a) identificativo di fonte valido; (b) toponimo originale significativo e non segnaposto; (c) posizione verificabile da un contorno topologicamente valido **oppure** un punto esplicitamente dichiarato e georiferito da una fonte indipendente (mai centroide inventato); (d) almeno una misura o un attributo specifico documentato; (e) assenza di conflitti/collisioni nell'identità di fonte. Questa URL è una **anteprima documentale G0 e non un'identità G1 né un permalink canonico**, con `noindex,follow`, senza inclusione sitemap, senza relazioni di luogo dedotte; l'identificativo WFS non diventa la slug pubblica e la futura fusione G1/G2 richiede crosswalk verificato, eventuale redirect del vecchio preview e controllo di alias. Se il nome è «N.D.» o manca una posizione verificata, la voce resta solo nel catalogo/review; un poligono non valido non diventa perimetro mediante correzioni arbitrarie. `qualityGate=G0` e `canonicalSubtypeVerified=false` restano visibili; `tipo=Lago/Invaso/Bacino` ARPAV è un'etichetta della fonte, non una riconciliazione. È proibito inventare centroidi: l'inquadratura della mappa deriva dai vertici reali del contorno. Perimetri OSM G2 e WFS G0 possono apparire sovrapposti e **non devono essere fusi per nome o geometria**; i due livelli hanno stile/legenda e interazioni differenti: solo G2 è navigabile tramite il permalink canonico `/laghi/<slug>/`, mentre un G0 ammesso presenta esclusivamente una pagina di evidenza noindex `/laghi/censiti/<slug>/`. Il file derivato va versionato e ricreato dopo acquisizioni WFS con audit e smoke SEO, senza portare l'intero G0 grezzo in `public/`. Il numero mostrato deve chiamarsi **record cartografici di fonte**, mai numero di laghi fisici deduplicati; i record senza geometria sono *conteggi di QA*, non punti approssimati. L'informazione di licenza/provenienza entra nel registro centrale `/fonti-e-crediti/`. Questa eccezione di **sola visibilità cartografica G0** non modifica il gate editoriale G2 o l'identità G1.

**Geometrie lacustri e invasi: G1 vs G2 (contratto testato 28/11/2026).** Un lago `natural_feature/lake` e un invaso `natural_feature/reservoir` sono tipologie disgiunte: se OSM `water=reservoir` e GeoNames `LK` divergono, non scegliere automaticamente una delle due, non pubblicare il crosswalk, mantenere la differenza nella revisione. `geo.area` esiste soltanto se proviene da way chiusa o multipoligono OSM con ruoli `outer`/`inner`, anelli completi e privi di autointersezioni, isole escluse, coordinate WGS84, OSM ID e `sourceUrl` del perimetro. Nessun centroide `out center` viene trasformato in bordo, riva, posizione di ingresso o estensione del lago. `osmMappedWaterSurfaceKm2` è **una misura derivata** dal contorno mappato, con ODbL e metodo, non area catastale né ufficiale; eventuali valori dell'ente pubblico vanno in facts distinti. L'associazione del poligono all'entità GeoNames richiede QID verificato tramite P1566/P625 e `wikidata=Q...` sullo stesso elemento OSM (oppure `ref:geonames` esatto senza QID contrastante), sottotipo compatibile, assenza di omonimie/duplicazioni e punto GeoNames contenuto nella superficie dell'acqua **al netto delle isole**. Fuori poligono, etichette non coincidenti, geometrie parziali o eccessivamente complesse restano in audit; non forzare una correzione geometrica. Il fatto di essere vicino o sul contorno non autorizza a dichiarare balneabilità, potabilità, pesca, approdi, percorribilità della riva o accesso. Fonte ufficiale indipendente (WFS Bolzano, ARPAV Veneto, ecc.) richiede un secondo adapter e identità/scale/licenze verificate; non unirla per nome/coordinate approssimative. **G1/noindex finché mancano foto P18 di QID identico, narrativa validata e gate editoriale completo.**



---

## 6. Rifugi alpini

**Gerarchia**: struttura (entità fisica) → proprietà → gestione attuale → servizi / apertura temporale → sentieri di accesso. Il proprietario non coincide necessariamente col gestore.

| Metadati | Priorità | Fonti | UI |
|---|---|---|---|
| nome, varianti, tipo (rifugio gestito/non gestito), id CAI | P0 | CAI Unico Rifugi, SAT, OSM | H, C |
| quota, coordinate, località, gruppo, disponibilità accesso | P0/P1 | CAI, SAT, OSM | K, M |
| proprietario, **sezione CAI proprietaria e/o competente**, gestore e delegati distinti, validità per ruolo | P1 | CAI dettaglio, SAT, OFF | B, T |
| apertura: stagionale, invernale, giorni/orari, **data verifica** | P1 | OFF, SAT, CAI dettaglio | H, T |
| letti totali, letti invernali, camerate, rifugio invernale | P1 | CAI dettaglio, OFF | K, T |
| telefono, email, web, prenotazione/booking ufficiale | P1 | OFF, CAI, SAT | B |
| prezzi: pernottamento, mezza pensione, soci, stagionalità | P2 | OFF, validità datata | T |
| servizi acqua, pasti, corrente, Wi-Fi, docce, POS, cucina, animali, accessibilità | P1 | CAI fields[], OFF, OSM | B, F |
| storia, anno costruzione/inaugurazione, intitolazione | P2 | SAT, CAI, archivi | B |
| sentieri di partenza e accesso verificati, segnavia, tempi dichiarati | P1 | CAI/SAT/rete, OFF | M, B |
| tappe di trekking e cime vicine; rifugi alternativi | P1 | Grafo relazioni | M, B |
| foto attuali, storiche, logo solo autorizzato, webcam | P2 | CAI media, WC, OFF | H, V |
| meteo locale, neve prevista, modello/altitudine di riferimento | P1/P2 | METEO | G |

**Chiarimento CAI sui servizi (audit 27/11/2026):** il campo `acqua_in_rifugio_service` indica *disponibilità d'acqua dichiarata* (`waterAvailableReported`) e **non** ne certifica la potabilità (`drinkingWater`, solo con fonte esplicita). `camerate_superiore_4_posti_service` indica la presenza dichiarata di camerate con più di quattro posti (`largeDormitoriesAvailableReported`), **non** il loro numero né i letti totali. Entrambi sono fatti booleani con fonte, data e validità quando presenti; un valore assente resta sconosciuto. Gli ulteriori campi CAI su energia, certificazioni, servizi, accessi e requisiti gestionali restano candidati alla mappatura tipizzata: la mera presenza delle chiavi non implica contenuto pubblicabile o attendibile. I campi contrattuali, fiscali e i recapiti personali non si pubblicano tramite import automatico.

**Layout**: hero con foto autentica e nome/quota → **stato apertura datato** → posti letto/contatti/prenotazione → servizi → storia → **Come arrivare / sentieri / trekking che passano qui** → eventuale **sezione CAI proprietaria/competente** con collegamento a ID verificato → meteo, foto e webcam → crediti. La sezione non si deduce dal Comune, dalla quota o dal nome.

**Evidenza di copertura al 27/11/2026**: API CAI indica 764 strutture, 80 record d'elenco testati con nome/quota/coordinate. Il dettaglio offre fields[] con chiavi quali posti_totali_service, posti_letto_invernali_service, openingTime_contact, name_management_property, wifi_service, defibrillatore_service, media[]; **presenza della chiave non prova valore valorizzato né permesso di ripubblicazione**.

## 7. Bivacchi, ricoveri e capanne non gestite

| Metadati | Priorità | Fonte | UI |
|---|---|---|---|
| nome, kind: bivacco fisso, ricovero, capanna, emergenza | P0 | CAI/SAT, OSM, OFF | H |
| quota, posizione, accesso e difficoltà documentata | P1 | CAI/SAT, OSM | K, M |
| ente proprietario/manutentore, data ultimo controllo | P1 | OFF, CAI | B |
| posti disponibili, letti/cuccette, riparo invernale | P1 | OFF, CAI/OSM | K, T |
| dotazioni acqua, stufa, gas, energia, materassi, coperte, servizi | P1 | OFF, verifiche documentate | T |
| regole di uso, prenotazione, eventuali chiusure | P0 se presenti | gestore ufficiale | H, B |
| sentieri di accesso, traversate vicine, cime e tempi dichiarati | P1 | rete verificata | M, B |
| fotografie, stato apparente non certificato, storia e intitolazione | P2 | WC, CAI/archivi | V, B |

**Malga / casera / baita: interpretazione tipologica (28/11/2026).** La denominazione tradizionale indica il manufatto o l'uso d'alpeggio, **non** prova il diritto d'accesso, l'attività ricettiva o la disponibilità di posti letto. Analogamente, il tag OSM `tourism=alpine_hut` senza ulteriori verifiche non dimostra un rifugio escursionistico con pernottamento. Tenere distinti:
- **Rifugio**: funzione ricettiva attestata da ente CAI/SAT, sito ufficiale o evidenza specifica di pernottamento; anche i rifugi non custoditi possono esserlo.
- **Casera / malga a uso ricovero**: `alpine_casera_shelter` nella navigazione «Bivacchi e ricoveri», con capienza solo se documentata. *Malga Casera Campigàt* e *Malga Valbona* sono esempi con fonte territoriale puntuale, identità OSM stabile e redirect dagli URL storici.
- **Malga di ristoro / punto d'appoggio**: `support_point`; servizi alimentari stagionali, eventuale riparo d'emergenza e pernottamento **ordinario** sono informazioni indipendenti. *Malga Bosch Brusà* di Falcade va censita anche senza un OSM `alpine_hut`; ricovero soltanto d'emergenza dichiarato, nessuna apertura in tempo reale confermata.
- **Tipologia rurale non confermata**: `rural_type_unverified`, G0, `reviewRequired`, noindex, nessuna promessa di ricovero, ristorazione o pernottamento. L'esistenza del nome «Malga/Casera» senza prova della funzione non autorizza una riclassificazione definitiva. I rifugi CAI confermati non devono essere declassati dal nome.

**Import e relazioni:** Overpass acquisisce in revisione anche malghe censite come ristoranti, aziende ricettive agricole o fabbricati rurali (`amenity=restaurant/cafe`, `tourism=farmstay/attraction`, `building=cabin/farm_auxiliary`), senza generare automaticamente nuove schede G2. La coda `rural-classification-candidates-v1.json` conserva identità OSM, coordinate e tag in G0; un registro di evidenze ufficiali `alpine-structure-evidence-v1.json` conserva decisione, fonte, qualificazione, alternative e data. Deduplicare mediante ID OSM o fonte ufficiale sicura, mai per nome e prossimità soltanto. Se la tipologia cambia, conservare slug/ID e redirect dagli URL precedenti; non eliminare foto, collegamenti ai sentieri o fatti verificati.

**Layout**: informazioni operative e limiti prima della storia. Non indicare un bivacco come aperto/sicuro soltanto perché mappato.

---

## 8. Rete sentieristica: sentiero, tratto e infrastruttura

Il **sentiero** è l'elemento del **grafo fisico**; l'**itinerario** è una sequenza di segmenti. Relazione OSM hiking ≠ escursione ufficiale percorribile. Non sono richiesti nuovi GPX per l'arricchimento di schede SEO, ma la geometria resta necessaria alla verifica delle connessioni e al routing.

**Invariante futura community:** un GPX personale o una registrazione GPS dell'utente **non è** un tratto ufficiale, un nuovo itinerario Atlas o una prova automatica di percorrenza/sicurezza. I matching con i sentieri censiti saranno relazioni tipizzate in un **backend community separato**, senza mutare identificativi, facts, quality gate, dati degli importatori o permalink. Contratto completo: [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md), §§2–3.

**Pilot G0 rete fisica e scelta di priorità (28/11/2026).** Prima del completamento di valli/cascate/punti panoramici, realizzare la **rete sentieristica** e successivamente itinerari, Alte Vie e ferrate (sequenza nel Piano importatori). Non confondere i **12.647 tracciati da relazioni OSM** del `routes-manifest.json` al 28/11 con altrettanti tratti connessi di rete: il sistema legacy `import_osm_routes.py` / `harvest_routes.py` deve rimanere operativo e non va sovrascritto dal primo pilota. `route=hiking`, `route=foot` e `route=via_ferrata` sono **relazioni descrittive**; `highway=path/footway/track/steps` e `highway=via_ferrata` sono **way fisiche** con geometria e ID di nodo propri. `ref` sulla relation non si attribuisce implicitamente ad ogni way, né rende certificato CAI il tracciato.

**Topology gate:** un vertice di intersezione o una connessione tra tratte richiede lo **stesso ID nodo OSM** (oppure altra evidenza esplicita di grafo accuratamente documentata), **non** due coordinate simili a distanza inferiore a 12 m, l'incrocio grafico delle linee, un punto vicino alla cima o un riferimento allo stesso numero CAI. Conservare l'intera geometria, ID way/nodo, ruolo/ordine della relation, nodi e sezioni mancanti, lunghezza derivata distinta da ufficiale, aggiornamento e licenza ODbL. Ogni anello, connessione solo apparente, discontinuità o way non risolta entra nell'audit, senza GPX/segmenti ricostruiti. L'indice di connessione e la segmentazione fisica non sostituiscono automaticamente l'itinerario pubblicato.

**Audit reale del primo grafo G0 (28/11/2026).** La [run GitHub Actions #46152175591](https://github.com/MatteoCurro/cima-becco/actions/runs/46152175591) dopo la PR #50 ha completato senza scarti un pilota OSM circoscritto: 172 way, 2.165 ID nodo distinti, 224 segmenti, 142 giunzioni esatte, 10 relazioni, di cui **8 parziali** per membri non acquisiti nella bbox. L'artefatto di audit è conservato come output della run per 14 giorni. La query richiede geometrie e timestamp originali solo alle way fisiche e metadati/ruoli/ID membro alle relazioni; nessun tratto mancante è inferito. I 0 segmenti ferrata espliciti nel campione **non** misurano la bontà del classificatore su ferrate, che richiede un campione dedicato. **Gate G0 real-source superato per questo campione; non è un inventario nazionale, un grafo navigabile operativo, un crosswalk ufficiale CAI/SAT/DIGIWAY né un rilascio G1/G2.**

**Nuova acquisizione SAT (fonte indipendente, pilota di schema G0 del 28/11/2026).** Il [catasto SAT 2026](https://www.sat.tn.it/sentieri/catasto/) dichiara 870 sentieri alpini (SA), 142 sentieri alpini attrezzati (SAA) e 69 vie ferrate (VF), totale 1.081. Questi sono **record del catasto ufficiale**, non way fisiche OSM, e la ripartizione non deve essere attribuita a ogni singola way per nome, numero o vicinanza. La [pagina di download SAT](https://www.sat.tn.it/sentieri/mappa-sentieri/) distribuisce KML e GPX in EPSG:4326 e SHP in EPSG:25832 con licenza ODbL. Il pilota `scripts/pilot_sat_trail_source_v1.py` acquisisce lo ZIP KML originale e produce solo in `build/` un audit dello schema effettivamente incontrato (chiavi, contatori delle geometrie, ID espliciti, esempi limitati, SHA-256). **Il nome di una chiave sorgente non diventa campo canonico finché il valore e il significato non sono verificati sul dataset reale.** Il pilota non stabilisce ID di rete, non collega SAT/OSM, non certifica accessibilità o chiusure, non promuove G1/G2, e non modifica cataloghi pubblicati. Un fallimento del download è uno stato di acquisizione da diagnosticare, non una ragione per importare tracce simili da altre fonti con attribuzione SAT. Il futuro importer ufficiale classificherà SA/SAA/VF solo attraverso un attributo SAT esplicito e riconosciuto, separando scala tecnica, impegno fisico e pericolosità.

**SAT KML reale, mapping verificato (28/11/2026):** il [pilota GitHub Actions #46153681644](https://github.com/MatteoCurro/cima-becco/actions/runs/46153681644) ha acquisito lo ZIP originale con hash e ispezionato **1.083 Placemark con LineString valida**, non la cifra 1.081 del riepilogo catastale 2026. I 16 attributi `SimpleData` effettivamente presenti in ciascun record sono: `numero`, `competenza`, `denominaz`, `difficolta`, `loc_inizio`, `loc_fine`, `quota_iniz`, `quota_fine`, `quota_min`, `quota_max`, `lun_planim`, `lun_inclin`, `t_andata`, `t_ritorno`, `gr_mont`, `comuni_toc`. `numero` distingue il settore **E/O** e il numero locale: la lettera **E qui non è la difficoltà escursionistica**, conservata nel campo separato `difficolta` (T/E/EE/EEA-F/PD/D/MD in questo archivio). Quote e lunghezze sono **misure dichiarate in metri**, tempi HH:MM in minuti dopo parsing documentato; la lunghezza ricavata dai vertici della geometria è un fatto derivato separato, non sovrascrive quella ufficiale. I valori testuali per comuni, località e sezioni SAT restano **testo originale**, senza collegamenti biunivoci automatici alle nostre entità. `denominaz` è vuoto in 692 record: non inventare nomi editoriali. Il codice `E731` si ripete due volte **con record sorgente identici**: conservare evidenza e QA e non creare due ID canonici, né cancellare il duplicato senza audit. I 1.083 Placemark non dimostrano 1.083 sentieri ufficiali distinti; resta **uno scostamento non spiegato** dal riepilogo di 1.081. **Nel KML non è presente un attributo SA/SAA/VF dedicato**: neppure `EEA-*` certifica da sé che ogni metro della geometria sia una ferrata, quindi `officialCatalogueSubtype` rimane assente fino alla riconciliazione indipendente con elenco catastale/serie ufficiale. `scripts/normalize_sat_trails_v1.py` mantiene in G0 ZIP, hash, geometria, fatti riportati, scala originale e anomalie con l'ID di fonte, senza correggere forzatamente gli omonimi o attestare transitabilità. Le chiusure non sono desumibili dall'assenza di un flag nel KML.

**QA quantitativa SAT su fonte reale (28/11/2026):** confrontando `quota_iniz` e `quota_fine` con l'intervallo `quota_min`–`quota_max` riportato dallo stesso SAT, **174 record** presentano un valore esterno all'intervallo anche di 1 m; **10 record** superano la soglia operativa di **5 m** (massimo scostamento rilevato 41 m). Il normalizzatore mantiene tutte le quattro quote originali e salva separatamente `reportedEndpointRangeExcessM` e una coda di revisione per scostamenti maggiori di 5 m, senza correggere artificialmente il dato e senza asserire che 5 m siano una precisione certificata. Nel medesimo campione la distanza ricavata dai vertici differisce dalla `lun_planim` ufficiale al massimo del 2,8% circa; le due grandezze continuano a essere conservate indipendentemente. Sono anomalie dei **fatti di fonte**, non diagnosi di sicurezza del terreno.

**Crosswalk sperimentale SAT↔OSM (G0, 28/11/2026).** Per valutare i collegamenti fra il catasto SAT e il grafo fisico OSM è necessario un **campione geograficamente sovrapposto**: lo staging OSM precedente sulle Dolomiti orientali non basta. `scripts/candidate_sat_osm_trail_links_v1.py` legge le due fonti originali già auditate, confronta soltanto riferimenti numerici esatti (prefisso territoriale SAT E/O conservato) e geometrie reali, registrando per ogni candidatura copertura bidirezionale entro 40 m, distanze al 90° percentile, membri della relation mancanti, collisioni e identificativi/URL delle due fonti con SHA. L'uso del riferimento puramente numerico è **evidenza debole** perché E/O possono ripetere lo stesso numero. Distanze e convergenza geometrica non garantiscono identità, percorribilità né collegamento in un incrocio; le relation OSM spesso sono parziali. I candidati, inclusi quelli con alta coincidenza, restano `crosswalkVerified=false`, senza `same_as`, `accessible_from`, `passes_through`, stato di apertura, riclassificazione ferrata, permalink o routing. I doppi numeri SAT `E731` non entrano nella riconciliazione automatica; relazioni concorrenti rimangono in revisione. La prova pilota territoriale è nell'area `[46.38,11.68,46.45,11.79]`, con acquisizione originale di entrambe le fonti in artefatto G0. Solo una verifica documentale indipendente e univoca potrà promuovere singole relazioni; un numero SAT non è una way OSM e una relation OSM non è tutta la rete fisica. Nessun riuso del `stitch` legacy come prova di connettività.

**Riconciliazione documentale G1 SAT→relation OSM, gate ristretto (28/11/2026).** L'audit [#46154774150](https://github.com/MatteoCurro/cima-becco/actions/runs/46154774150) sulle due fonti originali in Trentino ha identificato 40 tracce SAT nel campione, 38 candidati, di cui 37 con geometria compatibile e uno in conflitto. L'esame indipendente dei tag originali delle relation OSM ha rivelato `reg_ref` (p.es. `E630`), `operator=Società degli Alpinisti Tridentini`, `source=SAT;survey:CAI` e `cai_scale`, attributi non inclusi nella vecchia selezione normalizzata delle relation. Quando **un unico record SAT non in QA**, un'unica relation OSM e il relativo numero `reg_ref` coincidono esattamente, il gestore e la provenienza sono SAT, la **difficoltà originale coincide testualmente**, la geometria SAT/OSM è concordante in entrambe le direzioni (almeno 90% dei punti entro 40 m e percentile 90 entro 20 m), si può confermare **soltanto la corrispondenza del riferimento catastale dello stesso itinerario**, con id e timestamp fonte distinti. Non dichiarare confermate le connessioni fisiche, la percorribilità, il sottotipo SA/SAA/VF, l'accesso a rifugi/cime o il grado di ferrata di un singolo segmento. Una relation parziale può avere riferimento catastale coerente, ma deve restare `routeContinuityVerified=false`. Il file minimo di soli riferimenti verificati può entrare in `public/data/atlas/trail-sat-verified-references-v1.json` come **arricchimento G1 di URL di itinerari OSM già esistenti**, senza generare nuove pagine o sitemap; i mancanti restano in audit. I fatti SAT pubblicati conservano valore, unità, fonte, data e metodo, separati dalle stime OSM/DEM. La fase non è una fusione di grafo e non crea `same_as` canonici o legami `accessible_from`. La sorgente integrale rimane archiviata nell'artifact di audit; pubblicare solo i fatti/ID necessari e i crediti nella pagina centrale.

**Rilascio informativo SAT→schede OSM verificato (28/11/2026).** L'azione [#46155611094](https://github.com/MatteoCurro/cima-becco/actions/runs/46155611094) ha riusato gli snapshot originali SAT/OSM e pubblicato il file minimo `public/data/atlas/trail-sat-verified-references-v1.json` in `main`, dopo controlli di SHA, ref SAT E/O, `reg_ref` esatto, gestore/provenienza SAT, difficoltà SAT identica, coerenza geometrica bidirezionale e manifest corrente. **26 sole schede OSM esistenti** sono arricchite con metadati SAT; **3** corrispondenze documentali valide non hanno permalink nel catalogo e restano senza pagina, **9** candidature ulteriori sono trattenute in audit. L'interfaccia riutilizza `RoutePanel` ed espone **otto fatti ufficialmente riportati** (quote/tempi/lunghezze), difficoltà originale e località dichiarate senza sovrascrivere dislivelli o GPX calcolati. Il rapporto non certifica che la relation OSM sia connessa o percorribile, non qualifica SA/SAA/VF l'intero itinerario, non aggiunge `same_as` né accessi a cime/rifugi e non crea URL/sitemap. Il dataset è G1 come provenienza dei riferimenti, ma si innesta su schede di percorsi già esistenti. **Nota tecnica CI:** i commit `GITHUB_TOKEN` che pubblicano dataset non innescano automaticamente altri workflow GitHub; per i successivi rilascî il job deve richiamare esplicitamente `deploy.yml` con `actions:write` o usare altro evento autorizzato, verificando esito Pages.

**Fonte nominale per la distinzione SA/SAA/VF, con validità temporale obbligatoria (28/11/2026).** La [pagina catasto SAT](https://www.sat.tn.it/sentieri/catasto/) riporta per il 2026 i **totali aggregati** SA 870, SAA 142 e VF 69, ma tali cifre non associano una singola tipologia a uno specifico `numero`. È stata individuata la [tabella ufficiale nominativa PDF datata 30/11/2025](https://www.sat.tn.it/wp-content/uploads/2026/03/7.-Catasto-SAT-al-30.11.2025.pdf): contiene per singolo codice `ed PAT` con valore SA/SAA/VF, difficoltà autonoma, lunghezza e metri di attrezzature. **Quel PDF è un dato storico 2025**, anche se ospitato nel percorso web `/2026/03/` e accessibile dalla piattaforma in uso nel 2026: non autorizza a presentare il sottotipo 2025 come tipologia ufficialmente attestata nel 2026. `scripts/audit_sat_nominal_categories_v1.py` conserva PDF integrale e SHA256, estrae solo righe con codice e colonne univoche, e confronta esclusivamente codice SAT esatto, difficoltà e lunghezza con lo snapshot KML corrente. Le differenze (cambi di difficoltà, lunghezza, aggiunte, duplicati e righe non parsabili) formano una coda G0; nemmeno le corrispondenze 2025↔2026 geometricamente coerenti sono promosse automaticamente a VF/SAA **attuale**, perché la classe può essere stata modificata. SA/SAA/VF identifica il *tipo catastale dell'itinerario*, non ogni singolo tratto attrezzato, né lunghezza effettivamente attrezzata coincidente con lunghezza totale. La pubblicazione dei sottotipi attuali richiede **un elenco nominale 2026 datato oppure una fonte ufficiale attuale per codice**, più controllo di identità e QA; in assenza del dato il frontend continua a indicare la categoria come non verificata. Il pilota non modifica le 26 sovrapposizioni SAT G1, i segmenti OSM, le sitemap o la percorribilità.

**Audit nominale SAT su PDF originale: controllo schema e gestione fonte intermittente (28/11/2026).** Il PDF 2025 ufficiale è stato scaricato integralmente una prima volta nella [run #46164948567](https://github.com/MatteoCurro/cima-becco/actions/runs/46164948567) e la sorgente ha hash SHA-256 `83f5cf599ef72816958c7cc3e388663b81dc0a03748347f26c4097fecaada902`. Una successiva richiesta diretta allo stesso server ha risposto **HTTP 415**: non sostituire il documento con una copia anonima o inferire categorie mancanti. La pipeline di QA riutilizza ora il PDF originario salvato nell'artifact GitHub, verifica il suo SHA-256 **prima** di estrarre le colonne con `pdftotext -bbox` e conserva lo stesso `sourceDate=2025-11-30`. Sono distinte *categoria catastale storica*, *difficoltà storica*, *metri effettivamente attrezzati dichiarati* e *categoria corrente non ancora verificata*. Le ultime due colonne possono essere acquisite anche se una denominazione lunga copre la difficoltà: in quel caso il grado resta null/review e non è inventato. Per futuri aggiornamenti oltre la retention dell'artifact sarà necessario uno snapshot sorgente persistente o un nuovo download ufficiale con identità/provenienza verificata.

**Snapshot verificato e durevole della fonte nominale SAT (G0, 28/11/2026).** La [run #46165691842](https://github.com/MatteoCurro/cima-becco/actions/runs/46165691842) ha completato il parsing per colonne originali del PDF nominale datato 30/11/2025: **1.081/1.081 righe** con `ed PAT` (870 SA, 142 SAA, 69 VF), di cui **1.080 codici nominali diversi** per il doppione `E731`. Il confronto con lo snapshot KML SAT acquisito il 28/11/2026 ha prodotto **1.036 record storici coerenti solo per codice/difficoltà/lunghezza**, 32 differenze, 8 difficoltà storiche illeggibili ma categorie per colonna valide, due righe con numero storico duplicato e tre codici non ritrovati nel KML; cinque codici correnti mancano nel PDF storico. La coincidenza dei **totali** con la pagina riepilogativa 2026 non dimostra che tutte le categorie nominali siano ancora valide singolarmente nel 2026. La pipeline `scripts/persist_sat_nominal_snapshot_v1.py` salva in `data/snapshots/sat-nominal-catasto-2025-g0.json` i **1.081 record storici con fonte PDF originale SHA, data, lunghezza attrezzata, difficoltà solo se leggibile e stato di confronto**, senza creare collegamenti canonici o classificazioni correnti. Questo elimina la dipendenza operativa dalla retention degli artifact di GitHub: lo snapshot è **G0 non pubblicato** e soltanto una nuova prova fonte corrente per-code potrà alimentare le schede.

**DIGIWAY Euregio, nuova fonte ufficiale armonizzata FC1/FC2 (pilota G0, 28/11/2026).** L'[Euregio](https://www.europaregion.info/it/euregio/progetti/sostenibilita/digiway-geodati-per-la-sicurezza-in-montagna/software-per-larmonizzazione-dei-dati-ufficiali-dei-sentieri/) pubblica i geodati DIGIWAY come **FC1 (rete dei trasporti/percorsi fisici)** e **FC2 (percorsi escursionistici)**, distinguendone esplicitamente il ruolo nello schema comune: pubblicazione dichiarata quotidiana, con servizi **GeoJSON, GeoPackage, WFS e Vector Tiles**. Non assumere per questi layer una identità automatica con `OSM way`, `OSM relation` o `SAT numero`: gli ID armonizzati, la granularità dei segmenti, la versione delle sorgenti, le trasformazioni e le licenze devono essere verificati sui campi reali, usando eventualmente le [Appendix FC1/FC2 di mappatura](https://www.europaregion.info/it/euregio/progetti/sostenibilita/digiway-geodati-per-la-sicurezza-in-montagna/software-per-larmonizzazione-dei-dati-ufficiali-dei-sentieri/). `scripts/pilot_digiway_official_wfs_v1.py` scopre i nomi effettivi dei FeatureType da GetCapabilities, effettua solo due query WFS in bbox alpina limitata e salva gli originali con SHA per ispezione dei campi, prima di definire mappe attributi; nessuna geometria G0 è convertita in routing, ferrata ufficiale, categoria SA/SAA/VF, `accessible_from`, `passes_through` o permalink. Il dato armonizzato può riunire fonti regionali diverse: **FC1 non è una relation di itinerario; FC2 non è un tratto fisico**. Lo snapshot SAT catastale 2025 resta fonte datata: solo una classe nominale 2026 davvero esplicita e verificata nel layer DIGIWAY può contribuire alla sua rivalidazione per codice, mai la sola difficoltà o la prossimità geometrica. La pagina SAT su [sentieri chiusi](https://www.sat.tn.it/sentieri/sentieri-chiusi/) è dinamica e distingue tratte aperte/chiuse: non convertire assenza di chiusura in certificazione di apertura.

**DIGIWAY, evidenza WFS reale (28/11/2026).** [Pilot #46168199798](https://github.com/MatteoCurro/cima-becco/actions/runs/46168199798): 80 feature da `FC1_latest` e 80 da `FC2_latest`, EPSG:3857 originale con bbox convertita da WGS84; le varianti `optimized` sono semplificate ~10 m. FC1 include strade principali/locali/forestali, quindi non equivale a sentieri. FC2 ha `PATH_CODE` solo su 8/80 frammenti (`E613B`, `E613`, `E644`, `E645`), `DIFFCLASS_I` e `TYPE_CODE=013` (generico escursionismo, **non** SA/SAA/VF). Mancano ID GeoJSON espliciti. `DATA_STATUS` è una stringa temporale, non uno stato di apertura; i campi `TRAILCLOSURE_*` sono vuoti nel campione FC1 e non dimostrano transitabilità. Il campione è potenzialmente troncato a 80/layer; nessun match SAT, ferrata fisica o routing automatico. Conservare originali/CRS/SHA e verificare granularità e ID prima di promuovere relazioni.

**Riconciliazione DIGIWAY FC2↔SAT su campione reale, review-only (G0, 28/11/2026).** Nel pilota WFS `FC2_latest` in Val di Fassa **8/80 feature** hanno codice `PATH_CODE` esplicito: due righe ciascuna per `E613`, `E613B`, `E644`, `E645`. Su ogni coppia la **geometria originale DIGIWAY EPSG:3857 è identica**, ma `DATA_STATUS` è diverso (**2025-11-21** vs **2026-06-04**); la semantica di versione o stato non è certificata, quindi né la riga più recente né quella precedente prevalgono automaticamente. Le quattro geometrie sorgenti risultano molto vicine al KML SAT per codice esatto (nel controllo preliminare, scostamenti massimi dei vertici campionati da 0 a 24 m). `scripts/audit_digiway_sat_trail_correspondence_v1.py` rilegge ZIP SAT e GeoJSON FC2 **originali con SHA verificato**, esige `PATH_CODE`, `RESPORGPATH_I=SAT`, `RESPORGGIS_I=PAT`, `TYPE_CODE=013`, trasforma EPSG:3857 in WGS84 solo per il confronto metrico bidirezionale e rileva tracciati duplicati e `DATA_STATUS` contrastanti. **Nessun `same_as`, identificativo feature DIGIWAY stabile, categoria corrente SA/SAA/VF, apertura, percorribilità o geometria canonica viene creato per semplice coincidenza.** Le 72 feature prive di `PATH_CODE` restano senza associazione SAT; l'output è un report G0 con candidati e ragioni di scarto, non una release pubblica o un itinerario navigabile.

**Semantica DIGIWAY validata sul manuale Euregio del 12/05/2026 (G0, 28/11/2026).** Il [manuale ufficiale software/dataset DIGIWAY](https://www.europaregion.info/fileadmin/downloads/2_Projekte_Files/Nachhaltigkeit/digiway/downloads/Software_MovingLayers/DIGIWAY_Software_Datasets_G1_UserManual_FINAL.pdf) (§5.1 e §5.2, pp. 11–13) definisce **`DATA_STATUS` come timestamp dell'ultimo caricamento o aggiornamento del dato**, NON come stato di chiusura/apertura, grado di sicurezza, singola versione canonica o priorità automaticamente attribuibile alla geometria. **`PATH_CODE` è il numero/nome del sentiero come indicato dall'organizzazione responsabile**, non l'identificativo della singola feature e non sempre è presente. **FC2 è segmentato seguendo FC1** (§3.2) e le difficoltà non sono armonizzate: conservare scala originale. Il manuale chiarisce inoltre che **il dettaglio delle giunzioni ai nodi di FC1 è dichiarato disponibile soltanto per Tirolo e Alto Adige**, non garantito per il Trentino (§3.1): non assumere il grafo fisico connesso per confronto geometrico. Le otto feature `E613/E613B/E644/E645` mostravano coppie di geometrie identiche con date di upload/update diverse; preservare entrambe le righe (no last-write-wins) perché il timestamp **non** è un ID di versione. `scripts/pilot_digiway_official_wfs_v1.py` e `scripts/audit_digiway_sat_trail_correspondence_v1.py` registrano esplicitamente questo significato con URL e data del manuale e mantengono `crosswalkVerified=false`, `publicationAllowed=false`, `routingAllowed=false`, `safetyVerified=false`. Il PDF storico SAT del 2025 rimane separato e non certifica sottotipi 2026.

**Fonte originale PAT SIAT “Tracciati alpini”, revisione catalogo 04/06/2026 (pilota G0, 28/11/2026).** Il [record metadati ufficiale PAT](https://siatservices.provincia.tn.it/geonetwork/srv/api/records/p_TN:f3547bc8-bf1e-4731-85d2-2084d1f4ba07) dichiara un dataset originale con sentieri alpini, attrezzati, ferrate e vie alpinistiche, **revisione del dataset 2026-06-04**, licenza **CC0 1.0**, distribuzione ESRI Shapefile, scala nominale 1:10.000 e acquisizioni miste da cartografia/LiDAR/GPS. La revisione del dataset **non certifica automaticamente l'aggiornamento di ogni singolo tracciato**; le categorie menzionate nella descrizione non certificano che esista una colonna SA/SAA/VF per codice. Il [manuale Euregio DIGIWAY 12/05/2026](https://www.europaregion.info/fileadmin/downloads/2_Projekte_Files/Nachhaltigkeit/digiway/downloads/Software_MovingLayers/DIGIWAY_Software_Datasets_G1_UserManual_FINAL.pdf) §2.1.3 indica come input originale PAT FC2 il download ufficiale `https://siatservices.provincia.tn.it/idt/vector/p_TN_f3547bc8-bf1e-4731-85d2-2084d1f4ba07.zip`. `scripts/pilot_pat_siat_alpine_source_v1.py` scarica **soltanto** questo ZIP di provenienza confermata, impone limiti di bytes e sicurezza ZIP, identifica i file DBF originali e i nomi/tipi di ogni campo, legge un campione grezzo senza normalizzarlo come verità canonica, conserva SHA-256, originale e revisione del metadato in `build/`. Prima di usare un presunto attributo di tipologia verificare semantica e valori sul file reale e identificativi univoci per codice; mai tradurre automaticamente difficoltà EEA, descrizioni o presenza di attrezzature in categoria VF dell'itinerario o segmento fisico. Il pilota è solo G0, **senza pubblicare ulteriori schede, link SA/SAA/VF, routing, chiusure o modificare i 26 overlay SAT G1**.

**PAT SIAT: schema reale e validità temporale (28/11/2026, G0).** Il pilota [#46169358456](https://github.com/MatteoCurro/cima-becco/actions/runs/46169358456) ha acquisito lo ZIP originale PAT (22,6 MB), con Shapefile/DBF di **3.879 record**, GeoPackage, CRS ETRS89 UTM32 **EPSG:25832** verificato da PRJ e descrizione del database. La descrizione originale conferma **`objectid` come PRIMARY KEY**, `classid` come campo testuale contenente identificativi `tur006_*`, `numero`, `dataagg` e `datafine` come timestamp. **Non esiste una colonna SA/SAA/VF**: la descrizione pubblica dei tipi coperti non giustifica una classificazione per-record automatica. L'audit su tutte le righe distingue **1.284 con `datafine` valorizzato**, **2.595 senza**, fra cui **1.045 senza `numero`**; non sono 3.879 sentieri SAT distinti. `dataagg` riporta soprattutto 21/11/2025 e 04/06/2026, `datafine` non è un flag di chiusura al pubblico. Il nuovo profilo G0 verifica `objectid`, duplicati per `numero`, date e CRS, senza creare identità, relazioni ai luoghi, navigabilità o categorie VF correnti. Il ruolo del PAT resta di fonte amministrativa per versioni e geometrie, da collegare solo con futuro crosswalk verificato.

**Normalizzazione della geometria PAT originale (28/11/2026, G0 verificato).** La [run #46174732787](https://github.com/MatteoCurro/cima-becco/actions/runs/46174732787) ha validato allineamento SHP↔DBF, `objectid` per riga, conservazione delle geometrie natie EPSG:25832 e dei due campi data senza dedurre validità operativa. I **3.879 record** producono **4.383 parti geometriche** e **4.268 coordinate terminali distinte**. In **3.343 coordinate** i terminali di almeno due `objectid` coincidono esattamente: sono **indizi topologici della sola fonte PAT**, non giunzioni convalidate, né prova di connessione con i nodi OSM, non di percorribilità. La prova reale conferma 1.284 righe con `datafine`, 1.550 numerate senza `datafine` e 1.045 prive di numero senza `datafine`, senza creare sentieri canonici, ferrate o permalink. `scripts/normalize_pat_siat_physical_geometry_g0_v1.py` genera un audit e geometrie compresse in `build/`; qualunque `passes_through`, `ascends_to`, `accessible_from` o percorso di routing richiede controlli indipendenti su identità, grafo e sicurezza.

**PAT↔SAT, confronto di fonte e topologia candidata (28/11/2026, G0).** Dopo l’audit delle geometrie PAT, il nuovo adapter `scripts/audit_pat_sat_geometry_candidates_g0_v1.py` riconcilia **soltanto i codici completi E/O** tra `PAT.numero` e `SAT.numero`, respingendo i riferimenti SAT duplicati, in particolare `E731`, e le righe PAT senza numero. Conserva `PAT.objectid`, `classid`, `dataagg`, `datafine`, codice e grado SAT, SHA-256 di entrambi gli ZIP originali e conta separatamente versioni storiche (con `datafine`) da righe prive di data finale; queste ultime **non equivalgono a sentiero aperto o percorribile**. La geometria originale PAT **EPSG:25832** rimane immutata: solo i vertici SAT **EPSG:4326** sono trasformati in EPSG:25832 tramite PROJ/pyproj `always_xy`, esplicitando metodo e CRS di confronto. Ogni record PAT candidato è controllato verso la linea SAT (percentuale di vertici campionati entro 40 m e distanza p90), mentre la copertura SAT inversa viene misurata sull'**insieme delle sole righe PAT senza `datafine`** del medesimo codice. Il match di un frammento non dimostra così la copertura dell'intero itinerario; versioni storiche, contrasti, geometrie incomplete, numeri duplicati e dati senza codice sono trattati come review/hold, senza fusione automatica. Anche un doppio riscontro geometrico resta `G0`, `crosswalkVerified=false`, `physicalConnectivityVerified=false`, `safetyVerified=false`, `routingAllowed=false`, **nessuna SA/SAA/VF corrente**, nessun nuovo URL o modifica alle 26 schede SAT G1. Passaggio successivo: campionamento effettivo per cella, poi confronto su way/nodi OSM con documentazione delle discontinuità e identificativi espliciti.

**Verifica su fonti reali PAT↔SAT (28/11/2026, run [#46175990473](https://github.com/MatteoCurro/cima-becco/actions/runs/46175990473)).** Confrontati **3.879 record PAT** e **1.083 record KML SAT**: **1.097 gruppi per codice PAT nel formato SAT E/O**, di cui **1.038 con forte corrispondenza geometrica bidirezionale**, **34 con copertura parziale o mista**, **2 con geometria in conflitto**, **22 con codice assente dal KML SAT** e **1 con riferimento SAT duplicato**. Altre **1.045 righe PAT non numerate** e **634 righe con numerazione non conforme al formato SAT E/O** restano distinte; per queste ultime l'audit conserva esempi originali e il campo 'competenza' senza inventare una equivalenza con il catasto SAT. Sono **gruppi di evidenza G0**, non 1.038 sentieri nuovi, né corrispondenze canoniche G1, né tratti connessi percorribili. I controlli offline, hash originali, CRS e non-pubblicazione della pipeline sono riusciti; restano intatte le 26 schede esistenti con overlay SAT G1.

**Audit PAT↔OSM dei nodi fisici tramite i riferimenti SAT già G1 (fase G0, 28/11/2026).** L'adapter `scripts/audit_pat_osm_node_evidence_g0_v1.py` riutilizza i **26 riferimenti SAT→relation OSM già qualificati G1** come identità di *riferimento catastale*, senza trasformarli in link di accessibilità. Richiede originale OSM Overpass con SHA coerente al grafo, identificativi way/node OSM invariati, tag originali `reg_ref`, `operator`, `source`, `cai_scale` nuovamente controllati contro lo snapshot G1, snapshot PAT con `objectid` e `datafine`, audit PAT↔SAT e stessa bbox originale Val di Fassa. Usa PROJ EPSG:4326→25832 per il confronto metrico, seleziona **solo vertici realmente presenti entro la finestra campione**, senza costruire intersezioni ai bordi, separa le tratte PAT senza `datafine` e conserva le versioni storiche fuori dal candidato corrente. Misura corrispondenza delle geometrie in entrambe le direzioni, nodi OSM vicini a un estremo PAT (entro 30 m, evidenziando ambiguità), componenti reali della relation OSM basate su **ID nodo OSM uguali** e member way mancanti. Il risultato non promuove alcuna connessione PAT–OSM: **nodo OSM geograficamente vicino ≠ nodo PAT con identità condivisa ≠ connettività percorribile**, e `topologyContinuousInMappedWays` della singola fonte OSM non certifica apertura o sicurezza. Tutte le proposte restano in `build/`, con `PAT_OSMPhysicalConnectionVerified=false`, `routingAllowed=false`, nessuna variazione ai 26 overlay pubblicati. Dopo pilot reale, controllare per-codice assenze e scostamenti, poi formalizzare il grafo multilivello senza inferire accessi a luoghi.

**Esito reale PAT↔OSM sulla cella SAT G1 (28/11/2026, run [#46176693917](https://github.com/MatteoCurro/cima-becco/actions/runs/46176693917)).** Il nuovo audit ha confrontato le **26 relazioni SAT–OSM G1 già esistenti** contro le geometrie PAT senza `datafine` e i nodi OSM dello snapshot Overpass originale. **24 gruppi** hanno un buon allineamento geometrico a tre fonti, **2 gruppi** (`E543`, `E608`) presentano geometria parziale/discordante da revisionare. Fra **40 estremità originali PAT** nel campione, **5** presentano un solo nodo OSM entro 30 m, **28** più nodi distinti e quindi ambigui, **7** nessun nodo entro tale distanza. Sono **candidati di prossimità**, non connessioni verificate: l'identità del nodo OSM è documentata internamente, ma PAT e OSM non condividono per questo un arco fisico certificato. **0 collegamenti PAT–OSM promossi**, 0 nuove schede, nessun routing, stato di sicurezza/apertura ancora ignoto. Il confronto spiega la necessità di mantenere la topologia OSM basata su ID nodo e trattare PAT come fonte geometrica/versionata indipendente, prima di generare accessi a luoghi.

**Rete fisica OSM incrementale per celle, deduplicazione e discontinuità (G0, revisione 28/11/2026).** Il nuovo `scripts/import_trail_network_cells_g0_v1.py` riutilizza `import_trail_network_v1.py` per acquisire **solo celle rettangolari delimitate** e ricostruire il grafo a partire dagli **originali OSM completi** (way con ID nodo e geometria integrale; relation con membri/ruoli e soli metadati). Il pilota configurato in `scripts/trail_network_cells_g0_v1.json` contiene **due celle adiacenti** nella stessa area delimitata delle Dolomiti. Ogni risposta Overpass è conservata in `build/` come snapshot originale **immutabile con SHA-256** e indice che ne conserva provenienza, licenza ODbL, bbox e istante di acquisizione. Senza `--fetch-missing` o `--refresh` il job **non chiama la rete**; la stessa collezione di snapshot produce output identici. In caso di aggiornamento differenziato conserva anche la precedente versione e conteggia ID way nuovi, non più osservati, modificati e invariati: **non più osservato nel campione non equivale a cancellato da OSM**. Quando uno stesso ID OSM compare in più celle, la deduplicazione richiede uguaglianza **esatta del nucleo che determina la topologia**: `version`, `timestamp`, tutti i tag, nodi e geometria per le way, membri/ruoli/ordine per le relation. Differenze soltanto nei metadati accessori delle risposte Overpass sono ammesse **solo se questo nucleo è identico**, con SHA originali e varianti conservati in un audit dedicato; una riga rappresentativa è scelta deterministicamente per il solo grafo derivato. Differenze di nodi, geometria, tag, membri o versione producono invece **quarantena dell’intero ID**, che non entra nel grafo e resta fonte di copertura incompleta. Non scegliere arbitrariamente l'oggetto più recente, né dichiarare cancellato un elemento in quarantena. La geometria delle way **non viene tagliata al confine della cella** (Overpass seleziona le way con nodi nel rettangolo, ma ne può restituire tutti i vertici); gli ID delle way ripetute vengono unificati prima di ricalcolare i segmenti, e le connessioni sono basate **solo su identici ID nodo OSM**, compresi i nodi interni e gli incroci documentati. Nessuna intersezione geometrica o estrema vicinanza crea una giunzione. L'audit distingue way duplicate, componenti topologiche **osservate**, nodi terminali, relazioni con way mancanti, tratti esplicitamente attrezzati da sole relation ferrata candidate e sovrapposizioni fra celle. **Numero di componenti elevato o membro relation non scaricato non prova un sentiero interrotto sul terreno**; le celle non certificano copertura completa e non attestano rete percorribile. Il grafo aggregato ha checksum **derivato dall'unione di originali** distinto dagli SHA delle singole risposte Overpass. Esito sempre `G0`, `routingAllowed=false`, `safetyVerified=false`, nessun `accessible_from`, nessuna attribuzione automatica SA/SAA/VF, nessun nuovo sentiero o permalink. Il pilota resta soltanto in `build/` con artefatto temporaneo di CI: non sono attivati cron o modifiche al frontend e al catalogo dei percorsi esistenti. Prima di estendere il territorio: test offline su idempotenza, collisioni di versioni e nodi coincidenti ma distinti, test reale su entrambe le celle, confronto per ID per gli archi di confine, audit quantitativo e QA sulle relazioni incomplete.

**Pilota reale a due celle OSM, risultati verificati il 28/11/2026 ([Actions #46178590296](https://github.com/MatteoCurro/cima-becco/actions/runs/46178590296)).** Lo staging G0 riutilizza gli snapshot Overpass e ha ricostruito **172 way OSM distinte, 2.165 nodi sorgente, 224 segmenti fisici e 21 componenti topologiche osservate**. Le celle adiacenti contengono **6 way in comune** (178 occorrenze originali, 172 ID unici), **16 nodi con evidenza topologica cross-cella per identità del nodo OSM**, 143 nodi di incrocio fra way e 74 terminali di grado uno osservati; **10 route relation** sono state acquisite, **8 con membri way mancanti** entro il campione delimitato. I medesimi ID duplicati presentavano in 6 way e una relation differenze soltanto di metadati accessori della risposta, a parità di `version`, `timestamp`, `tags`, nodi/geometria e membri delle relation: le varianti originali sono preservate per SHA e il grafo derivato utilizza un rappresentante deterministico. **Nessun conflitto del nucleo topologico è stato promosso** e nessun oggetto è rimasto in quarantena nel pilota; i conflitti futuri restano comunque bloccati. **Replay offline byte-identico verificato**, source cache ripristinabile fra workflow Actions, nessun cron. Il primo cambio di schema degli SHA delle way ha invalidato il confronto degli incrementi precedenti: `fingerprintSchemaMigration=true` e contatori di way modificate/aggiunte non confrontabili vengono riportati `null`, **non falsamente attribuiti a 166 modifiche OSM**. Il campione contiene 0 segmenti ferrata con tag way esplicito, **non prova assenza di ferrate**. Il rilascio è **solo G0 non pubblicato**, senza garanzie di continuità del percorso sul terreno, sicurezza, apertura o accessibilità, né variazioni a permalink, routing e schede.

**Estensione rete fisica OSM da 2 a 4 celle territoriali (G0, 28/11/2026, gate del blocco successivo).** Dopo il pilota a due celle sono state aggiunte le celle nord-ovest e nord-est nell'area Dolomiti/Cortina, formando una griglia contigua 2×2 sui limiti complessivi **[46.60, 12.19, 46.68, 12.24]** (sud, ovest, nord, est). La pipeline `scripts/import_trail_network_cells_g0_v1.py` **riutilizza per SHA gli originali delle due celle precedenti**, scaricando soltanto le nuove celle; in CI `actions/cache` ha un prefisso di fallback che permette il riuso anche al cambiare della configurazione geografica. L'indice sorgenti mantiene gli snapshot storici delle celle non più attive; il checksum e i metadati di ciascuna cella restano distinti dal fingerprint del grafo aggregato. La `bbox` di quest'ultimo è **l'unione delle celle attive**, non quella della prima cella ordinata. L'aggiornamento del territorio è annotato come **`sourceGeographyChanged`** e non equivale alla comparsa o alla cancellazione di un sentiero su OSM. Un rapporto `adjacentCellBorderAudits` elenca per ciascun confine comune gli ID delle way osservate da entrambe le risposte, gli ID nodo OSM effettivamente identici in prossimità del confine (finestra tecnica 40 m), gli incroci fra **way distinte** su identico nodo e i terminali di grado uno presso il confine da revisionare; segnala separatamente eventuali oggetti sorgente in quarantena. **Un terminale vicino al confine non dimostra una discontinuità sul terreno; geometrie coincidenti con ID nodo diversi non si collegano.** Nodi e way sono identificati esclusivamente dagli ID OSM originali; le way restano complete anche se attraversano più celle, e le relation incomplete non vengono ricostruite per prossimità. La griglia è un *pilota deliberatamente limitato*, non una copertura territoriale nazionale, e le metriche di rete costituiscono evidenza G0 **non pubblicabile e non utilizzabile per routing/accessi**. Gli snapshot in `build/` e GitHub Actions cache/artifact sono **transitori**, non una conservazione permanente della base dati: un eventuale archivio durevole con backup e controllo accessi andrà realizzato separatamente prima di scalare. Restano immutati dati pubblici, schede SAT G1 e permalink; prima di ampliare ulteriormente sono richiesti test offline di crescita delle celle e false giunzioni, pilota reale sulle 4 celle, replay senza rete e misure dei rapporti ai confini.

**Esito del pilota reale 4 celle OSM (28/11/2026, [Actions #46179101729](https://github.com/MatteoCurro/cima-becco/actions/runs/46179101729)).** Test offline, pilota originale completo, replay senza rete e tutti gli altri controlli CI sulla PR superati. Nel rettangolo osservato [46.60,12.19,46.68,12.24] sono stati ricostruiti **283 ID way OSM distinti** (+111 rispetto alle 172 del pilota precedente), **4.854 nodi** (+2.689), **383 segmenti fisici** (+159), **31 componenti topologiche osservate**, 245 nodi di incrocio fra way e 119 estremi di grado uno. Le quattro celle presentano **15 ID way osservati più volte**, 34 nodi OSM con evidenze di condivisione tra celle (non necessariamente tutti fisicamente sul confine) e **4 confini adiacenti auditati**, con **10 ID nodo in prossimità dei confini effettivamente condivisi da way distinte** e **3 estremi grado uno** nelle fasce tecniche di 40 m da verificare. **17 relation** acquisite: **15 con membri way non presenti nel campione** e 3 con più componenti topologiche osservate; non equivalgono a sentieri interrotti o ufficialmente chiusi. **0 oggetti in quarantena per conflitti reali**, **0 tratti ferrata esplicitamente taggati nel campione** (non prova assenza territoriale) e **0 connessioni PAT/SAT–OSM certificate**. Lo snapshot della prova reale è stato una **prima acquisizione senza cache precedente ripristinata** (firstRun=true), dunque la crescita numerica è un effetto della maggiore osservazione territoriale, **non 111 sentieri nati su OSM**; il riuso di vecchie celle con soli download delle nuove è stato comunque verificato nel test offline, mentre il replay della fonte appena acquisita ha hash identici. Tutto resta G0 in build/, senza modifica del catalogo pubblico, cron, routing o permalink.

**Ferrate, classificazione e sicurezza:** per un segmento fisico `highway=via_ferrata`, `via_ferrata=*` qualificato o `via_ferrata_scale=*` sono evidenza tecnica di fonte; una relation ferrata che contiene way senza classificazione specifica **non** dimostra che ogni suo membro sia attrezzato (es. avvicinamento). `sac_scale`, `cai_scale`, `via_ferrata_scale` mantengono scala originale e fonte; la difficoltà editoriale ironica è un'elaborazione distinta di impegno fisico/dislivello/tecnica/esposizione e **non** sostituisce la scala CAI o la segnalazione di rischio. `access/foot/oneway` devono essere riportati come tag con data, non come garanzia di percorribilità o sicurezza. Il pilota `scripts/import_trail_network_v1.py` produce **solo staging G0**, senza sitemap, scheduling produttivo aggiuntivo, modifica delle rotte legacy o attestazioni di `accessible_from`. Prima del rilascio: QA su dati reali, riconciliazione con INFOMONT/SAT, gestione delle discontinuità, regressioni front-end e politica di permalink.

| Metadati | Priorità | Fonti | UI |
|---|---|---|---|
| ID del tratto e della rete, ref/numero sentiero, denominazioni | P0 | OSM, INFOMONT, SAT | H, C |
| gestore e rete (CAI/SAT, locale, internazionale), segnavia e colori | P1 | OSM, CAI/SAT | K, B |
| due estremità/geometria **solo se disponibile**, stato connessioni | P0 per routing | geodata | M |
| categorie: hiking, trail running, ferrata; scala CAI/SAC/ferrata originale | P1 | fonti esplicite | K, F |
| lunghezza, quota min/max, superficie, esposizione, attrezzature | P1/P2 | geodati e fonti | K, B |
| intersezioni, cime, acqua, rifugi, paesi e punti di accesso | P1 | grafo | M, B |
| manutenzione/chiusura/vincoli, periodo di validità | P0 se presenti | enti, CAI/SAT | H |
| descrizioni, storia del sentiero, denominazione e riferimenti ufficiali | P1/P2 | fonti documentali | B |

**Layout**: testata con numero/simbolo + difficoltà dichiarata, descrizione, caratteristiche e relazioni. Evitare pagine seriali con soltanto nome/numero e boilerplate.

## 9. Escursione o itinerario giornaliero

**Importatore di scoperta delle escursioni giornaliere (G0, 28/11/2026).** Dopo aver completato il pilota 4-celle del grafo fisico, il blocco successivo riutilizza gli shard già acquisiti da `harvest_routes.py` e il loro indice `routes-manifest.json`, senza nuove chiamate OSM: `scripts/assemble_day_hike_candidates_v1.py` individua *solo candidati* classificati come circuito dichiarato e geometria apparentemente chiusa, polilinea apparentemente chiusa o escursione descritta dal nome originale. Sentieri numerati senza altri elementi non diventano itinerari giornalieri; percorsi di lunga percorrenza e ferrate passano ai loro importer specifici. Un nome «Anello/Rundweg» privo di chiusura geometrica resta in review, non viene chiuso artificialmente. La proprietà legacy `loop` è un calcolo sulla separazione degli estremi entro 60 m, **non una verifica dei nodi OSM né della percorribilità**: non assegnare `starts_at`, `ends_at`, `accessible_from`, `passes_through`, durate, trasporti o classificazione ufficiale. Per ogni candidato conservare ID relation OSM, slug della scheda esistente, nome, ref, difficoltà originale se presente, tile/shard sorgente, URL, licenza, data sorgente, lunghezza dichiarata come *derivata*, elevazione DEM solo se già disponibile e indicata come stimata, e POI **vicini** distinti da passaggio/accessibilità. L'indice statico `public/data/atlas/osm-day-hike-candidates-g0-v1.json` è un dataset di scoperta **G0 visibile solo come dati**, non crea nuovi permalink, schede canoniche o sitemap; `isVerifiedDayHike=false`, `routingAllowed=false`, `seoIndexable=false`. Il job è innestato nell'**attuale** import OSM già schedulato, senza nuovo cron e senza duplicare geometrie. La progressione G1 richiederà riscontri documentali per identità del percorso giornaliero, continuità e logistica; la classificazione spiritosa sull'impegno resta derivata a parte dalla difficoltà tecnica.



| Metadati | Priorità | UI |
|---|---|---|
| nome, tipologia anello/andata-ritorno/traversata; fonte ufficiale o community | P0 | H |
| partenza/arrivo, località, parcheggio/trasporto, punti intermedi | P1 | H, M |
| distanzaKm, ascesa/discesaM, altitudine min/max, durata stimata o ufficiale + metodo | P1 | K |
| difficoltà dichiarata, esposizione, terreno, ferrata, passaggi tecnici | P1 | K, B |
| periodo ideale, meteo e informazioni su neve **con fonte** | P2 | G |
| punti acqua, rifugi, cime, passi e aree protette attraversati/vicini distinti | P1 | M |
| varianti/alternative, sentieri della rete utilizzati | P1 | B, M |
| descrizione originale e curiosità storiche, fotografie contestuali | P1/P2 | B, V |
| chiusure ed avvisi documentati con validità | P0 se presenti | H |

**Layout**: metriche escursionistiche → testo descrittivo → tappe/punti salienti → mappa e profilo altimetrico se realmente disponibile → logistica → meteo → POI e crediti. Un tracciato importato non equivale a un percorso verificato sul campo.

**Pilota reale del nuovo importatore itinerari giornalieri (28/11/2026, [Actions #46180909238](https://github.com/MatteoCurro/cima-becco/actions/runs/46180909238)).** L'indice di scoperta ha elaborato **12.647 relazioni OSM esistenti, senza interrogazioni Overpass**, producendo **757 candidati G0**, suddivisi in **281 circuiti nominati con estremi vicini**, **463 polilinee apparentemente chiuse** e **13 escursioni nominate**. Altri **211 itinerari con nome indicativo di anello ma senza chiusura geometrica** rimangono esclusi in audit; 174 di lunga percorrenza e 39 tracce non escursionistiche (incluse ferrate) sono separate. La maggioranza delle relazioni (**11.432**) non dimostra di essere un itinerario giornaliero e non entra nell'indice. Questo censimento è **solo una classificazione di possibilità di escursione, non una lista di 757 itinerari percorribili o ufficialmente attestati**: i legacy route tile sono popolati anche fuori dai confini italiani, pertanto non attribuire nazionalità dalla loro proprietà `country` valorizzata automaticamente; l'importatore non usa tale campo per inferire la località. I dati hanno percorso sorgente, date/licenza, riferimento alla scheda già esistente, distanza derivata e, se disponibili, stime DEM chiaramente non ufficiali e prossimità POI non qualificata come accesso. **Zero nuovi permalink, zero durate inventate, zero escursioni G2**. CI offline e pilota su tutte le shard con due output SHA identici superati. L'aggiornamento dell'indice si appoggia esclusivamente all'attuale workflow OSM già schedulato; niente ulteriori task di acquisizione né controlli micro-territoriali in questo blocco.

**Blocco 3 — grandi trekking e Alte Vie (28/11/2026).** L'hub `public/data/trekking-projects.json` è costruito da un **registro di 29 trekking con URL e fornitore di fonte** (`scripts/trekking_source_registry_v1.json`), senza creare un nuovo importatore OSM concorrente: include le 8 Alte Vie dolomitiche storiche, la n. 9 documentata separatamente da DMO Belluno, l'Alta Via Dolomiti Bellunesi, Alta Via dei Pastori, Sentiero Italia CAI, Translagorai, Alta Via di Merano, Sentiero della Pace, GTA, Alte Vie valdostane 1/2, Cammino Balteo, Tour du Mont-Blanc, Via Alpina, Dolomiti di Brenta Trek e ulteriori cammini SAT (Porfido, San Vili, Frassati, Vigilius, Marchetti, ALPIEDI, Perimetro storico). I numeri di tappe/distanze vengono salvati **solo se presenti nelle fonti citate** e come fatti dell'editore di quella fonte, mai come calcoli derivati da relation OSM; ove non pubblicati, restano null. La fonte Belluno delle otto Alte Vie e la fonte DMO della nona hanno ripartizioni diverse: non appiattire le differenze editoriali, ma conservarne la provenienza. È introdotto un registro distinto di tappe `scripts/trekking_stage_sources_v1.json` con **18 voci SAT del Sentiero Italia (Trentino, incluso SI B01 verso Arabba) con codice, ordine, partenza, arrivo, ascesa/discesa riportati, durata effettiva in minuti e difficoltà** (SI C08 ha ascesa nulla/sconosciuta, **non zero**); **6 tappe Translagorai e 4 varianti** con link agli originali GPX SAT. Le 18 voci non equivalgono a tutte le tappe nazionali SICAI; nessuna coppia tappa fonte ↔ relazione OSM viene promossa a identità geometrica senza prova. OSM `routeSlugs` sono candidati collegati solo per nome esplicito e area compatibile, e `stages[]` legacy con numero nel titolo OSM non sono tappe ufficiali. Il frontend riutilizza `AlpineAtlasPage/TrekDetail` e la griglia `/trekking/<slug>/` per mostrare fatti, source link, lista stage e varianti, con ricerca su regione/nome, lasciando il percorso cartografico vuoto se non ci sono segmenti OSM adeguati; zero GPX sintetici, zero accessi o continuità certificate. Il processo esistente `import-osm-routes.yml` ricostruisce automaticamente **lo stesso file** da manifest/shard OSM e registri di fonti, senza nuovi cron o acquisizioni. QA: test offline tipizzati, pilot reale su tutte le shard, checksum replicabili, build frontend e gate qualità. Non applicare indiscriminatamente a questi dossier il gate G2 né creare SEO senza fatti sufficienti.

## 10. Grandi trekking / cammini / Alte Vie

| Metadati | Priorità | UI |
|---|---|---|
| denominazione, sigle e rete (SI, GR9, Alta Via 1/2, Translagorai), promotore | P0 | H |
| storia: ideazione, inaugurazione, significato e riferimenti documentati | P1 | B |
| regioni e gruppi attraversati, estremità, distanza e dislivelli ufficiali | P1 | K, M |
| numero tappe **ufficiali**, varianti e revisioni nel tempo | P1 | K, T |
| difficoltà massima e frequente, periodi, logistica/trasporti, rifornimenti | P1 | B |
| tappaId[], ordini, rifugi, paesi e punti di appoggio | P1 | T, M |
| descrizione narrativa verificata di ogni sezione, foto e marchio autorizzato | P1/P2 | B, V |
| note di percorribilità, restrizioni, chiusure, gestione | P0 se presenti | H |

**Layout**: hero editoriale → panoramica/metriche → storia del cammino → **elenco tappe navigabile** con filtri e riepilogo → mappa di insieme → collegamenti a rifugi/paesi → consigli logistici documentati → fonti.

**Completamento editoriale blocco 3 (28/11/2026): schede tappa e pernottamenti.** Il dataset `public/data/trekking-projects.json` ora riunisce **29 panoramiche narrative originali** e **28 articoli di tappa/variante con sequenza SAT**: 18 tappe regionali SICAI, 6 tappe principali Translagorai, 4 varianti. Fatti della fonte (codice, ordine, estremi, durata, salita/discesa, difficoltà, GPX) sono separati da descrizione editoriale in italiano, elenco dei passaggi e avvertenze; i dati mancanti non diventano zero. Ogni entità ha permalink stabile `trekking/<trek-slug>/<tappa-slug>/`, breadcrumb, previous/next della **sequenza pubblicata**, eventuale link alla variante e panoramica madre; pagine HTML generate staticamente durante il build, canonical e sitemap, con `Article` JSON-LD. Lo stesso sistema React mostra contenuti e fonti nella navigazione interattiva. **28 testi distinti** da `scripts/trekking_stage_editorial_it_v1.json`, **29 panoramiche distinte** da `scripts/trekking_project_editorial_it_v1.json`, importati nello **stesso** `assemble_treks.py` già programmato: nessun nuovo cron/scraper e nessuna geometria o tempo generata. Le tre incongruenze documentali SI C03/C07/C08 restano tracciate, non appiattite. **Punti tappa e rifugi** da `scripts/trekking_accommodations_v1.json`: ruolo `stage_start`, `stage_end`, `stage_end_area`, `route_side_alternative`, `source_named_accommodation`, `emergency_shelter_only`; tipo rifugio, bivacco o località con ricettività non identificata. Link interno solo dove il nome della struttura e la sua identità OSM/CAI sono stati **riconciliati manualmente** con una scheda già esistente: Oltradige, Contrin, Marmolada Castiglioni. Negli altri casi link alla fonte senza inventare il profilo. Il modello è valido per tutti i 29 trekking ma la lista è ancora incompleta per quelli senza dettagli pubblicati/importati: questo non deve risultare come un elenco esaustivo di pernottamenti. Bivacco ≠ struttura custodita, rifugio nominato ≠ disponibilità attuale; annotare esplicitamente chiusure storiche e stato da verificare. Nessuna relazione PAT↔SAT↔OSM è promossa a tracciato continuo sulla base della narrazione o della prossimità; **pagina ufficiale documentata non equivale a percorso navigabile verificato.** Build SEO e gate dati devono evitare URL `/undefined/` mentre gli aggiornamenti JSON sono ancora in transito, e verificare davvero 29 madri e 28 articoli autonomi prima della pubblicazione.


**Secondo passaggio sui pernottamenti documentati (28/11/2026).** Audit del dataset e verifica dei collegamenti progressivi: 29 guide, 24 tappe principali e 4 varianti SAT; navigazione precedente/successiva, 84 menzioni iniziali di alloggi e 23 link interni (19 schede uniche) controllati senza referenze irrisolte. Fonti dirette aggiuntive: Alta Via Dolomiti 3 (cinque rifugi da Dolomiti Belluno, riconciliati con cinque schede OSM esistenti; distanza di fonte aggiornata a circa 120 km), Itinerario Marchetti (cinque rifugi SAT; il secondo giorno attraversa ghiacciaio e non deve essere banalizzato come trekking ordinario), Sentiero della Pace (sei rifugi citati da Visit Trentino; alcune proposte turistiche sono varianti e non coincidono con il tracciato originale), Perimetro del Trentino (rifugi e bivacco nominati da resoconti SAT), GTA (posto tappa non gestito secondo PiemonteOutdoor) e Via Vigilius (Albergo Jocher in sintesi SAT). Sono **21 nuove menzioni documentate**, senza associare GPX, tempi, pernottamento disponibile o identità OSM per analogia. Le guide di Cammino Balteo, Via Alpina e Sentiero San Vili mantengono volutamente l'elenco strutture vuoto finché non venga acquisito un elenco specifico per tappe, senza suggerimenti per sola prossimità. Il dataset resta **non esaustivo**: i progetti senza tappa ufficiale strutturata non diventano falsamente completi per l'aggiunta di un rifugio. Verificare sempre i link in preview e i workflow esistenti, senza creare ulteriori cron.

**Acquisizione reale delle tracce delle tappe — pipeline iterativa (28/11/2026).** I 28 GPX SAT già referenziati nel registro costituiscono il primo gruppo; la pagina regionale del **Cammino Balteo** pubblica 24 collegamenti GPX indipendenti e PiemonteOutdoor documenta tappe e varianti della **GTA** suddivise in tre indici Nord/Centro/Sud. L'adapter autonomo `scripts/import_trekking_stage_gpx_v1.py` legge solo gli indici ufficiali, conserva ID stabili e verifica le geometrie *dei singoli GPX* (niente ricostruzione di sentieri, collegamento per prossimità o GPX artificiale). Archivia metadati in `public/data/atlas/official-trek-stage-harvest-v1.json`, geometrie per tappa in `public/data/trekking-tracks/<trek>/<tappa>.json` con checksum originale, parti disconnesse distinte, chilometraggio calcolato e dislivelli stimati unicamente se il GPX possiede quote sufficienti. Una risposta HTTP fallita non elimina una geometria già validata. `assemble_treks.py` unisce le tappe all'atlante esistente, assegna permalink indipendenti e precedente/successiva, mantiene la distinzione source G1 / geometria source GPX e crea schede con testo **editoriale originale generato dai soli dati tipizzati verificati**, dichiarato come template, non come racconto di campo. Il frontend carica lazy la traccia verificata di ogni tappa con la mappa condivisa; il generatore SEO riusa le stesse entità, le metriche e la navigazione, senza inventare durata, rifugi o tracciati. Questo adapter viene eseguito **nello stesso** workflow OSM già schedulato (nessun cron aggiuntivo). I 29 trekking non si considerano completi fino a verifica della sequenza di ogni singolo progetto: Cammino Balteo/GTA/SAT non equivalgono a copertura totale delle Alte Vie, Via Alpina e Sentiero Italia nazionale; numero atteso di tappe e numero di tracce realmente scaricate devono essere riportati separatamente. Il controllo della fonte regionale segnala tratti eventualmente non percorribili; una traccia GPX *non* ne garantisce la sicurezza. URL e licenze/provenienza dei dati vanno conservati nel registro dei fatti e nei crediti centralizzati, senza attribuire al sito la paternità delle geometrie originali.

**Collaudo reale GPX e contromisure SAT (28/11/2026).** La prima acquisizione è arrivata a **160 schede tappa/variante**, **144 GPX realmente scaricati e validati**: 108 GTA Piemonte (71 tappe e 37 varianti), 24 Cammino Balteo, 12 Sentiero Italia SAT; 6 GPX Sentiero Italia SAT e 10 Translagorai sono stati respinti da SAT con **HTTP 429**, non per errore di identità. La pipeline conserva i 144 file e non li retrocede; limita le successive richieste SAT a **una ogni 12 secondi** nel processo senza rallentare altri provider, finché i file mancanti siano raccolti. I GPX delle tappe non devono essere dichiarati completi se la fonte limita il download. L'interfaccia riusa `ElevationProfile` per le sole sezioni GPX in cui **ogni punto ha una quota**, senza sostituire zero a valori ignoti nel grafico. Rifugi di partenza/arrivo: link interno solo per **nome identico e unico** fra le identità locali; la mera presenza nel GPX non indica un posto letto disponibile. Un workflow marcato rosso per il fetch Overpass separato non invalida i dati GPX se sono stati pubblicati correttamente; verificare sempre registro e deploy reale.

**Catalogo integrale Sentiero Italia CAI: indice vs scheda tappa (28/11/2026).** La pagina ufficiale `https://sentieroitalia.cai.it/il-sentiero/schede-tappa/` pubblica una lunga lista di link a `/track/si-<sigla>/` con codice, partenza e arrivo; è distinta dalla sola selezione SAT regionale di 18 tappe. Il nuovo `scripts/import_cai_sentiero_italia_v1.py` acquisisce **l'indice completo in un'unica lettura** (G0), verifica coincidenza codice/URL ed estremi e memorizza tutte le voci nel registro esistente, senza creare automaticamente schede SEO vuote. Acquisisce **fino a 90 schede tappa dettagliate per esecuzione** nel workflow OSM esistente (senza cron aggiuntivi), estraendo solo fatti tecnici identificabili, durata, distanza, dislivelli, regione e comune se attestati, conservando link ufficiali e il relativo GPX se è recuperabile come file identificato. Le tappe G1 sono pubblicate solo dopo arricchimento della **propria** pagina dettagliata con estremi e almeno una metrica; tappe senza dettaglio restano in G0 e senza pagina SEO autonoma. Non duplicare le 18 tappe già descritte da SAT se la sigla coincide; l'ordine CAI originale va mantenuto per la navigazione e **non** assumere giunzioni fisiche tra regioni, varianti o tratte con estremi discordi. Testi originali Cima Becco da soli fatti tecnici, nessuna ripubblicazione letterale dell'articolo ufficiale. Un blocco di download CAI non deve eliminare tappe/GPX precedentemente validati, e il download da CDN è accettato solo per un URL esplicito della pagina ufficiale. Frequenza di ricontrollo dei dettagli GTA limitata a circa un mese quando il GPX precedente è già verificato, evitando di rifare centinaia di richieste ad ogni giro. Nota: questa integrazione copre **solo Sentiero Italia CAI**, non completa da sola gli altri trekking nell'atlante.

**Fix CAI verificato sul sito reale (28/11/2026):** l'importatore nazionale aveva prodotto `CAI index returned too few independently linked stage cards: 0` non perché la pagina fosse vuota, ma perché il runner riceveva i pulsanti in inglese (`View`) mentre il parser accettava solo `Visualizza`. La prova live in GitHub Actions ha rilevato **525 collegamenti a schede**, poi riconosciuti tutti dal parser corretto mediante URL ufficiale, codice coincidente e categoria escursionistica (esclusa MTB). È stata verificata la tappa nazionale SI Z01: partenza Chiesa della Madonna del Buon Cammino, arrivo Saltàra, distanza fonte 8,4 km; la pagina ufficiale espone `href="#"` per il pulsante GPX ma incorpora un `data-track-feature` GeoJSON usato dallo script di download. Il parser legge il GeoJSON **direttamente dall'attributo associato all'identificativo esatto**, mantenendo i segmenti disgiunti e applicando lo stesso controllo di coordinate, lunghezza, salti e checksum delle altre geometrie. La prova reale ha estratto **251 punti e 8,39 km**. Le quote zero del GeoJSON non vengono assunte come quota reale: dislivelli ufficiali e valori derivati restano distinti, e non si disegna un profilo altimetrico fittizio. L'HTML può contenere nomi dei metadati in italiano o in inglese, e i separatori delle migliaia (es. `1.222 m`) vanno trattati correttamente. Il catalogo nazionale G0 **non va dichiarato acquisito sul sito** finché la run di pubblicazione non ha scritto i suoi JSON; contare separatamente 525 link individuati, schede di tappa G1 promosse e geometrie effettive. Il collaudo live temporaneo è stato rimosso dalla CI permanente dopo la verifica, mantenendo i test di regressione offline.

## 11. Tappa trekking, variante e proposta algoritmica

| Metadati | Priorità | UI |
|---|---|---|
| trekId, stageNumber, officialStageId, nome tappa | P0 | H |
| startPlaceId, endPlaceId, intermediatePlaces[], punti d'appoggio | P1 | H, M |
| distanzaKm, ascesaM, discesaM, durata, difficoltà e data fonte | P1 | K |
| segmento della rete e connessioni geografiche verificabili | P0 se dichiarata continua | M |
| previousStageId / nextStageId, varianti documentate | P1 | B |
| acqua, rifugi, impianti e servizi utili | P1 | M, B |
| tipologia: official / documented_variant / proposed_by_algorithm | P0 | H |
| algorithmVersion, constraints, confidence, discontinuities | P0 per proposte | C, H |

**Layout**: navigazione tappa precedente/successiva, KPI, descrizione, profilo se disponibile, rifugi, mappa, fonti. **Non chiamare ufficiale una suddivisione calcolata**.

**Evidenza 27/11/2026**: import pilota della tabella SAT Sentiero Italia trentino: 18 tappe con 18 durate, 18 dislivelli negativi, 17 dislivelli positivi e 18 difficoltà. Dati da connettere al grafo, non sinonimo di itinerario concatenato e navigabile.

## 12. Vie ferrate

| Metadati | Priorità | UI |
|---|---|---|
| nome, cima/parete, punti di ingresso/uscita, avvicinamento | P0/P1 | H, M |
| difficoltà **scala originale e fonte**, esposizione, sviluppo/dislivello | P1 | K |
| tratti attrezzati, tipologia di attrezzatura (cavi, scale, staffe) se documentata | P1 | B |
| tempo avvicinamento/via/discesa e itinerario di rientro | P1 | T |
| materiale indicato dalla fonte, gestione, chiusure/restrizioni | P1/P0 | H, B |
| storia, costruttori, rifacimenti, panorami e foto | P2 | B, V |

**Layout**: difficoltà tecnica e avvisi prioritari; descrizione, logistica, collegamenti cime/rifugi, immagini. Mai dedurre sicurezza dell'attrezzatura dal solo tracciato.

**Primo rilascio reale ferrate G1/G2 (29/11/2026, PR #105).** Il G0 OSM preesistente conserva 203 *relation candidate* in un censimento delle 31.238 relazioni dell'archivio al test e un pilota Val di Fassa con 30 segmenti fisici attrezzati esplicitamente e 8 relation nominali: **non sono conteggi di ferrate uniche validate**. La pipeline indipendente `scripts/assemble_ferrata_dossiers_v1.py` promuove unicamente **quattro identità documentali G1**, riconciliate uno a uno con **ID e pagina originale del portale outdoor Val Gardena** (Magico Alverman al Col Rodella, Gran Cir, Piccolo Cir, Sas Rigais). Produce quattro **dossier informativi G2** in `public/data/atlas/ferrata-dossiers-v1.json`, con `/ferrate/` e `/ferrate/<slug>/`, stessa UI `DetailLayout`/MapLibre e sitemap solo per G2. Le denominazioni, i gradi tecnici **nella scala originale**, l'avvicinamento e il rientro derivano dai fatti delle singole schede; i testi editoriali sono originali. Le misure di distanza/dislivello/durata dell'**intero giro ufficiale** non diventano sviluppo, salita o tempo del solo cavo. Il punto cartografico è il **riferimento della scheda turistica**, non ingresso/uscita tecnica; geometrie di ferrata e connettività con rifugi/cime rimangono assenti finché non esiste un crosswalk fisico verificato. L'omonima relation OSM per Magico Alverman è solamente un candidato non promosso. **G2 non è G3 né attestazione di attrezzature sicure, apertura o condizioni attuali**: senza timestamp e fonte valida lo stato aperto/chiuso non viene inferito, nessun GPX viene ricucito. Test Python, TypeScript, Vitest, build SEO, controllo delle quattro URL e sitemap verificati dalla [GitHub Actions #46225774873](https://github.com/MatteoCurro/cima-becco/actions/runs/46225774873); codice [PR #105](https://github.com/MatteoCurro/cima-becco/pull/105). La scalabilità verso altri gestori resta soggetta a nuovi adapter di fonte, verifica di identità e quality gate per ciascuna ferrata. Non attivare un cron di G1/G2 non verificato.


**Evoluzione 29/11/2026, [PR #118](https://github.com/MatteoCurro/cima-becco/pull/118):** il registro originario di **4** dossier è diventato un corpus di **9 ferrate G1/G2** Val Gardena (quattro precedenti + Oskar Schuster Sassopiatto, Mesules, Tridentina Pisciadù, Nives/Piz Duleda, Furcela de Saslonch). Gradi letterali composti `B/C`, `C/D` preservati come da fonte, senza troncamento; i due tour Oskar Schuster ufficiali sono **una sola ferrata** con una seconda pagina-trekking di avvicinamento. Test Python, TS, SEO su 9 dossier [run #46228351547](https://github.com/MatteoCurro/cima-becco/actions/runs/46228351547) superati. G2 non certifica geometria della via, chiusure, manutenzione, né cammini effettivamente connessi.

**Espansione di fonte Trentino, [PR #119](https://github.com/MatteoCurro/cima-becco/pull/119):** ingestore G0 di **22 URL/ID di tour** ufficiali VisitTrentino, da revisione, senza promozione automatica. Il sito etichetta anche tappe pluriferrata Palaronda come “Via ferrata” e perfino il “Sentiero attrezzato degli Scaloni” come tale: separare i *tour di origine* dalle **identità tecniche di singole ferrate**, e le route di più giorni dai tratti equipaggiati. Il checksum HTML, classe di evidenza, ID di fonte e metriche del tour si tengono solo in `build/via-ferrata-g0/trentino-official`, con test e controllo delle risposte HTTP reali. L'inventario di 22 URL non implica 22 ferrate G1 né esaurisce l'insieme provinciale. La successiva estensione G2 richiede adapter con grado originale, descrizione specifica di accesso/rientro, origine del punto di fonte e controllo dell'identità; **non** dedurre dal dato G0 un sentiero navigabile.


**Estensione ufficiale Garda Trentino, 29/11/2026 (8 nuove G2).** La fonte VisitTrentino è ora ammessa **soltanto per pagine del portale con suffisso preciso `_tour_<id>`**, nome specifico, grado tecnico letterale documentato, sei metriche del giro, punto DD di partenza verificato, testo specifico e avvicinamento/rientro riconoscibili. La scala tecnica originalissima può riportare due classificazioni separate (`C T6`, `A/B T5`): preservare il grado ferrata C/A/B e l'ulteriore riferimento T separatamente, senza algoritmi di equivalenza. Nuovi record: Rio Sallagoni, Che Guevara Monte Casale, Ottorino Marangoni Monte Albano, Rino Pisetta Dain Piccolo, Colodri–Colt, Amicizia Cima SAT, Signora delle Acque Rio Ruzza, Fausto Susatti Cima Capi. **Totale 17 G1/G2** (9 Val Gardena + 8 Garda Trentino). La Susatti ha due tour documentati (Ledro, Riva) ma **una sola identità tecnica**; niente altre ferrate dedotte dalla via di rientro. Le 8 tappe Palaronda, il sentiero attrezzato Scaloni, il tour composito Laste + gallerie e le schede troppo sottili senza grado/metriche restano fuori dal rilascio G2. Coordinate ufficiali = **punto di partenza del tour**, mai geolocalizzazione dell'attacco tecnico. Geometria certificata, attacchi/uscite, scarichi, stato di sicurezza, apertura e collegamenti ad altre entità sono **ancora null/false**. Il rilascio è documentale, non un routing per ferrata.


**G0 geometrico OSM a segmenti fisici, 29/11/2026 (PR #131).** Per superare il confronto puramente nominale fra le 17 ferrate G2 e la rete OSM, `scripts/audit_ferrata_osm_physical_ways_g0_v1.py` recupera in batch limitati la fonte primaria `api.openstreetmap.org/api/0.6/relation/<id>/full`. Verifica identità relazione, singoli way diretti e relativi node ID; include come **prova geometrica G0** solo i way con `highway=via_ferrata`, `via_ferrata` oppure `via_ferrata_scale` espliciti **sul way**. `route=via_ferrata` sulla relazione non trasforma i suoi sentieri ordinari in ferrate. Composizione solo per node ID identici, senza snap geografico; lunghezze calcolate dalla polilinea OSM sono misure geometriche derivate, **non** sviluppo di cavo verificato. L'audit reale [Actions #46232638284](https://github.com/MatteoCurro/cima-becco/actions/runs/46232638284) ha esaminato 17 G2 e 210 candidate relation OSM G0, restituito **3 coppie nome G0** (Amicizia/Cima SAT, Fausto Susatti/Cima Capi, Magico Alverman/Col Rodella), recuperato tutte e 3 senza errori e rilevato **4 way fisici con tag ferrata**. Il Magico Alverman ha 2 componenti separate nel sotto-grafo dei soli way tecnici espliciti: nessuna linea di congiunzione fittizia. I quattro OSM way ID sono congelati in `data/snapshots/ferrata-osm-way-evidence-2026-11-29-g0.json`, con attribuzione ODbL, origine fonte ufficiale e nessun dato di sicurezza corrente. La geometria integrale e i checksum restano nell'artifact source-only `build/via-ferrata-g0`, non nel pubblico. **0 crosswalk di identità ufficiale↔OSM verificati, 0 ingressi/uscite tecnici certificati, 0 GPX pubblicati, 0 nuove G3**: per promuovere serve confronto indipendente con la geometria del *medesimo tour ufficiale* e verifica dei tratti tecnici, non prossimità al punto di partenza turistica. I nodi con tag `via_ferrata=start/end` sono solo indizi di fonte, non verifica sul campo.


**Censimento regionale fisico G0 collaudato (PR #134; [run #46233981238](https://github.com/MatteoCurro/cima-becco/actions/runs/46233981238)).** Il motore `scripts/audit_ferrata_osm_regions_g0_v1.py` riusa `fetch_pilot` e `normalize` dell'importatore OSM canonico su tre riquadri bounded, che comprendono i **punti turistici** delle 17 guide ma non necessariamente la loro intera via tecnica: Val Gardena `46.47,11.65,46.65,11.89`; Garda Trentino nord `45.95,10.78,46.13,11.02`; Garda Trentino sud `45.80,10.80,45.96,11.04`. La prova reale ha acquisito **3/3 bbox senza errori**, con **45 + 16 + 17 = 78 osservazioni di way ferrata fisicamente taggati**, ridotte a **75 ID way distinti** (3 way osservati su due riquadri). L'iniziale fail della deduplicazione è stato ricondotto al modo in cui il grafo fisico canonico divide i way in *span* diversi ai nodi di intersezione in base al contesto del bbox: l'algoritmo ricostruisce il **way originale solo dagli indici di span e dagli ID nodali OSM esatti**, poi confronta la geometria e i tag degli originali, non prova a unire linee per prossimità. La revisione per raggio dal punto ufficiale del tour produce **204 coppie capped a 12 per dossier** (quindi non 204 ferrate identificate); **15** di queste hanno anche somiglianza significativa del nome su **8 dossier ufficiali**, ma tutte restano `sameAsVerified=false`, senza percorso o accesso tecnico. Snapshot permanente **senza geometrie navigabili**: `data/snapshots/ferrata-osm-regional-way-evidence-2026-11-29-g0.json`, con 75 ID, 15 indizi nominali e checksum dei 3 estratti sorgenti (ODbL). Full output e raw di ciascuna fonte in [artifact QA G0](https://github.com/MatteoCurro/cima-becco/actions/runs/46233981238/artifacts/15298909484). **0 nuovi collegamenti G1, 0 G2/G3, 0 geometrie autorizzate al routing.** Prossimo gate: recupero lecito della geometria del tour realmente pubblicata dal gestore, confronto con i singoli way e verifica indipendente dell'identità; GPX dell'intero tour non prova lunghezza o sicurezza dei cavi. Nessun cron sistematico sulle API pubbliche.


**Batch indipendente Cortina (29/11/2026, G0; PR #151).** Il portale ufficiale `cortina.dolomiti.org` pubblica tre pagine di indice comprendenti **26 tour distinti**: 22 etichettati come vie ferrate, 3 sentieri attrezzati e 1 itinerario composito. Un solo adapter di fonte `scripts/audit_ferrata_cortina_listing_g0_v1.py` censisce l'intero indice, e `scripts/audit_ferrata_cortina_details_g0_v1.py` segue esclusivamente **link originali alla navigazione tra articoli** (`PRECEDENTE/SUCCESSIVO`, normalizzando gli URL neutralizzati senza prefisso `it`). La run [#46245541071](https://github.com/MatteoCurro/cima-becco/actions/runs/46245541071) ha convalidato **26/26 articoli**, 26/26 identità documentali corrispondenti al listing, 22 articoli con punti d'appoggio testuali e 0 errori. ID/URL originali e classe qualitativa sono congelati in `data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json` e dettagli non pubblici nei report sotto `build/via-ferrata-g0`. Le classi **Ferrata facile/intermedia/per esperti** sono una *scala qualitativa della fonte* e **non** diventano A-F senza prova. Partenza/arrivo, luoghi d'appoggio e numeri di sentiero sono **citazioni documentali** G0: non verificano attacco/uscita tecnica, accesso, rifugio CAI, routing né `previous_stage`/`next_stage`. La relazione fra due pagine adiacenti nell'interfaccia della fonte non è una relazione spaziale fra due ferrate. Nessun nuovo G2/SEO/GPX da questo blocco fino a gate specifico sulla qualità delle schede.

**Consultazione documentale Cortina G0 noindex (29/11/2026, PR #153).** Il registro ufficiale di 26 documenti identificati, accertato nel censimento G0 (PR #151), è consultabile anche tramite **pagine di riferimento bibliografico** `/ferrate/fonti/cortina/<slug>/`, distinte dalle schede geografiche `/ferrate/<slug>/` riservate ai 17 G2. Questa consultazione serve a rendere accessibili a scala massiva **metadati originali di fonte** (durata/dislivelli/quote del **tour**, categoria qualitativa **non convertita**, partenza/arrivo e luoghi citati **testuali**), senza trasformare il documento in un'**entità Atlas G0 georeferenziata** in violazione dei gate §31: **nessun marker o mappa posizionale se manca una fonte geometrica congruente**. Ogni documento di fonte è `noindex,follow`, **non** entra in sitemap, non alimenta schema.org Route/TouristAttraction e non si presenta come G1/G2. La coincidenza nominale di un rifugio o passo resta un candidato di relazione, non un link di raggiungibilità. Lo stesso `DetailLayout` della sezione ferrate rende la pagina, senza replicare una navigazione. **Promozione solo dopo verifica indipendente di posizione/identità e qualità G1/G2.**


**GPX originali APT Garda Trentino: G0 di geometria tour, 29/11/2026 ([PR #136](https://github.com/MatteoCurro/cima-becco/pull/136); [run live #46236742096](https://github.com/MatteoCurro/cima-becco/actions/runs/46236742096)).** Il registro `scripts/ferrata_gardatrentino_apt_gpx_g0_v1.json` mappa **9 schede APT con download Outdooractive di tour completi** sulle **8 identità G2 Garda Trentino**: otto giri principali riconciliati all'ID VisitTrentino, più **un secondo tour Fausto Susatti da Riva del Garda**, distinto dalla partenza da Ledro. L'adapter `scripts/audit_ferrata_apt_gpx_g0_v1.py` riusa l'estrazione ufficiale H1/metriche e il parser GPX canonico; verifica corrispondenza degli ID, link scaricabile, sei metriche indipendenti dell'intero tour, integrità SHA-256, lunghezza e riferimento geografico. La prova reale ha acquisito **9 GPX validi su 9 schede, 8/8 primarie, zero errori**, senza creare file in `public/` e senza generare nuove G2/G3. **I GPX sono dell'intero giro, non lo sviluppo del tratto attrezzato**; il materiale sorgente/coordinate è limitato a `build/via-ferrata-g0/` e artifact QA con scadenza, senza redistribuzione o diritti per il pubblico attestati. La fase successiva `scripts/review_ferrata_apt_osm_overlap_g0_v1.py` confronta i GPX completi solo con i **way OSM esplicitamente taggati come ferrata** provenienti dall'audit regionale, misurando prossimità entro 85 m e raccogliendo **candidati G0** corredati da fonte. Un riscontro di geometria, perfino forte, **non prova identità ufficiale↔OSM, attacchi/uscite, continuità di cavo, stato, sicurezza o diritto a un GPX pubblicabile**: nello stesso giro possono ricadere ferrate vicine, sentieri di rientro e uscite d'emergenza. Nessuna inferenza di grado o routing, nessun nuovo cron né pubblicazione automatica.

**Scalabilità delle fonti e relazioni G0 (29/11/2026, batch universale).** Vietati gli adapter per singole ferrate o per gruppi arbitrari di cinque: discovery dall'indice del **provider familiare** (Val Gardena, VisitTrentino, Garda Trentino e nuove famiglie quando necessarie), identificativo della pagina/tour, validatore per formato e fonte, registro normalizzato con dedup delle varianti e gate per identità tecnica. Il discovery source-only `scripts/discover_ferrata_source_families_g0_v1.py` conserva anche risultati vuoti da listing dinamici o incompleti: un link di tour è un candidato G0, non una nuova ferrata G1/G2. L'estrattore trasversale `scripts/audit_ferrata_atlas_relations_g0_v1.py` fa il join di tutti i `sourceNamedPlaces` ufficiali con **ID canonici stabili** di cime, rifugi, bivacchi, comuni, località e valichi; conserva gli omonimi, i mancanti, i ruoli e le fonti, e legge riferimenti SAT letterali. Una citazione ufficiale di rifugio/cima è un fatto documentale, ma il match nominale non verifica ancora che sia la stessa entità Atlas, né `near`, `ascends_to`, `accessible_from`, `passes_through`, attacco/rientro, collegamento fisico o percorso. Queste relazioni entrano in `relations[]` e diventano link UI bidirezionali **solo dopo controllo dell'identità, del ruolo e della prova topologica/documentale adeguata**. Entrambi i pipeline G0 sono indipendenti dagli importer di rifugi/sentieri e scrivono solo in `build/via-ferrata-g0`, con test e report per fonte e nessuna SEO o cron implicito.


**Registro ufficiale Veneto e cronologia delle riclassificazioni (29/11/2026, G0, PR successiva).** La fonte normativa regionale è indipendente dai tour turistici: l’**Allegato C DGR 952 del 22/06/2016** contiene **54 denominazioni storiche**, con gruppo montuoso, comune, località testuali d'inizio/fine e numeri di sentieri di accesso; **Decreto 188/25-07-2022** documenta **3 riclassificazioni da ferrata a sentiero attrezzato** e **5 nuove voci regionali**; la **DGR 2026** dichiara **55 ferrate correnti** ma **non** costituisce un elenco nominale completato tramite la semplice somma di 54-3+5 (modifiche intermedie/territoriali da ricostruire). Snapshot storico completo `data/snapshots/ferrata-veneto-registry-2016-2022-history-g0-v1.json`, audit `scripts/audit_ferrata_veneto_register_g0_v1.py` e confronto solo G0 fra documenti Cortina e provvedimenti. Il registro 2022 classifica **Ra Gusela come sentiero attrezzato**, pur essendo presentata come 'via ferrata' dal catalogo turistico; la voce **Ferrari alla Bujela e Ra Pegna** designa una sola denominazione amministrativa per **due documenti turistici distinti**, senza automatismo di due identità tecniche; **Sottotenente Mario Fusetti** ha comune di fonte **Livinallongo del Col di Lana** e non va assegnata a Cortina solo perché il portale ospita il suo tour. La responsabilità amministrativa delle ferrate è comunale ai sensi dell'art.48 bis, non va confusa con manutenzione specifica del CAI. **I codici dei sentieri, punti testuali e nomi dei rifugi restano citazioni documentali**; non provano accessibilità, stato corrente, geometria, attacco, raccordo al grafo SAT né sicurezza. Il censimento Veneto 2026 per nomi rimane non completato fino a riconciliazione dei provvedimenti; non aggiungere 55 G1/G2 automaticamente. Source-only sotto `build/via-ferrata-g0`, niente pubblicazione SEO o cron non verificato.


**Riconciliazione documentale Veneto↔Cortina dell'intero repertorio, 29/11/2026 (G0, batch completo).** `scripts/reconcile_ferrata_veneto_cortina_batch_g0_v1.py` riusa senza duplicazioni l'audit legale Veneto G0 e il registro Cortina originale: confronta **tutte le 54 voci amministrative storiche del 2016 e tutti gli 8 eventi del 2022** con tutti i **26 documenti turistici Cortina**, mantenendo nel dossier di revisione anche le voci senza riscontro; 62×26 = 1.612 confronti nominali documentali, non 1.612 ferrate. Il [collaudo CI G0 #46254379185](https://github.com/MatteoCurro/cima-becco/actions/runs/46254379185) ha restituito **25 coppie candidate relative a 23 righe normative**, 39 righe senza abbinamento Cortina, 4 confronti curati 2022 conservati, test offline tutti verdi e nessun nuovo arco verificato. Gli abbinamenti sono esclusivamente *indizi di revisione* distinti in corrispondenze lessicali / varianti ortografiche possibili, con conservazione separata dei **quattro confronti manuali 2022 già documentati** e degli URL originali. La cronologia 2016/2022 non sostituisce l'elenco nominale 2026 (la Regione dichiara 55 ferrate correnti, ma le identità del registro attuale non sono state ricostruite). In particolare **Ra Gusela** resta riclassificata a sentiero attrezzato nell'atto 2022; **Bujela e Ra Pegna** restano due documenti a fronte di una denominazione regionale, non due identità automaticamente dedotte; **Fusetti** mantiene il comune amministrativo originale di Livinallongo. Anche un nome esatto, un'apparente variante ortografica o una citazione dello stesso posto **non** sono prova di identità fisica, posizione, attacco/uscita tecnica, stato di manutenzione, percorso o collegamento al grafo. Il report è deterministico, confinato a `build/via-ferrata-g0/veneto-cortina-batch-review/review.json`, protetto da test d'integrità, differenze di fonte, deduplicazione e gate fail-closed nel workflow `ferrata-veneto-cortina-batch-reconcile-g0-v1.yml`: **0 G1/G2, 0 sameAs verificati, 0 link percorribili, 0 SEO, nessun cron**. Step successivo: integrare l'elenco nominale normativo corrente o una fonte primaria territoriale indipendente con identità/coordinate congruenti e un riscontro geometrico dei tratti tecnici; solo dopo review promuovere in blocco le schede eleggibili, senza usare vicinanze come percorsi.


**Amplificazione nazionale delle fonti ferrate (29/11/2026, G0, nuovo batch).** Vengono distinte **quattro sorgenti complementari** senza mai sommare i record come ferrate uniche: (1) **OSM Italia via export SQLite OpenClimbing** (`scripts/import_ferrata_openclimbing_italy_g0_v1.py`), recuperando dalla **stessa** copia già scaricata per falesie `climbing_features WHERE countryCode='it' AND type='ferrata'`; conserva tutti gli ID originali, inclusi way fisici esplicitamente taggati, relation documentali e node che potrebbero essere marker d'attacco, gradi `via_ferrata_scale` letterali, indizi di geometria *solo per way* e membership esatta senza inventare continuità o ferrate duplicative. Snapshot G0 fonte consultabile `public/data/atlas/ferrata-openclimbing-italy-source-g0-v1.json`, senza nuove pagine SEO o GPX, distribuito **solo se il QA settimanale dello stesso export OSM passa**; OpenClimbing è un derivato OSM ODbL, **non** conferma indipendente d'identità. (2) **VieFerrate.it**, un'unica famiglia di fonte HTML pubblica (`scripts/import_vieferrate_historical_source_g0_v1.py`) che visita gli **interi tre indici** `/relazioni.html`, `/relazioni-2.html`, `/relazioni-3.html` e poi tutte le relazioni raggiungibili, con pacing e report fail-closed: importa solo URL/ID, nome di fonte, gruppo, intestazioni e indicatori strutturali dei paragrafi; **non** copia testi, immagini, foto, commenti, valutazioni di utenti, descrizioni protette o condizioni di sicurezza. La presenza della dicitura Creative Commons sul sito non identifica da sola variante/diritti sulle singole immagini o sui contributi; non asserire di poter ripubblicare tutto. Il corpus `ferrata-vieferrate-historical-source-g0-v1.json` diventa dato G0 pubblico **solo dopo audit 3/3 indici e inventario completo dei link: dettagli effettivamente verificati e singoli link non raggiungibili devono essere contabilizzati e qualificati separatamente; il mancato recupero di una scheda non elimina l'identità documentale G0, ma non autorizza metadati non letti**. (3) **Regione Veneto DGR 952/2016 Allegato B**: `data/snapshots/ferrata-veneto-equipped-trails-2016-g0-v1.json` contiene **28 sentieri attrezzati storici**, con numero di fonte, gruppo dove verificato, comune, estremi e riferimenti sentieristici, **distinti** dalle 54 *vie ferrate* storiche dell'Allegato C. L'audit `scripts/audit_ferrata_veneto_equipped_trails_2016_g0_v1.py` conserva gli indizi con Cortina ma non confonde sentiero attrezzato con ferrata, categorie 2016 con stato 2026, numeri di sentiero con connessioni fisiche. Un gruppo non ricostruibile con certezza dalla trascrizione resta `null`. (4) **Outdooractive Data API v2**: API ufficiale `https://api-oa.com/api/v2/project/<project>/contents` con parametri `type=tour, typeFields=id,lastModifiedAt,importKey, startIndex,count,format=json,key=<key>`; **richiede key e project**, e restituisce tour del contenitore autorizzato, *non* tutti i tour geografici italiani né ogni ferrata presente sul portale. `scripts/audit_outdooractive_api_project_tours_g0_v1.py` prevede paginazione controllata e prova con chiavi demo pubblicate nella documentazione, output solo `build/via-ferrata-g0/`, nessun testo/GPX/media né chiavi nel report. Prima del bulk di contenuti G2 o link Atlas servono credenziali/scope e diritti espliciti, categoria ferrata e corrispondenza identità/coordinate separate da tour compositi. **Tutti i quattro canali rispettano il §12: 0 promozioni G1/G2 per sola esistenza nella fonte, 0 routing/sicurezza inferiti; fonte, data e ID per ogni indizio.** Evitare nuovi downloader Overpass e non attivare cron aggiuntivi per provider non validati.
---

## 13. Aree di arrampicata e distretti

| Metadati | Priorità | UI |
|---|---|---|
| nome e perimetro geografico, comuni/valle | P0 | H, M |
| elenco falesie, settori, aree boulder, multipitch, palestre vicine | P1 | M, B |
| tipi di roccia prevalenti, esposizioni, varietà di gradi, stagioni | P1/P2 | K, F |
| storia dell'arrampicata, personaggi, chiodatori e fonti | P1/P2 | B |
| accessi, trasporti, servizi e restrizioni territoriali | P1 | M, H |
| fotografie panoramiche e mappe di settore con licenza | P2 | V |

**Layout**: pagina distretto con filtri, mappe e schede figlie; non simulare numero vie se alcune fonti non censiscono tutte le linee.

## 14. Falesie e pareti

| Metadati | Priorità | Fonti | UI |
|---|---|---|---|
| falesiaId, nome, areaId, nome locale, sottotipo crag/parete | P0 | OSM, OpenClimbing, OB | H |
| coordinate, quota baseM, esposizione azimuth, altezza parete | P1 | OSM, fonti | K, M |
| roccia/litologia, stile placca/verticale/strapiombo/diedro/tetto/fessura | P1 | fonti locali | B, F |
| settori[], routesCountKnown, gradesDistribution e scale | P1 | catalogo vie, senza stima | K, T, G |
| orientamento/sole e ombra, stagionalità, asciugatura solo documentata | P1/P2 | fonti territoriali, meteo con prudenza | B, G |
| avvicinamento, parcheggio, accessi consentiti e trasporti | P1 | OSM, OFF, relazioni | B, M |
| manutentore/responsabile chiodatura e data verifica | P1/P2 | OFF, chiodatori | B |
| attrezzatura tipica, accesso per famiglie, servizi | P2 | fonti documentate | B |
| divieti, nidificazione, settore chiuso, dati e scadenza | P0 se esistono | Enti parco/comuni | H |
| storia, prime aperture, foto/settori, topo **solo autorizzata** | P1/P2 | archivi, WC, autori | B, V |

**Layout**: hero roccia verificata → esposizione/roccia/vie/gradi → **settori** → lista vie filtrabile → accesso e parcheggio → avvisi → storia → media e mappe.

## 15. Settori di falesia

| Metadati | Priorità | UI |
|---|---|---|
| sectorId, cragId, nome, aliases, ordine nella guida | P0 | H |
| posizione e orientamento locale, altezza, roccia e ombra | P1 | K, M |
| numero vie censite, lunghezze min/max, intervallo/distribuzione gradi | P1 | T, F |
| difficoltà d'accesso, condizioni particolari, servizi vicino | P1 | B, M |
| restrizioni specifiche e date, topo autorizzate/foto settore | P0/P2 | H, V |

**Layout**: testata compatta, elenco vie come contenuto principale, cartografia del settore, informazioni locali.

## 16. Via di arrampicata monotiro

| Metadati | Priorità | UI |
|---|---|---|
| routeId, sectorId, cragId, nome, numero sulla guida | P0 | H |
| grado originale + gradeSystem + gradeSource; eventuali varianti documentate | P1 | K, F |
| routeLengthM, stile: sport/trad/mixed/toprope, inclinazione | P1 | K, T |
| **boltingType** (spit/fix/resinati/trad/mista), manutenzione datata | P1 | T |
| **boltsCount** = punti intermedi dichiarati e conteggio originale | P1 se disponibile | T |
| **quickdrawsRecommended** **solo da fonte esplicita**, non da boltsCount | P1 se disponibile | T |
| **anchorType**, sosta e calata **come riportate**, senza certificazione | P1 se disponibile | T |
| ropeLengthRecommendedM esplicitamente dichiarata | P1 se disponibile | T |
| friend, dadi, fettucce, materiale extra dichiarato | P1 se disponibile | T |
| stile di scalata, continuità, boulderosa, note tecniche autorizzate | P2 | B |
| apritori, prima libera, data, richiodature e storia | P2 | B |
| avvisi datati, chiusure, roccia o chiodatura segnalate | P0 se esistono | H |
| media della via specifica, topo autorizzata con fonte/licenza | P2 | V |

**Layout**: grado, lunghezza e stile → tabella **protezioni/rinvii/sosta/corda** con campi mancanti marcati «Non disponibile» → contesto e storia → settore e vie vicine. **Numero di spit ≠ numero di rinvii**. Dato assente ≠ via con 0 spit.

### Topo fotografica versionata M3 (30/11/2026)

**Modello e identità:** `photoId` = nome del file Commons verificato, con autore/licenza
nel manifest G1; `routeId` = identità canonica della via; `segmentId` =
identità locale del tratto del disegno, `anchorId` = riferimento
grafico a una sosta condivisa, **non** a un ancoraggio fisicamente verificato.
Una fotografia può contenere molte linee, nell'ordine `displayOrder`
autonomo rispetto all'indice delle vie. Non far derivare un nuovo `routeId`
dal nome, dai pixel o dalla prossimità fra linee.

**Geometria:** `x,y` sono numeri in [0,1] relativi alla **fotografia originale**,
non longitudine/latitudine. Curve SVG, marker A/B/P/S/U, tratteggi, snap fra
soste e ritaglio `crop={x,y,width,height}` restano metadati fotografici:
il ritaglio non cambia i pixel o le coordinate sorgente. `assetVersion`
registra la versione dell'immagine usata come riferimento; un'immagine
sostituita richiede nuova verifica dell'allineamento. Touch/pinch, pan e
viewport non alterano il documento.

**Versioni e diritti:** `src/lib/climbingTopoV2.ts` valida e mantiene lo
schema `cimabecco.climbing-photo-topo-draft.v2`, con ponte di sola
compatibilità verso il tag OSM `wikimedia_commons:path` v1. Le
informazioni v2 aggiuntive non sono proiettate nel formato v1.
I documenti proposti sono **bozze private**, salvate in
`climbing_topo_drafts` con revisioni append-only
`climbing_topo_draft_revisions` sullo stesso Supabase Cima Becco,
RLS `auth.uid()=user_id`, controllo di concorrenza per revisione e
nessuna pubblicazione automatica. Undo/redo è locale; ripristinare una
versione storica richiede un nuovo salvataggio, mai una sovrascrittura
silenziosa. Solo un processo editoriale successivo, separato e
autorizzato, può aggiornare il manifest pubblico G1, verificando
identità via↔foto, coordinate, diritti e sicurezza.

**Componenti riusabili:** `ClimbingTopoCanvas` è il solo motore SVG:
`ClimbingTopoEditorV2` lo monta nei dossier fotografici pubblici dopo
login; `ClimbingTopoDraftEditor` conserva la compatibilità con
l'editor v1 ma riusa lo stesso motore. Non aggiungere canvas paralleli
o copiare codice GPL/AGPL dai riferimenti OSS. UI responsive senza
doppio scrolling; aria-label sui marker e comandi di tastiera; immagini
solo autorizzate con fonte e licenza persistenti.

### M4 — fonte per campo, contesto ereditato e GIS verificato (30/11/2026)

**Contratto per attributo:** `explicit` (valore proprio con `factProvenance`),
`inherited_context` (valore fonte di un antenato G1 indicato per ID/nome/tipo)
oppure `unknown` (valore assente). Metadati della fonte:
`sourceProvider`, `sourceUrl`, `sourceEntityId`, `method`, URL di riscontro
opzionali, data `observedAt` e `sourceLicense` se documentati.
La presentazione di un attributo ereditato deve sempre qualificarsi come
**contesto di falesia/settore, non fatto individuale**. Gli originali G1
non si sovrascrivono; gli aggiornamenti community hanno origine distinta.

**Ereditarietà consentita:** la roccia/litologia e l'orientamento **della
parete/zona** possono essere presentati come contesto del discendente.
Indicazioni generali di chiodatura possono essere contesto soltanto per
falesie/settori, mai prova della protezione sulla via. Un valore esplicito
del figlio prevale sul contesto. È vietato attribuire automaticamente alla
via **grado, lunghezza, numero spit, rinvii, pitch, soste, chiodatura,
posizione d'attacco, condizioni o permesso d'accesso** del suo antenato.
`null` non equivale a zero e una fonte mancante non diventa verificata
per prossimità. Dati di accesso del padre non confermano accesso consentito
alla singola via. Le note community approvate sono marcate separatamente
dalla fonte G1.

**GIS distinti per semantica:**
- `verifiedSectorEnvelope` descrive un *inviluppo illustrativo*
  `geometryStatus=illustrative_computed`, `boundaryVerified=false`,
  `sourcePointMethod=independently_verified_route_nodes` e
  `evidenceRouteIds[]`. Minimo **tre vie distinte con punti georeferenziati
  e indipendenti**, senza outlier. Non interpretare il poligono come limite
  ufficiale di proprietà/settore né come perimetro di sicurezza.
- `climbing-approach-verified-v1.json` è un **manifest facoltativo G1**,
  mantenuto separato da vie e tracciati fotografici. Ogni linea ha
  `id=osm:way:*`, `siteId`, eventuale `sectorId` verificato come
  discendente, `geometry=LineString` WGS84 GeoJSON [longitudine,
  latitudine], `sourceTag=path=climbing_access`, URL way originale,
  `proofOfSiteMatch` verificato, `reviewedAt`, licenza ODbL e
  `accessAssured=false`, `isOfficialTrail=false`.
  Un sentiero comune `highway=path`, una linea di arrampicata OSM
  `climbing=route`, la coincidenza di coordinate o un collegamento
  al sito non dimostrato **non** bastano. Senza manifest G1 la mappa
  non renderizza nessuna geometria d'accesso.
- La mappa MapLibre resta quella condivisa, con layer separati per
  linee d'accesso documentate (turchese tratteggiato), punti via originali
  e inviluppi di settore illustrativi. Non dichiarare percorso ufficiale,
  sicuro o aperto, e non instradare automaticamente verso le vie.

Il dettaglio usa `ClimbingSourceFact` per qualificare campo e origine
senza creare layout divergenti e rimanda al repertorio centralizzato
`/fonti-e-crediti/`. Lo schema e il parser G1 sono additive-only:
nuovi campi orientamento/accesso richiedono provenienza verificata e
**nessun** backfill inventato dei manifest precedenti.

## 17. Via multipitch sportiva e trad di falesia

Include tutti i campi della via monotiro più:

| Metadati | Priorità | UI |
|---|---|---|
| mountainId, wallId, routeId e attacco documentato | P0/P1 | H, M |
| sviluppo totaleM, dislivello, pitchCount documentato | P1 | K |
| grado max e **grado obbligatorio** distinti, scala originale | P1 | K |
| impegno globale e stile (sport, trad, alpinistica, mista) | P1 | K, B |
| materiale complessivo indicato, tipo di corde documentato | P1 se disponibile | T |
| sequenza pitches[] con note di singolo tiro, discese e soste | P1 | T |
| avvicinamento, discesa, calate, possibili ritirate documentate | P1 | B, M |
| prima ascensione/libera e chiodatori, richiodature | P2 | B |
| topo e immagini parete **con licenza specifica** | P2 | V |

**Layout**: hero della parete, KPI tecnici, **tabella interattiva L1…Ln**, materiale complessivo, storia, accesso/discesa, mappa e fonti. La UI distingue grado max, grado obbligatorio e gradi dei singoli tiri.

### 17.1 Via alpinistica — entità autonoma `alpine_route`

Non è una via di falesia: nessun parent falesia obbligatorio. Anche una via
multipitch può essere alpinistica; contesto, attività documentata e fonte
determinano la classificazione, non il numero di tiri. Casi misti in revisione.
Identità e permalink indipendenti, `/vie-alpinistiche/`.

| Metadati | Priorità | UI |
|---|---|---|
| ID, titolo, attività, fonte e attribuzione | P0 | H, C |
| Avvicinamento, salita, rientro, materiale, storia | P1 | B |
| Quota, dislivello, sviluppo, difficoltà originale, orientamento, impegno | P1 se documentati | K |
| Tiri, attacco, topo, traccia originale | P1/P2 se documentati | T, M, V |
| Cima di destinazione verificata, evento prima ascensione e partecipanti | P1 | M, B |

Relazioni canoniche: `destination_summit` (via → cima effettivamente
raggiunta, non mera prossimità); `ascension_via` (evento → via),
`ascension_of` (evento → cima), `participant_in` (persona → evento).
Non inferire partecipanti dagli autori del documento. Paesi vicini derivati
geograficamente, non archi persistenti. Una via priva di traccia resta dossier,
mai itinerario navigabile. Riutilizzare DetailLayout e componenti tecnici.

### 17.2 Sci alpinismo — entità autonoma `ski_tour`

Distinta da escursionismo estivo, ciaspole, ferrata e via alpinistica.
Attività sorgente skitouring; combinazioni tecniche ambigue in revisione,
senza duplicare il documento. Permalink `/sci-alpinismo/`.

| Metadati | Priorità | UI |
|---|---|---|
| ID, titolo, attività, fonte, attribuzione | P0 | H, C |
| Avvicinamento, salita, discesa, materiale | P1 | B |
| Dislivello positivo/negativo, lunghezza, quote, tempi | P1 se documentati | K |
| Difficoltà sciistica, esposizione, scala originale, orientamento | P1 se documentati | K, F |
| Traccia originale e distinzione salita/discesa quando disponibile | P0 per navigabilità | M |
| Cima effettiva di destinazione e rifugi documentati | P1 | B, M |

Nessuna geometria inventata; senza traccia valida solo dossier privato.
Condizioni nivologiche separate e datate, mai inferite dal testo statico.
Riutilizzare DetailLayout, altimetria e mappa. Paesi vicini dinamici.

Per entrambe le famiglie e tutti gli import futuri: italiano come unica
lingua editoriale finale, preferenza per testo italiano per campo,
registro lingua originale/indice locale/stato traduzione; eliminare copie
di lavoro estere dopo bonifica conservando fonte privata, licenza e hash.
UUID batch, giornale delle operazioni, identità canoniche stabili e
annullamento selettivo; patrimonio precedente punto zero. Prima
pubblicazione subordinata a riconciliazione, qualità, licenza e adapter.

## 18. Singolo tiro e singola sosta

| Metadati | Priorità | UI |
|---|---|---|
| routeId, pitchNumber, pitchLengthM, originalGrade/system | P0/P1 | T |
| stile e passaggi caratteristici documentati | P2 | T |
| numero punti fissi **del tiro**, protezioni integrative | P1 se disponibile | T |
| quickdrawsRecommended del tiro, **solo se dichiarati** | P1 se disponibile | T |
| belayId, anchorType, sosta/calata documentate | P1 se disponibile | T |
| eventuale scorrimento corda, difficoltà aggiuntive e avvisi | P2/P0 | T |
| foto/topo di tiro autorizzata, editore e data | P2 | V |

**Non generare pitch sintetici** per monotiri per riempire tabelle. Una sosta non è automaticamente sicura perché presente nel database; eventuale «ultimo controllo» richiede una fonte qualificata.

## 19. Boulder outdoor: area, blocco, problema

**Area**: nome, accesso, roccia, stagionalità, parcheggi, restrizioni, blocchi e fotografìe (P1).  
**Blocco**: posizione, altezza, orientamento, roccia, caratteristiche atterraggio se documentate (P1).  
**Problema**: nome, linea, posizione sul blocco, grado originale Fontainebleau/V, sit/stand, first ascent, altezza, uscita, passaggi, crash-pad **solo se dichiarati**, media e divieti (P1/P2).

**Layout**: overview area → gradi e settori → catalogo blocchi → problemi con filtro per grado e stile → accessi e divieti. Non usare scale sportiva francese e boulder Font come equivalenti.

## 20. Palestre di arrampicata indoor

| Metadati | Priorità | Fonti | UI |
|---|---|---|---|
| nome, indirizzo, coordinate, telefono, sito/social | P0 | OSM, OFF | H, M |
| discipline boulder, lead, speed, top rope, auto-belay | P1 | OFF | K, F |
| pareti, altezza, mq, numero linee/prese se documentati | P2 | OFF | T |
| MoonBoard/KilterBoard/spray wall, palestra pesi, servizi | P1/P2 | OFF | B |
| orari ordinari/festivi e ultimo controllo | P1 | OFF | H |
| ingresso singolo, abbonamenti, noleggio, prezzi con validità | P1/P2 | OFF | T |
| corsi e target, istruttori qualificati se dichiarati, **eventi identificati e datati** | P2 | OFF/FASI | B |
| accessibilità, docce, parcheggi, bar/ristoro | P1 | OFF/OSM | B, M |
| società/associazione FASI, **non equivalente alla sede fisica** | P2 | FASI | C, B |
| foto/brand ufficiale, aggiornamenti del gestore autorizzati | P2 | OFF | H, V |

**Layout**: contatti/orari, discipline, servizi, prezzi aggiornati, corsi/eventi, falesie vicine e mappa. **Palestra fisica ≠ associazione/società FASI**: possono essere collegate con relazione gestita da fonte, mai automaticamente fuse. Le vie indoor sono entità effimere versionate con data tracciatura, rimozione e stato; non generare nuove pagine SEO per singole prese, blocchi e vie. Le salite degli utenti restano log community separati.

---

## 21. Persone, storia dell'alpinismo, vie e prime ascensioni

| Metadati | Priorità | UI |
|---|---|---|
| personId, nome, pseudonimi, date e luoghi di nascita/morte | P0/P1 | H |
| professione/ruolo montano attestato e disciplina | P1 | K |
| città di residenza o luogo attività con relazione **documentata** | P1 | B, M |
| biografia, cronologia, ascensioni/aperture/prime libere | P1/P2 | B, T |
| associazioni, compagni, scuole, rifugi o vie intitolate | P2 | B |
| fotografie storiche, citazioni brevi attribuite, bibliografia | P2 | V, C |

**Layout**: profilo biografico e timeline delle imprese, vie e montagne collegate, luoghi documentati. Filtrare per figure realmente legate alla montagna, non celebrità generiche della stessa provincia.

**Due livelli distinti:** nella scheda del comune si presentano relazioni G1 verificate (nome, ruolo, tipo di legame, eventuale biografia esterna); nel futuro dossier Persona G2 si aggiungeranno cronologia, foto, bibliografia e ascensioni con fonti proprie. Altre figure culturali rilevanti possono figurare in un blocco subordinato solo con **nascita nel comune verificata e biografia enciclopedica identificata**, senza attribuire loro un ruolo alpinistico inesistente.

**Arricchimento tecnico Persona G1 (28/11/2026):** il catalogo `public/data/atlas/people-v1.json` è il registro identitario delle persone; la chiave interna stabile è `person:QID`, distinta dal nome visualizzato e da qualsiasi account. Si importano **P18** (foto legata esplicitamente al soggetto umano), **P569/P570** (date con precisione originale), **P19/P20** (luoghi di nascita/morte, QID), **P106** (ruoli attestati), **P742** (pseudonimi) e, separatamente come *candidati a crosswalk*, **P800/P793/P1344/P463/P166/P101** (opere, eventi, partecipazioni, associazioni, riconoscimenti e campi di attività). I candidati esterni sono relazioni vere in Wikidata **ma non sono automaticamente eventi, falesie, vie o ascensioni del nostro Atlante**: richiedono risoluzione d'identità del target e fonte specifica prima della promozione a `opened_by`, `first_ascended_by`, `managed_by` e simili.

**Media e biografie:** verificare ogni immagine con Commons `imageinfo/extmetadata` (autore/licenza/URL HTTPS) e relazione con il soggetto tramite **P18 su QID umano**. Attenzione: **P18 non dimostra da solo che l'immagine sia un ritratto**; può essere il manifesto di una mostra, un monumento o un'opera. Mantenere anche tali media collegati all'entità, ma usare `portraitCandidate=false` e `needsPortraitReview=true` per impedirne l'uso come avatar. Estratti Wikipedia solo dopo `pageprops.wikibase_item == QID`, conservando licenza CC BY-SA, titolo e URL. Non dedurre immagini dalla somiglianza del nome né generare ritratti. I crediti, inclusi quelli dei personaggi, sono accentrati in `/fonti-e-crediti/`. L'assenza di una foto non è un gate per escludere una persona realmente documentata; non importare contatti privati, indirizzi, residenze attuali di viventi o contenuti sensibili non necessari.

**Profili unificati e rivendicazione futura:** il modello Persona prepara l'interfaccia di profilo pubblico condivisibile con i profili della community, ma **non crea utenti, non collega automaticamente account, non abilita rivendicazioni e non rende le schede biografiche G1 indicizzabili**. `claim.status=not_enabled` e `verifiedUserId=null`; qualsiasi procedura futura esigerà verifica di identità, assenso esplicito e moderazione, distinguendo persona vivente, biografia storica ed eventuali curatori/eredi. Una rivendicazione non deve sovrascrivere facts o relazioni storiche di fonte documentata: contributi e attributi verificati restano separati. Le prime ascensioni e gli apritori delle vie potranno usare gli stessi `personId/QID`, ma solo dopo conferma su fonte pertinente. Ulteriori invarianti su claim, ruoli e consensi in [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md), §§2, 4, 9.


## 22. Parchi naturali, aree protette e regolamenti

Campi: nome, ente, confini, categoria e data istituzione, regolamenti documentati, siti ufficiali, ambienti/habitat e geologia, centri visita, sentieri consentiti, zone di nidificazione e divieti con **periodo di validità**, foto e media, collegamenti a POI e falesie (P0/P1).  
**Layout**: overview → territorio → aree di visita → regole e limitazioni datate → POI. Mai presentare un confine amministrativo come accesso consentito.

## 23. Mobilità, impianti, parcheggi e accessi

| Tipologia | Campi specialistici |
|---|---|
| **Funivia/seggiovia/skilift** | nome, stazioni, operatore, orari e stagione, prezzi con data, capacità se ufficiale, collegamento a punti montani, stato confermato |
| **Fermata e trasporto pubblico** | nome, linee, operatore, orari ufficiali/GTFS, accessibilità, ultimo aggiornamento; no orari inventati |
| **Parcheggio** | posizione, posti se mappati, costo e orari datati, restrizioni, distanza al punto di partenza |
| **Accesso sentiero** | coordinate, eventuale trailhead e segnaletica, POI, raggiungibilità certificata soltanto se fonte/routing verificati |

**Layout**: elemento operativo riutilizzabile dentro schede luogo, trekking, falesia, palestra; non generare migliaia di pagine SEO autonome per parcheggi anonimi.

## 24. Meteo corrente, previsione, clima e neve

**Schema di una misura**: metricId, locationId, lat/lon, **modelElevationM o stationElevationM**, observedAt/forecastAt, timezone, variable, unit, value, provider, model/station, precision e retrievedAt.

| Tipo | Metadati | UI |
|---|---|---|
| **Meteo corrente** | temperatura °C, percepita se disponibile, vento km/h e direzione, umidità %, precipitazioni recenti, codice meteo, ultimo update | H, K |
| **Previsione oraria** | ore locali, temperatura, precipitazione mm, neve cm, vento, copertura nuvolosa, probabilità precipitazioni se disponibile | G |
| **Previsione giornaliera** | min/max °C, pioggia, neve, vento, codice e validità previsione | G |
| **Clima storico** | medie mensili °C, medie precipitazione mm, giorni di gelo/pioggia; **periodo pluriennale**, fonte e completezza | G |
| **Neve** | neve caduta cm separata da altezza manto cm, giorni di neve, stazione, quota, fonte, timestamp | G |
| **Avvisi** | allerte vento, valanghe, pioggia, neve, chiusure ufficiali, validFrom/Until | H, B |

**Regole di grafico**: asse x con ore/giorni reali, asse y e unità espliciti, serie neve/precipitazione separate, icone meteo da codici fonte, legenda, tooltip, fuso orario; **vietate linee senza scala**. Il dataset ERA5-Land 2025 non va chiamato *media climatica*: è un solo anno. Nel pilota di due località le temperature storiche erano disponibili, **serie storiche neve/precipitazione assenti**.

**Caching**: previsione e clima sono risorse separate, aggiornamenti differenziati, pagina SEO statica non ricostruita ad ogni ora.

## 25. Webcam e multimedia

| Tipo | Metadati obbligatori o desiderabili | UI |
|---|---|---|
| **Foto attuale** | subjectId verificato, autore, scattoAt se noto, licenza e URL licenza, sourcePage, didascalia, orientamento, dimensione, thumbnail | H, V |
| **Foto storica** | soggetto, anno **dello scatto** e non upload, archivio/autore, diritti, descrizione, collegamenti a soggetti | V |
| **Logo/stemma** | titolare dei diritti, tipo immagine, licenza o permesso, contesto di utilizzo; no loghi inventati | H |
| **Topo/diagramma via** | autore/editore, versione, licenza/permesso e ambito, fonte; link anziché copia se non autorizzato | V |
| **Webcam** | id, operatore, coordinate, **direzione della telecamera**, target visibile, permalink ufficiale, stream/still autorizzato, refreshedAt, licenza, status | V |
| **Video** | provider, id embed autorizzato, titolo, data, credit, soggetti | V |

Nessuna immagine scelta per pura omonimia. **Live ≠ immagine ferma**: ultimo aggiornamento e permessi espliciti. Accordion crediti centralizzato per i dettagli, attribuzioni immediatamente visibili dove imposte dalle licenze.

## 26. Restrizioni, avvisi e informazioni temporanee

Campi: alertId, subjectIds[], affectedGeometry/sections, kind (chiusura, nidificazione, pericolo documentato, accesso, lavori, stagionale), severity **dichiarata dalla fonte**, message, authority, sourceUrl, issuedAt, validFrom/Until, checkedAt, supersededBy, status (active/expired/unverified).  
**Layout**: badge discreto e avviso in alto *solo se supportato da fonte e validità attiva*. Distingue allerta ufficiale, segnalazione community e informazione storica. Non attribuire sicurezza certificata a sentieri, chiodatura e attrezzature.

## 27. Contributi e recensioni della community (futuro, non inventati)

Utente/consenso, resourceId, tipo (correzione, foto, apertura aggiornata, segnalazione danno, commento, recensione), contenuto, createdAt, coordinate se necessarie, stato moderazione, evidenze, validUntil, privacy e licenceConsent. Non fondere automaticamente una segnalazione non verificata con i dati ufficiali. Backend separato da archivio statico; Supabase solo se servono account, file e moderazione.

**Contratto community 28/11/2026 (futuro, non attivo):** distinguere **sentiero fisico, itinerario Atlas, percorso pianificato dall'utente e attività GPS registrata**. Ogni community route/activity possiede ID, privacy, provenienza e qualità indipendenti; link ad Atlas solo tramite relazione tipizzata con metodo, versione, stato e revisione, senza promozione automatica a facts ufficiali. La scheda sentiero/ferrata/itinerario potrà esporre un **modulo opzionale, lazy e opt-in** con attività pubbliche collegate, utenti consenzienti e varianti chiaramente etichettate come community; assenza o guasto del backend non altera scheda, mappa, sitemap né quality gate. Le attività e i percorsi community sono privati per default, noindex per default e non aggiungono URL Atlas; la revoca della visibilità ritira le proiezioni. Profili, rivendicazioni, gamification e condivisione immagini sono governati dalla [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md), che **non autorizza modifiche agli importatori correnti**.

---

## 28. Sezioni/layout riutilizzabili per tutte le tipologie

| Modulo | Input richiesto | Mostrato se… | Impiego |
|---|---|---|---|
| HeroProfile | name, kind, heroMedia?, shortSummary?, badge verificato? | sempre, fallback topografico se manca foto | tutti |
| QuickFacts | elenco Facts con unità e fonte | almeno 1 fatto non inventato | tutti |
| LocalWeather | weatherRef + quota modello e timestamp | feed disponibile | luoghi, rifugi, cime |
| ClimateCharts | serie annuale con periodo e unità | serie sufficientemente completa | comuni/luoghi |
| HistoryBlock | testo originale e riferimenti | fatti storici con fonte | territorio, trekking, vie |
| IdentityAndOperations | recapiti, orari, proprietà, posti letto | almeno un fatto operativo valido | rifugi, palestre |
| RoutesList | relazioni typed e quality | relazioni effettivamente esistenti | luoghi, rifugi, cime |
| CommunityActivityPanel (futuro) | ID Atlas stabile, API di collegamenti revisionati, visibilità e consensi | almeno un collegamento pubblicabile; fallback invisibile | sentieri, itinerari, ferrate, eventuali altre schede |
| StageList | array di tappe ordinate e ufficialità | almeno una tappa | grandi trekking |
| RouteTechnical | grado, bolts, rinvii, soste, corde | vie; campi mancanti visibili come "Non disponibile" | arrampicata |
| PitchTable | array pitches reali | solo multipitch con tiri censiti | vie |
| GradeHistogram | distribuzione gradi con scala originale | catalogo vie sufficiente | falesie |
| NearbyPlaces | punti geolocalizzati + tipo relazione | join geografico eseguito | tutti i POI |
| OrganizationRelations (futuro) | ID sezione CAI/sottosezione/società, ruoli typed, validFrom/validUntil, evidenze | organizzazione accertata | rifugi, bivacchi, sezioni CAI, palestre |
| OrganizationEvents (futuro) | organizationId, eventi futuri datati, fonte o gestione verificata | evento non scaduto e pubblicabile | sezioni CAI, palestre |
| TimelyAlert | fonte e validità | avviso documentato rilevante | tutti |
| PhotoArchive | media licensed e data scatto | immagini ammesse | tutti |
| WebcamPanel | feed autorizzato + refresh | feed verificato | luoghi/cime/rifugi |
| CreditsAccordion | sources[] per campo e immagine, aggiornamenti | sempre se importati dati esterni | tutti |

**Comportamento filtri**: motore unico; faccette tipizzate. Esempi: comuni → regione/altitudine/popolazione se presente; rifugi → quota/posti letto/apertura *solo se verificata*; trekking → tappe/durata/ente; falesie → esposizione/roccia/distribuzione gradi; vie → grado/tipo di chiodatura/lunghezza; palestre → discipline/orari/servizi.

## 29. Matrice delle fonti e disponibilità testata

**Legenda**: **TESTATO** = richiesta realmente eseguita nel progetto il 27/11/2026; **CANDIDATO** = fonte plausibile non ancora integrata in import affidabile; **DIRITTI** = licenza/accordo da controllare prima del riuso su scala.

| Fonte | Dati | Stato e limiti |
|---|---|---|
| OSM/Overpass | luoghi, rifugi, cime, acqua, falesie, sentieri, impianti | **TESTATO**; ODbL e attribuzione; dedup per node/way/relation |
| Wikidata | identità, nomi, geografia, popolazione storica, immagini, date, QID | **TESTATO** 37 entità multi-categoria; CC0, non fonte ufficiale per sindaci o censimenti correnti |
| CAI Unico Rifugi | 764 rifugi dichiarati, elenco e dettagli, fields[] e media[] | **TESTATO** 80 listati, 4 dettagli; diritti di ripubblicazione da definire |
| SAT | rifugi, storia, accessi e 18 tappe trentine Sentiero Italia | **TESTATO** con disponibilità occasionalmente variabile; rispettare attribuzioni e condizioni fonte |
| DAIT Ministero Interno | amministratori dei comuni italiani | **TESTATO** CSV con 7.783 record (24/08/2026 nel pilota); match per codice comune |
| ISTAT / cataloghi open data | popolazione e basi amministrative | **PARZIALMENTE TESTATO** accesso a cataloghi, non ancora importate serie recenti per ciascun comune |
| Open-Meteo / ERA5-Land | previsione, temperatura e storico | **TESTATO** 2 località; alcune variabili storiche nulle; quota del modello essenziale |
| Wikimedia Commons | immagini, autore e licenza per file | **TESTATO** 6 immagini; 5 con LicenseUrl esplicito |
| Wikipedia e archivi | sezioni storiche, toponimia e biografie | **TESTATO** rilevamento strutture di 4 pagine; non copia automatica di testi |
| OpenBeta | aree, vie, gradi e primi salitori | **TESTATO LIVE** 29/11/2026: export ufficiale Parquet per Italia **64 vie**, **45 con grado francese**; `length_meters=-1` e `bolts_count=-1` sono sentinelle nulle, non 0 o numero di rinvii. Dati route CC0, non media; gerarchie testuali non sono identità G1, nessun merge automatico con OSM. Importer G0 in [CLIMBING_ROUTE_RICH_SOURCE_IMPORT_V1.md](CLIMBING_ROUTE_RICH_SOURCE_IMPORT_V1.md) |
| OpenClimbing | export SQLite OSM con falesie, vie, gradi e gerarchie | **TESTATO LIVE** 29/11/2026: SQLite integro 46,65 MB, 8.240 elementi `countryCode=it` (di cui 3.197 vie e 2.627 con grado, 3.139 `crag`, 67 `area`, oltre a ferrate/palestre escluse). Censimento G0 route-rich con **137 record `crag` e 2.446 vie nome+grado e parent OSM univoco**, 751 vie in review. ODbL; è **la stessa filiera OSM**, non una fonte indipendente da sommare. Nessuna auto-promozione G1/G2/SEO: [analisi](CLIMBING_ROUTE_RICH_SOURCE_IMPORT_V1.md) |
| CAI sezioni/sottosezioni | elenco istituzionale, dettagli struttura con JSON per codice, sedi e contatti; pagine `organizzazione.cai.it` | **PILOTA DI LETTURA VERIFICATO 28/11/2026**: la directory `www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/` è visibile ma l'elenco è client-rendered nell'estrazione testuale; il servizio ufficiale `responseWebServiceCAI.php?tipo=sezione&codice=9220008` restituisce JSON della sezione di Padova. **Non verificato metodo di enumerazione nazionale dei codici e delle sottosezioni**. Nessun importatore schedulato attivo |
| FASI / siti palestre | società ASD/SSD, recapiti pubblicati, associazioni; siti ufficiali discipline e servizi | **HTML PAGINATO VERIFICATO 28/11/2026**: prima pagina nazionale, offset 140 e lista Veneto riportano nomi/sedi dichiarate/email/siti; **nessuna palestra fisica deducibile dalla sola affiliazione**, né API ufficiale confermata; adapter e riuso su scala da pilotare |
| theCrag / guide | chiodatura, vie, singoli tiri, attrezzatura | **CANDIDATO**, accordo/API e copyright prima del riuso |
| ARPA/Meteotrentino/Meteo Alto Adige | neve, stazioni, webcam, avvisi | **TEST ACCESSO PORTALI**: 3 HTTP 200; **nessun feed webcam autorizzato importato** |
| ICCD, Europeana, archivi CAI | storia locale e media storici | **CANDIDATO**, per elemento e licenza |
| INFOMONT/REI e geoportali regionali | catasto sentieri, classificazioni, geometrie | **CANDIDATO / integrazione da completare** |

Non sommare numeri di fonti sovrapposte (OSM e OpenClimbing, CAI e OSM, etc.). Le percentuali dei campioni non sono stime nazionali.

## 30. Progettazione tecnica: pipeline e qualità

1. **Registry** delle tipologie/campi, alias, unità, enum, widget suggerito e regole di validazione.
2. **Ingestion adapters** indipendenti per fonte (batch, rate limit, cache, snapshot, logging, incremental checkpoints).
3. **Raw staging** immutabile con data di recupero, payload minimale e licenze.
4. **Normalization** per tipo, parsing di numeri/date, sentinelle, distinzione ufficiale/stimato, categorie e ruoli.
5. **Entity resolution** OSM/WD/ISTAT/CAI/SAT tramite ID, distanze, nomi e hierarchy; mai auto-merge se ambigui.
6. **Graph enrichment** per relazioni amministrative, fisiche e trekking; distinguere «vicino» da «attraversa» e «raggiungibile».
7. **Editorial validation** con quality gate e revisione di anomalie (nome omonimo, quota incompatibile, sindaco senza anno, foto non pertinente, API in conflitto).
8. **Publish layer** JSON/static shards per pagine e ricerca; indice SEO solo per dossier sufficientemente ricchi. Meteo/live separati e cache.
9. **Frontend adapters** ai componenti unici di ricerca/detail/map; nuove categorie non introducono layout paralleli.
10. **Change log** per nuova fonte, nuove proprietà, versioni schema, regressioni e test UI.

## 31. Quality gate prima della pubblicazione SEO

**G0: grezzo** — fonte e ID, posizione/nome non necessariamente verificati; visibile in mappa/catalogo. Un record di fonte con nome significativo, posizione verificata e almeno un attributo specifico può avere una **scheda documentale noindex** nella sezione di censimento (eccezione §5), senza diventare entità di atlante identificata G1 o dossier indicizzabile G2.  
**G1: identificato** — identità riconciliata, fonte e posizione congruenti, slug parlante e URL stabile.  
**G2: informativo** — almeno informazioni specifiche della tipologia, collegamenti pertinenti, testo non boilerplate, licenze e aggiornamenti. Candidato per revisione SEO.  
**G3: dossier verificato** — approfondimenti, media pertinenti, informazioni operative fresche e relazioni accertate.  
Un punteggio numerico è euristico: **non sostituisce la revisione della qualità o la sicurezza dell'itinerario**.

## 32. Decisioni vincolanti per i layout

- **Tema unico V1, mobile-first** (03/12/2026): le demo statiche approvate governano la presentazione; la base è mobile, le composizioni desktop si aggiungono con min-width/container queries. Classi semantiche riusabili, token condivisi, orientamenti row/column espliciti, separazione netta di controller/domain e presentazione. Il numero di righe CSS non costituisce un vincolo né un gate: conta la manutenzione manuale e la coerenza del sistema. Eliminare CSS storico senza ricostruire temi alternativi. La [specifica UI V1](design/cimabecco-v1/SPECIFICA_UI.md) prevale sui precedenti rapporti di colonna e prescrizioni grafiche non più attuali.
- Non rifare hero, mapa, header, shell e filtri per ogni categoria: mantenere **un'unica piattaforma di componenti**.
- **I campi determinano le sezioni**, non viceversa; nessuna card vuota o testo inventato per riempire spazio.
- Componenti e spazi devono rispettare la UI full-width e la separazione 42/58 descritta in ARCHITECTURE.md.
- Mappa descrive posizione e relazioni; meteo/storia/grafici/contatti stanno nella colonna contenuti.
- Chiusure ufficiali, dati di apertura e limiti temporanei sono visibili e datati.
- Grafici sempre con scala, unità, legenda, timestamp e periodo; icone meteorologiche basate su codici reali.
- Media corretti per soggetto, con diritti per singolo oggetto; fonte dettagliata in accordion **Fonti e crediti**, attribuzione in vista quando obbligatoria.
- **Slug parlanti** senza codici fonte, con alias legacy e controllo permalink. Esempi futuri coerenti con migrazioni pianificate: /borghi/canazei/, /rifugi/rifugio-antermoia/, /trekking/translagorai/, /falesie/placche-di-baone-arco/, /vie/nome-via-placche-di-baone/.
- Preferire importazioni incrementali e archivio unico a nuove pipeline duplicate o scraping non autorizzato.
- Le informazioni tecniche su chiodatura, rinvii e soste **non costituiscono valutazione di sicurezza o istruzione sufficiente per arrampicare**.

## 33. Stato del documento, evoluzione e responsabilità

Questa è la **fonte canonica dei requisiti di metadati e dei moduli UI** del progetto Cima Becco. Il codice implementativo può usare nomi precedenti fino a migrazione tracciata. Aggiornare questo documento quando si introduce una nuova tipologia, campo, fonte, modulo UI o regola di qualità; annotare nuove verifiche senza confondere «schema supportato», «campo presente nell'API», «valore recuperato» e «dato pubblicato».

La documentazione in AGENTS.md indica questo file come riferimento operativo per gli sviluppi successivi. Le PR sperimentali #7 (arrampicata) e #8 (fonti multi-categoria) sono materiali di supporto, non modifiche live.

## 34. Organizzazioni alpine: sezioni/sottosezioni CAI, società FASI, gestori e attività (specifica 28/11/2026)

**Nuova tipologia canonica:** \`organization\` con \`subtype=cai_section|cai_subsection|climbing_association|other_organization\`. **Non equiparare** sede legale, sede di attività, palestra fisica, sezione, sottosezione e rifugio. Ogni organizzazione ha ID interno stabile, sourceIds, factual provenance, quality gate e URL parlante dedicato solo dopo risoluzione d'identità. Una sottosezione deve avere \`parentOrganizationId\` provato; se non noto non si attribuisce per stessa provincia. Una società FASI può avere più impianti; un impianto può avere gestori diversi nel tempo.

| Dato | Priorità | Provenienza e regola |
| --- | --- | --- |
| \`organizationId, subtype, displayName, aliases\` | P0 | Identità originale e tipo confermato; niente dedup solo per nome |
| \`sourceIds{caiSectionCode?,fasiSourceRef?,osm?,wikidata?}\` | P0 | Codici originali con namespace e URL; \`tipo+codice\` per CAI se riscontrati sul record |
| \`headOffice, physicalOffices[], contacts[], websites[]\` | P1 | Contatti **istituzionali**, indirizzi distinti, tempo e fonte |
| \`parentOrganizationId, regionalGroupId, affiliatedOrganizations[]\` | P1 | Gerarchia / affiliazione esplicita, validità; non inferire dalle regioni |
| \`ownedFacilities[], operatedFacilities[], managedTrails[]\` | P1 | **owned_by**, **managed_by** e ruolo separati con fonte/date; una vicinanza non prova gestione |
| \`activities[], courses[], events[]\` | P2 | Oggetti evento datati, URL, organizzatore e annullamento/scadenza; senza testo copiato non autorizzato |
| \`history, foundationYear, institutionalMedia[]\` | P2 | Testo/foto/logo soltanto se identità e licenza/permesso verificati |
| \`claimStatus, verifiedDelegateId?\` | futuro | **Dati community backend**, mai dentro i dati sorgente dell'importatore |

**Layout riusabile:** hero e contatti; storia; sede (mappa della sede, non dei rifugi posseduti); strutture collegate con **ruolo dichiarato**; eventuali sentieri effettivamente gestiti; corsi/eventi; fonti. Nessun modulo vuoto. Località della sede e area operativa non coincidono. Gli eventi non sono fatti di safety, e l'assenza di un avviso non prova apertura o sicurezza.

### 34.1 CAI: fonti e accesso effettivamente osservati

1. [Directory ufficiale CAI](https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/) come **candidate discovery nazionale**. La pagina esiste e il motore di ricerca indicizza esempi, ma il contenuto restituito dal parser non fornisce l'intero elenco; **non è ancora provato un endpoint di enumerazione**.
2. [Servizio JSON sul dominio CAI](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&tipo=sezione), **campione letto** il 28/11/2026: \`titlePage=SEZ. PADOVA\`, contenitori \`generiche\` e \`indirizzi\`, valori esemplificativi \`pec, telefono, email, cf, piva, numeroiscritti, regione, orari, sitoweb, fondazione\` e sede. **Il codice 9220008 non è una sequenza da generalizzare**. \`orari\` è HTML in una stringa da ripulire; \`numeroiscritti\` è dichiarato riferito all'ultimo tesseramento e non equivale a conteggio odierno. PIVA/CF come dati organizzativi solo dopo verifica di necessità e correttezza. Non recuperare dati personali di dirigenti come informazioni permanenti.
3. [Pagine istituzionali sezionali](https://organizzazione.cai.it/sez-vicenza/) come arricchimento e prova di esistenza, su sottodomini/path eterogenei; programmi di attività/eventi separati dall'anagrafica. WordPress possibile **ma API REST pubblica non verificata**; fare capability detection e fallback HTML/RSS consentito.
4. [Archivio storico CAI](https://archivio.cai.it/sezione/mestre/) è fonte di **candidati/storia**, non attestazione della gestione corrente.
5. **Blocco da chiudere nel pilot:** enumerazione attendibile di sezioni **e sottosezioni**, ID gerarchici e diritti di riuso bulk; se assente l'enumerazione, chiedere feed/export CAI e mantenere l'import nazionale **non abilitato**, pur consentendo batch limitati con codici noti verificati.

6. **Audit API REST 29/11/2026 (pilot reale):** l'indice WordPress ufficiale `https://www.cai.it/wp-json/` pubblicizza le rotte `cai-section/v2/sections-list-simple`, `sections-list`, `sections-detail-simple/{codice}` e `sections/{codice}/sub-sections-list`. La sola pubblicazione delle rotte NON equivale a concessione di accesso: [GitHub Actions #46225256329](https://github.com/MatteoCurro/cima-becco/actions/runs/46225256329) le ha richieste dal runner in modalità GET e tutte e quattro hanno risposto **HTTP 403**. Il medesimo run ha verificato invece la lettura nominativa del JSON ufficiale con `tipo=sezione, codice=9220008` (Padova), **1 record normalizzato G0, 0 G2, 0 SEO**, oltre a **20 test offline superati**. Fino a feed accessibile e gerarchia confermata il crawler nazionale e la promozione SEO restano disabilitati: non aggirare 403, non generare codici sequenziali, non equiparare elenco sezioni e sottosezioni, non assumere la completezza della directory client-rendered.

### 34.2 FASI e palestre: fonti e limiti reali

1. [Elenco nazionale FASI](https://fasi.web.coninet.it/societ%C3%A0.html): **HTML paginato verificato** per prima pagina e [offset 140](https://fasi.web.coninet.it/societ%C3%A0/societa.html?layout=elenco&start=140), con denominazione societaria, indirizzo, recapiti e sito quando esistono; [elenco regionale Veneto](https://fasi.web.coninet.it/veneto/societa-veneto.html) verificato, con soggetti come King Rock. Nessuna API ufficiale pubblica accertata. Paginazione \`start\` osservata, **non dedurre numero totale, finestra, limiti massimi o completezza** senza crawler pilota con condizioni d'uso validate.
2. [OSM sport=climbing](https://wiki.openstreetmap.org/wiki/Tag:sport%3Dclimbing) combinato con \`leisure=sports_centre|sports_hall\`, \`building\` / \`indoor\` quando disponibili: candidato impianto fisico. Non importare come palestra falesie con solo sport=climbing, né attribuire automaticamente società FASI a OSM per nome o distanza.
3. Sito ufficiale palestra per discipline, orari, corsi, aggiornamenti, copertina/logo con diritti accertati. Prezzi e orari fatti operativi **temporanei**, mai prezzi storici spacciati per correnti.
4. \`indoor_setting\` (futuro): catalogo vie/blocchi **effimeri** con identificativo interno stabile per versione, luogo, settore, colore, \`gradeOriginal\`+sistema, data di apertura e smontaggio, livello di prova e fonte; **noindex** per singola linea indoor. Tick/attempt utenti collegati a versioni esatte (non alla sola etichetta colore) e mantenuti storicamente quando la linea è smontata.

### 34.3 Manifestazioni, corsi e contribuzione

**Oggetto \`organization_event\` distinto dall'ente:** eventId stabile, organizerOrganizationId, type (course|excursion|meeting|manifestation|competition|other), title, sourceUrl, startsAt, endsAt, timezone, location, registrationUrl, externalParticipationFeeReported?, validUntil?, status (scheduled|cancelled|completed|unverified), checkedAt, publisherAccountId?, licenceConsent e moderazione. Eventi di terzi importati per metadata/link con fonte; testi e immagini solo riutilizzabili. Pubblicazione gratuita per CAI e palestre; corsi esterni eventualmente a pagamento non sono servizi a pagamento di Cima Becco. Calcolare \`upcoming\` dagli orari, non impostarlo permanentemente nel database. Cancellazioni con fonte e notifica; evento scaduto fuori dall'elenco attuale, archivio mantenuto con URL idonei e SEO prudente.

**Claim** (sezione/rifugio/palestra): verifica organizzazione + ruolo (owner|operator|manager|delegated_editor) + \`validFrom/Until\` + revoca + audit. Nessuna donazione obbligatoria, nessun privilegio ai donatori, nessun diritto di cambiare facts Atlas automaticamente. Contratto nel [documento Community](COMMUNITY_PROFILI_E_SOCIAL.md).

### 34.4 Contratto di produzione e schedule

**Niente modifiche agli importatori esistenti durante il loro completamento.** Nuovi adapter indipendenti: \`scripts/import_cai_organizations_v1.py\` e \`scripts/import_fasi_facilities_v1.py\` (nomi proposti, **non file esistenti**), ognuno con \`--dry-run\`, \`--pilot\`, \`--publish\`, registri ID, hash input, \`raw/review/normalized/report\` in staging, test offline e blocco publish per ambiguità. I job GitHub Actions futuri restano **workflow_dispatch/dry-run** prima del pilot approvato, poi **schedule** con controlli automatici e commit idempotente di sole proiezioni validate. Nessuna data o numero di record da inventare: report sourceCount, parsedCount, uniqueSourceKeys, new/updated/unchanged, rejected, missing, conflict, orphan/retiredCandidate, runtime, errori e link alle fonti. In caso di difformità/indisponibilità mantenere ultimo dataset valido, non svuotarlo. Nuove schede G2 soltanto con gate specifici; G0/G1 noindex.

**Workflow di riferimento:** [Piano importatori](PIANO_IMPORTATORI.md), appendice «Sezioni CAI, FASI e palestre»; [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md) per claim/eventi/tick. GitHub Actions su repo pubblica resta la scelta di lavoro attuale; qualunque passaggio a repo privata o nuovo storage richiede progetto/costi dedicati.


## 35. Bonifica percorsi: rete e catalogo delle esperienze (decisione 17/12/2026)

**Priorità prodotto vincolante al cutover:** itinerari ed esperienze ferrata sono il cuore del catalogo. Vie alpinistiche, scialpinismo e trekking mantengono le proprie entità e contratti. La rete sentieristica resta infrastruttura cartografica e risorsa secondaria raggiungibile dal footer; non equiparare tratti, segmenti, fonti e gite. Nessuna eliminazione di tracce, ID, fonti o URL senza mapping verificato. Questa decisione aggiorna la sola gerarchia di navigazione e la policy dei correlati, non i precedenti gate di qualità, layout V1, licenze o semantica delle entità.

**Relazioni:** non raccomandare sentieri per mera vicinanza. Nei POI distinguere esplicitamente contesto cartografico/linea d'aria da accesso, partenza, attraversamento o destinazione documentati; mostrare negli itinerari e ferrate solo collegamenti tipizzati verificati. Non dedurre accessibilità, sicurezza o identità da nome, grado, anello, strada mappata od overlap. Conservare tracce originali fuori dal DB e relazioni di fonte. Un approccio tecnico è distinto dalla ferrata; una ferrata è distinta dall'itinerario completo che la contiene. Varianti e fonti equivalenti non incrementano automaticamente il conteggio delle esperienze.

**Tre consegne uniche:** (1) inventario e classificazione G0 motivata e read-only; (2) riconciliazione geotopologica e approvazione batch reversibile; (3) cutover indici/schede V1, footer, mappa e relazioni tipizzate, QA di publisher e URL. Arricchimenti solo dopo identità stabili. Piano esecutivo: [Bonifica nazionale percorsi](ROUTE_CATALOG_MACRO_20261217.md).


### 35.1 Tipologia dichiarata e tracciato (17 dicembre 2026)

Un percorso denominato dalla fonte come anello può essere classificato `anello` mantenendo il riferimento originale; la chiusura effettiva della geometria è un fatto distinto e non va ricostruita con segmenti inventati. Un rientro sulla stessa via è `andata_ritorno` solo quando documentato; la traccia di sola andata non deve essere duplicata per simulare il ritorno. Le ferrate appartengono alla categoria Ferrate, previa riconciliazione con eventuali schede esistenti; un sentiero attrezzato conserva la categoria Sentieri e una caratteristica esplicita, senza assumere che sia ferrata. Gli indici riusano il layout V1, mostrano icone e testo per la tipologia disponibile e distinguono la traccia non chiusa dalla tipologia dichiarata. Mancanza di conferma delle condizioni attuali non è prova di chiusura o apertura. Mantengono ID, URL, provenienza e asset originali.
