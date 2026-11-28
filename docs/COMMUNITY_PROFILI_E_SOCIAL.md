# Cima Becco — Bibbia Community, Profili, Tracce personali e Social Sharing

**Versione:** 1.0 — 28 novembre 2026  
**Stato:** specifica canonica di prodotto per le funzionalità community future; **non** dichiarazione di funzionalità già operative.  
**Ambito:** account, profili, rivendicazioni, contributi, percorsi personali, attività, relazione con Atlante, reputazione, esportazioni, condivisione visuale, integrazioni dispositivi e app.  
**Specifiche superiori:** [Modello metadati e layout](MODELLO_METADATI_E_LAYOUT.md), [Architettura UI](ARCHITECTURE.md), [AGENTS](../AGENTS.md). In caso di contrasto su identità, qualità, provenienza, geometria, safety, SEO e schede ufficiali prevale **MODELLO_METADATI_E_LAYOUT.md**.  
**Vincolo operativo:** **non modificare né trasferire gli importatori e i workflow GitHub Actions ora in esecuzione**, né alterare cataloghi, snapshot, manifest, tassonomia o permalink esistenti per attivare la community. La documentazione è preparatoria: ogni attivazione richiede progetto specifico, migrazioni, test, audit e rilascio separato.

> **Tesi di prodotto:** Cima Becco è prima di tutto un atlante documentato della montagna; le persone aggiungono esperienze, non riscrivono il territorio. La community migliora la conoscenza dell'Atlante attraverso riscontri **distinti, tracciabili e moderati**. **Una traccia registrata non è una via ufficiale; una traccia simile non è una nuova scheda SEO.**

## 0. Decisioni vincolanti (il contratto in breve)

1. **Due domini informativi separati:** Atlante con schede canoniche, qualità e fonti; Community con attività, proposte, racconti e geometrie personali. Collegamenti tipizzati, nessun merge implicito.
2. **Tre concetti non intercambiabili:** sentiero/infrastruttura o itinerario di Atlante, percorso personale pianificato, attività GPS effettivamente registrata.
3. **La geometria non certifica ufficialità, passaggio reale, apertura, sicurezza o impresa.** Le corrispondenze geometriche producono candidati, non relazioni storiche/ufficiali definitive.
4. **La community compare nelle schede ufficiali attraverso un solo modulo opzionale** con dati live separati, senza contaminare dati G0/G1/G2, SEO o logica degli importatori.
5. **La pubblicazione di attività, nomi, statistiche e posizione è volontaria, granulare e reversibile.** Default privato.
6. **Un profilo autentica un account, non dimostra che sia un alpinista storico o il gestore di un rifugio.** Rivendicazioni verificate per persona/risorsa/ruolo, con scadenza e revoca.
7. **Gamification per contributi utili e verificati**, non per esposizione al rischio, quote raggiunte o comportamenti pericolosi.
8. **Social sharing mediante immagini originali**, verificabili nei numeri, con dati personali controllati; nessun caricamento obbligatorio verso social esterni.
9. **Import/export interoperabile** (GPX prima; TCX/FIT dopo), senza scraping non autorizzato né dipendenze proprietarie obbligatorie.
10. **GitHub Actions e importatori restano dove sono nella fase corrente**; futura protezione del patrimonio dati progettata e migrata dopo stabilizzazione, con costi e licenze verificati.

## 1. Posizionamento e cosa NON promettiamo

- Il vantaggio non è «inventare» le tracce community collegate alle rotte curate: altri prodotti (AllTrails, Komoot) già mescolano itinerari curati e partecipazione.
- La proposta distintiva è il **grafo documentale** fra sentieri fisici, itinerari, ferrate, cime, rifugi, borghi, persone e storia; la community è un livello di evidenze e esperienze con provenienza esplicita.
- Obiettivo editoriale: schede accurate anche con zero utenti. Obiettivo comunitario: esperienze utili anche senza creare nuove pagine dell'Atlante.
- Non introdurre una feed infinita, messaggistica privata, classifiche di velocità, follower-gating, badge «conquista pericolosa» o mappe di presenza in tempo reale nella prima fase.
- Terminologia pubblica: **«Censito»**, **«Fonte ufficiale verificata»**, **«Attività condivisa»**, **«Variante proposta»**, **«Gestore verificato»**; evitare «certificato sicuro», «tutti l'hanno fatto» e «via ufficiale» non supportati.
- Tone of voice: irriverente per copy leggero/achievement; sobrio per sicurezza, privacy, soccorso, avvisi, verifiche, lutti e persone reali.

## 2. Ontologia: separazione e ID immutabili

| Entità / tabella logica proposta | Identità e significato | Conservazione e visibilità |
| --- | --- | --- |
| atlas_entity | Entità ufficiale/censita, ID canonico stabile per kind, facts, sourceIds e quality gate | Archivio Atlante; schede statiche |
| atlas_trail_segment | Tratto fisico del grafo; non coincide con itinerary/route | Archivio Atlante |
| atlas_itinerary | Sequenza documentata di segmenti, fonte e status propri | Archivio Atlante |
| account | Utente autenticato, ID opaco; non una Persona storica | Auth privato |
| public_profile | Pseudonimo, avatar e bio opzionale; handle distinto da nome civile | Backend community con privacy |
| person_entity | Biografia Atlante con personId/QID quando verificato | Atlante |
| entity_claim | Associazione account → entità → ruolo, evidenze e validità | Backend con revisione |
| community_route | Percorso personale pianificato/creato, con possibile variante; non è attestazione di attività | Backend community |
| activity_record | Una singola uscita effettiva, rilevata o importata, con timestamp e origine dichiarata | Privata salvo consensi |
| community_route_link | Relazione fra route/activity community e una entità Atlante, con stato e metodo | Backend community |
| contribution_proposal | Correzione/foto/segnalazione, distinto da facts Atlante | Backend moderazione |
| reputation_event | Evento immutabile di reputazione, soggetto a revoca | Backend community |
| share_asset | Composizione immagine generata con preferenze/consensi; non prova ufficialità | Preferibilmente locale/temporanea |

**Invarianti di modello:**
- Gli ID Atlas restano indipendenti da slug, URL, account, activity ID ed eventuale source ID.
- Una sequenza GPX identica può appartenere a **più attività differenti** (due persone o due date); la deduplica dello stesso caricamento non deve cancellare uscite reali.
- Un community_route può essere **pianificato** e mai percorso. Una activity_record importata rappresenta un'attività **dichiarata o registrata**, non una «vetta conquistata» verificata sul terreno.
- Una relazione verso l'Atlante è sempre **associativa e tipizzata**: non trasferisce media, quota, certificazioni, nomenclatura o stato di percorribilità nella fonte canonica.
- Un utente può avere più ruoli e claim; un rifugio può avere più delegati con scope separati e validità distinta.
- Person_entity verificata e public_profile sono entità differenti anche quando vengono collegate dopo una claim approvata.

## 3. Collegamenti tra community e sentieri/ferrate/itinerari

### 3.1 Tipologie di collegamento

| link_type | Significato | Evidenza richiesta |
| --- | --- | --- |
| followed_itinerary | Attività dichiarata/registrata che segue sostanzialmente l'itinerario | Geometria reale e controllo di compatibilità, mai ufficialità automatica |
| overlaps_trail_segment | Porzione di attività/route sovrapposta a uno o più tratti fisici | Analisi geometrica, lunghezze sovrapposte e soglie dichiarate |
| variant_of | Percorso alternativo collegato a itinerario noto | Confronto direzione/estremi, geometria e conferma editoriale o esplicita indicazione community |
| planned_from | Percorso derivato dal planner dell'Atlante | Provenienza interna registrata, non prova di percorrenza |
| reported_issue_on | Segnalazione di possibile anomalia su segmento/itinerario | Coordinate, data, descrizione, evidenze e moderazione |
| photo_about | Foto dichiarata pertinente a un'entità | Subject matching, diritti, moderazione; no attribuzione per prossimità sola |

I nomi sopra sono **proposte di schema community**, non sostituzioni alle relazioni canoniche della Bibbia. Niente same_as o accessible_from automatici e niente first_ascended_by da activity.

### 3.2 Processo di matching

1. Normalizzare track conservando versione originale e provenienza; validare coordinate, sequenza, orari e quota.
2. Scegliere candidati geometricamente plausibili con indice spaziale, tolleranza metrica documentata e lunghezza di tratto comune; escludere confronto con geometrie inaffidabili.
3. Calcolare indicatori separati: quota di route community sovrapposta, quota di percorso Atlas coperta, distribuzione distanze, estremi, verso, lacune, potenziali out-and-back, eventuale segmento non acquisito.
4. Produrre **candidate** con score e metodo. Soglie iniziali solo per ricerca e UI «potrebbe corrispondere»; non fissare soglie arbitrarie come prova ufficiale.
5. Il collegamento «seguito» mostrato come tale è ammesso solo se coerente con una reale activity e livello di associazione dichiarato/validato; «variante» non equivale a «stesso itinerario».
6. Conservare link_status proposed / user_confirmed / reviewed / rejected, reviewer, timestamp, algorithmVersion e sourceDatasetVersion. La promozione è indipendente dai quality gate Atlas.

Non mostrare pubblicamente un conteggio indistinto di «persone che hanno percorso» che includa percorsi salvati, import privati, pianificati o match deboli. Il numero deve descrivere esattamente cosa conta.

### 3.3 Scheda ufficiale: modulo «La community su questo percorso»

**Collocazione:** dopo descrizione, dati tecnici e avvisi ufficiali, dentro la colonna editoriale del DetailLayout esistente, non dentro il blocco di sicurezza e non come un altro tipo di scheda. Componente proposto: **CommunityActivityPanel** (con sottocomponenti CommunityRouteSummary e CommunityRouteList), montato tramite adapter sui sentieri/itinerari/ferrate pertinenti.

**Contenuto condizionato ai dati e consensi:**
- «N attività condivise collegate» (N solo per attività pubbliche e link con qualità sufficiente); periodo e criteri dichiarati.
- «Persone che hanno condiviso la propria uscita» con avatar e handle **solo con opt-in**, lista ordinata senza esposizione di presenza corrente.
- «Varianti della community» come card distinte; label «non verificate come itinerario ufficiale» e dati della variante, non duplicazione della scheda principale.
- «Foto e racconti» solo con consenso, pertinenza e moderazione.
- «Segnala una differenza» separato dagli avvisi ufficiali; eventuale segnalazione non validata etichettata chiaramente.
- Stato vuoto discreto: invito a condividere una uscita, **senza card fittizie**.

Il modulo si carica **lazy** da API community con cache e limite/paginazione; il fallimento dell'API non compromette l'Atlante statico. Mappa Atlas principale invariata: le sovrapposizioni community sono un layer **facoltativo**, spento per default, mai confuso cromaticamente con la geometria ufficiale. Mobile e desktop rispettano 42/58 e sistema visivo unico.

**Prestazioni/privacy:** non restituire profili individuali sotto soglie di anonimato in eventuali aggregati anonimi; distinguere count di activity dai count di persone uniche, non pubblicare localizzazione esatta della casa o partenze riservate.

### 3.4 SEO e quality gate

- Nessun upload GPX genera una nuova scheda indicizzabile dell'Atlante, nuova sitemap o cambio canonical.
- Le activity personali e community_route sono noindex per default; eventuali raccolte editoriali indicizzabili sono un progetto separato con contenuto originale, moderazione, canonical e anti-duplicazione.
- I contenuti community visibili nelle schede **non** provano la classificazione G1/G2 della scheda stessa; non trasformare review o popolarità in dati ufficiali.
- La documentazione canonica di fatti pubblici, foto e crediti resta in /fonti-e-crediti/ come da Bibbia. Per contenuti originali community, mantenere autore/paternità/consenso e una presentazione corretta dei diritti nel contesto.

## 4. Profili: «social quanto basta»

### 4.1 Profilo pubblico (opt-in)

- Avatar, cover opzionale, handle, breve bio, discipline selezionate, area geografica **generica** facoltativa (mai residenza privata).
- Dati selezionabili: escursioni pubbliche, raccolte/percorsi preferiti, foto, badge comunitari, contributi approvati, ruoli verificati.
- Privacy controllabile **per categoria e per contenuto**: privata, link riservato (dove supportabile e realmente protetto), pubblica. Salvati e attività restano privati finché non scelti; mai attivazione automatica a causa di una modifica al profilo.
- Possibilità di disattivare visualizzazione nei blocchi «Chi l'ha seguito» anche lasciando pubblica un'attività, se tecnicamente coerente con il modello di visibilità.
- Pagina personale privata «Diario» con progressi e statistiche; profilo pubblico è solo una proiezione consentita.
- Nessun feed infinito, chat privata, geolocalizzazione live o richiesta di follower per utilizzare il planner nella prima fase.
- Reazioni/commenti/follow facoltativi solo dopo anti-spam, blocking, reporting e moderazione. Non presupporre che ogni recensione debba attivare una conversazione.
- Account eliminabile, export dei dati e revoca della pubblicazione; revoca rimuove dai moduli community e dalle API pubbliche, salvi obblighi minimi legittimi.

### 4.2 Ruoli e rivendicazioni

- Account base: explorer; ruoli cumulabili contributor, verified_person, hut_manager, hut_owner/delegate, moderator, administrator solo tramite grant **server-side**.
- Rivendicazioni: status not_enabled / requested / evidence_pending / under_review / approved / rejected / expired / revoked.
- Rifugi: distinguere proprietario, gestore attuale e delegato; verifica email già attestata da fonte ufficiale **più** evidenza indipendente quando necessario; durata, revisione, audit e revoca al cambio di gestione.
- Persone viventi: identità verificata e assenso esplicito; agenti/rappresentanti con delega verificata. Persone decedute: nessun «login del defunto»; al più curatela autorizzata separata dalla biografia.
- Claim non concede modifica incontrollata a fatti canonici, prime ascensioni o geografia; le modifiche passano da proposte, e i fatti operativi datati hanno procedura specifica.
- Documenti di verifica non pubblicati né commit in repository; minimizzazione, retention, accesso strettamente limitato e verifiche conformi alla normativa applicabile.

## 5. Importazione, archiviazione e analisi delle tracce

**In fase 1:** caricare GPX da file esportato da Wikiloc, Garmin Connect, Komoot, Strava o altro servizio; nessuna dipendenza dalla piattaforma origine e **nessuno scraping non autorizzato**.

**Fasi successive:** TCX; FIT tramite SDK ufficiali verificati; KML dove utile. Integrazioni automatiche solo quando esiste API/documentazione/accordo, OAuth e permessi idonei.

### 5.1 Reuse-first, codice già presente

- GpxDropzone.tsx + gpx.ts: trascinamento/lettura GPX.
- routeQuality.ts: controlli di anomalie GPS; riutilizzare senza presentare come garanzia di sicurezza.
- routeAnalysis.ts: fingerprint/overlap; riutilizzare come **indizio di somiglianza**, non ID globale né prova di identità.
- localRoutes.ts: percorso locale e modalità senza account; prevedere esplicitamente salvataggio persistente/importato via backend solo su scelta utente.
- src/lib/auth.ts, src/components/AuthModal.tsx, AccountPage.tsx, PublicProfileSettings.tsx e src/lib/api.ts: base da audire in produzione; non dare per attivo un sistema Supabase solo perché il codice esiste.

### 5.2 Metadati minimi importazione

Per ogni import: importId, ownerId, originalFilename (privato), sourcePlatform (dichiarato), sourceExternalId (se presente), sourceUrl (se lecito), originalFormat, importedAt, sha256 del file, licenceConsent, uploadVisibility, privacyZone, originalTrackStorageRef (privato), normalizedGeometryRef, parserVersion, qualityAssessment, processingStatus. Per attività: activityId, startedAt/endAt se presenti con timezone e precisione, sport, distanceReportedM, distanceDerivedM, gainReportedM/gainDerivedM separati, elevationSource/method, movingTime vs elapsedTime quando determinabili, foto/media e visibilità. Un GPX senza time non consente tempi/velocità reali.

La quota mancante è null, **mai zero**; distinguere quote GPS dichiarate, DEM stimate e valori importati. File GPS privato non viene trasformato in archivio pubblico per il solo import.

### 5.3 Deduplica e geometrie

- Prevenire reimport accidentale **dello stesso file dallo stesso account** con hash e fingerprint informativo, proponendo «Collega attività esistente / Importa comunque».
- Non collassare attività registrate in giorni diversi o da utenti diversi solo perché geometricamente identiche.
- Confronto con Atlante unidirezionale lato community: genera link reviewable, non altera canonical facts.
- Conservarne le versioni trasformate, non perdere arbitrariamente timestamps/waypoints; semplificazioni mappa separate dagli originali.
- Limiti bytes/punti, parser difensivo, anti ZIP-bomb dove applicabile, quota per utente, job asincroni per file grandi; mai bloccare il render di una scheda Atlante.

## 6. Social sharing — «Il Becco è stato qui»

Questa funzionalità ha valore sia per l'utente che per l'acquisizione organica. **Non è esclusiva:** Strava ha già card su foto/mappe e sticker trasparenti; differenziarsi tramite design Cima Becco, dati territoriali contestualizzati e qualità, non copiando l'interfaccia.

### 6.1 Modalità di creazione

1. **Condividi questa uscita** dalla scheda attività privata o pubblica.
2. Scegli sfondo: tua foto caricata, foto dell'attività con diritti, tinta/texture originale Cima Becco o mappa solo con uso cartografico consentito.
3. Seleziona formato: Story verticale 9:16 (es. 1080×1920), post 4:5 (1080×1350), card 1:1 e **sticker PNG trasparente** da applicare liberamente su una foto; predisporre risoluzioni aggiornabili.
4. Seleziona layout con anteprima live: «La traccia parla», «Panorama + numeri», «Il verdetto del Becco», «Minimal topo», «Diario».
5. Overlay vettoriale della traccia (fit corretto e padding), nome percorso scelto dall'utente, distanza, dislivello (metodo) e durata **solo se attestati dai dati importati**; quota e altre metriche solo se fonte adeguata.
6. Seleziona visibilità di nome, luogo e data, zone iniziali/finali da occultare; anteprima della **versione effettivamente esportata**, non della traccia privata.
7. Scarica PNG/JPEG oppure apri il sistema nativo di condivisione, quando supportato; fallback download. Le app terze scelgono se accettare il media.
8. Export locale preferito; l'immagine generata non crea una nuova attività pubblica e non conferisce autorizzazioni al social.

### 6.2 Contratto grafico

- Il tracciato su fotografia è una **sovrimpressione grafica stilizzata**, non una rappresentazione georeferenziata della fotografia: evitare interpretazioni fuorvianti; quando si vuole una mappa reale renderizzare una mappa con dati/tile autorizzati.
- Gerarchia: foto e traccia protagoniste; statistiche leggibili, unità corrette, logo Cima Becco e URL/handle discreti, contrasto accessibile, dark/light, safe areas Story/Instagram.
- «Il Becco giudica» è **copy opzionale**, calcolato da dati tracciabili; non mostrare una difficoltà tecnica inventata. Le allerte non sono battute.
- Mai renderizzare badge «verificato» o «ufficiale» su una semplice attività. Distinguere «GPX importato», «attività registrata» e «percorso Atlas collegato».
- Template con font e asset utilizzabili legalmente; logo e artwork proprietari non ridistribuiti con licenze incompatibili.

### 6.3 Privacy, fotografie e sicurezza

- Valori di default: no coordinate esatte di casa/hotel, no geotag foto, no posizione live; preimpostare oscuramento degli estremi sensibili e opzione nascondi località/data.
- Rimuovere EXIF GPS e dati personali dai file generati. Elaborare foto lato client ove possibile, con fallback server e retention minima documentata; sanitizzare file/colore/trasparenze.
- Non incorporare foto Commons o foto altrui nella Story senza rispettarne licenza/obblighi di attribuzione; preferire foto proprie con autorizzazione all'uso. Il registro crediti centralizzato del sito **non elimina obblighi eventuali del media esportato**.
- Se foto e GPX non possono essere esportati insieme per CORS/licenza, usare fallback sfondo generato dall'app, non proxy indiscriminato.
- Se il browser supporta Web Share API per files e l'utente conferma, aprire share sheet; altrimenti download. Non promettere upload diretto a Instagram/Strava da browser senza integrazione consentita.
- Non creare un link pubblico condivisibile a una attività privata: condividere la Story **non** cambia la privacy dell'attività.

### 6.4 Test di accettazione Story

- Crop e testo leggibili su foto chiare, scure, verticali e orizzontali; verifica artefatti alta risoluzione.
- Nessuna quota/durata fake; distanze con unità e arrotondamento coerenti.
- Traccia non tagliata, oppure taglio esplicito richiesto; primo/ultimo punto occultati nell'immagine esportata quando l'opzione è attiva.
- EXIF rimosso, nessuna fuga di URL privati o token; export senza login per GPX locale se previsto.
- Test browser Safari iPhone **su dispositivo reale**, oltre a Chromium/WebKit automatizzato; web share testato con fallback.

## 7. Gamification e reputazione

**Due circuiti indipendenti:**
- **Diario personale / traguardi:** statistiche di uso, luoghi salvati, attività registrate, chilometri e quota (solo con provenienza); di default privati e non comparabili come certificazione di prestazione.
- **Reputazione community:** foto accettate, correzioni documentate, segnalazioni risolte, contributi storici verificati, moderazione superata. Niente acquisto di reputazione.

Badge editoriali possibili: «Capra di biblioteca» (fonti biografiche), «Non mi sono perso. Esploravo.» (correzioni percorsi), «Il rifugista sa cose» (informazioni gestore aggiornate), «Finalmente qualcuno di utile» (contributi confermati). Nomi, requisiti, date, versioni dei regolamenti e possibilità di revoca documentati; badge non equivalgono ad abilitazione tecnica o qualifiche professionali.

Vietati incentivi diretti a velocità rischiose, escursioni durante chiusure, passaggi su ferrate non verificate, fotografie in condizioni pericolose, aumento artificiale di altitudine o numero di attività. Anti-frode: reputazione su eventi di esito, non sul numero di upload. Classifiche opt-in, senza geolocalizzazione live, solo dopo massa critica e moderazione.

## 8. Integrazioni e app: interoperabilità prima di feature proprietarie

- **GPX export:** presente/riutilizzabile come primo canale; export di activity route e di percorsi Atlas in formati standard, distinguendo fonte e tipo.
- **Garmin Connect:** in prima fase download e import manuale. L'eventuale invio automatico richiede accesso ufficiale e verifica della Garmin Courses API, credenziali OAuth/permessi e test dispositivi; **non presupporre approvazione API**.
- **Garmin Connect IQ:** non richiesto solo per invio di percorsi; prendere in considerazione soltanto per funzioni native su dispositivo.
- **iPhone:** futura app con tracciamento GPS e mappe offline, follow-track, gestione consumo batteria e privacy/background; riusare SDK/repository valide (es. Ferrostar, MapLibre Native/React Native, Organic Maps come reference) dopo audit di manutenzione, licenze e dispositivi.
- **Navigazione:** seguire una traccia ≠ ricalcolo di percorso sicuro. Indicazioni e rerouting solo su grafo validato e con fonti pertinenti.
- **Interscambio:** feature flags/capability detection, export fallback; nessun vendor lock-in nel modello attività.

Riferimenti di ricerca, da riconfermare al momento dell'implementazione:
- [Strava, condivisione attività](https://support.strava.com/en-us/articles/15401840-sharing-your-strava-activities)
- [Strava, sticker trasparenti](https://support.strava.com/en-us/articles/17718841-how-do-i-share-my-strava-activity-to-instagram-stories-as-a-transparent-sticker)
- [AllTrails, percorsi verificati e attività community](https://support.alltrails.com/hc/en-gb/articles/360035317691-How-to-search-for-trails)
- [Komoot, highlights community](https://support.komoot.com/hc/en-us/articles/10194639751450-Highlights)
- [MDN, Web Share API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Share_API)
- [Garmin FIT JavaScript SDK](https://github.com/garmin/fit-javascript-sdk)
- [Ferrostar](https://github.com/stadiamaps/ferrostar)
- [MapLibre React Native](https://github.com/maplibre/maplibre-react-native)
- [Organic Maps](https://github.com/organicmaps/organicmaps)

## 9. Backend, sicurezza, privacy e governance dati

- Catalogo Atlas statico su GitHub Pages, **backend community separato** per utenza, ruoli, contenuti pubblicabili e moderazione. Funzioni community devono degradare senza rompere le schede canoniche.
- Valutare Supabase già predisposto nel codice, **ma audit RLS reale e migrazioni prima dell'apertura**. Publishable key lato browser consentita, service_role mai inclusa nel bundle; permessi enforced dal DB.
- RLS: l'utente può leggere/scrivere attività private proprie; pubblico può leggere solo proiezioni pubblicabili; claim e moderazione non visibili/scrivibili da terzi; i grant di ruolo non sono autoattribuibili.
- File originali e fotografie private in bucket privati con URL firmati effimeri; immagini pubbliche solo come asset derivati. Token, email personali, documenti identità e posizioni sensibili non sono dati GitHub Pages.
- Diritto alla cancellazione/revoca, gestione report e blocco, anti-spam/rate limit, retention per evidenze e log, portabilità, informativa privacy/consenso; revisione legale prima del lancio pubblico.
- Operazioni sensibili (claim approve/revoke, moderazione, publish, reputazione) con audit trail immutabile/append-only e log minimi; nessuna approvazione via frontend-only.
- La visibilità dell'activity può cambiare: invalidare cache e proiezioni; ritirare link/avatars da schede Atlas quando la privacy viene revocata.
- Protezione server da coordinate sensibili e dati di minori; non inferire domicilio o pubblicare spostamenti personali in tempo reale.

### 9.1 GitHub Actions e protezione del patrimonio

**Vincolo di programma:** fino a chiusura degli importer non cambiare repository, workflow, cron, checkpoint, staging o pubblicazione usati dagli estrattori. GitHub Actions su repository private consumano quote/budget; runner standard su pubbliche hanno condizioni diverse. Non introdurre un archivio master privato nelle dipendenze degli importatori ora funzionanti.

**Piano futuro distinto** (non eseguire implicitamente): audit di cosa sia già pubblico in commit e history; inventario licenze per fonte (ODbL inclusa); definizione delle proiezioni minime pubblicabili; eventuale master privato e servizio di publish, valutando costi, capacità e processo di recupero. **Qualunque dato distribuito al browser resta estraibile.** Non promettere protezione integrale di informazioni pubblicamente visibili.

## 10. UX: percorsi e pagine, senza navigazioni parallele

**Schede Atlas**: URL canonici attuali, moduli riutilizzabili del DetailLayout; futuro pannello Community senza cambiare mappa principale o breadcrumb e senza necessità di login per consultare.

**Profilo**: area personale + pagina pubblica soltanto con consenso. Routing nuovo da definire senza collisione con hash legacy; mantenere alias, compatibilità e canonical. Non annunciare URL definitivi prima di implementare il router e la SEO.

**Editor attività**: import, anteprima, pulizia anomalie, privacy, associazione suggerita, foto, diario, «Condividi Story». Non autorizzare la pubblicazione implicita.

**Community Explore**: ricerca di contenuti utenti distinta dal catalogo Atlas; faccette a prova di spam/duplicati, ranking non guidato solo da like.

**Microcopy**: ironia nel feedback leggero («Il Becco approva. Le tue gambe non necessariamente.»); precise etichette per ufficialità/validità; nessun «percorso sicuro» basato su activity.

## 11. Priorità e dipendenze — no rework agli importer

| Fase | Deliverable | Gate d'uscita |
| --- | --- | --- |
| 0 — adesso | Documenti canonici e prototipo logico; nessun codice importer | Nessuna modifica a workflow, manifest, dati o codice attivo |
| 1 — dopo stabilizzazione importer | Audit Auth/Supabase esistente, schema e RLS, profili opt-in | Test permessi negativi, eliminazione account e visibilità |
| 2 | GPX privati con activity_record e community_route separati; dedup idempotente | Test due attività stesso GPX + nessuna pagina Atlas aggiunta |
| 3 | Matching bidirezionale candidate e pannello Community nelle schede Atlas | Test false-correspondence, lazy fallback, privacy revoca |
| 4 | Generatore Story e sticker trasparente | Test rendering, privacy GPS/EXIF, download/Web Share |
| 5 | Claim rifugi/persona con revisione e audit; badge su contributi | Anti-impersonificazione, revoca, nessun edit facts diretto |
| 6 | TCX/FIT, Garmin sync se approvato, app iPhone | Audit SDK/licenze/offline/privacy e pilota reale |

Fase 4 può essere sviluppata in anticipo **come tool client-side di export da GPX locale**, senza attendere la social graph; le integrazioni server-side richiedono comunque fase 1. Le fasi sono milestone e non promesse temporali.

## 12. Test obbligatori, osservabilità e criteri di successo

**Test di modello e sicurezza**
- Un file GPX registrato due volte da due persone mantiene attività distinte; reimport dello stesso file nello stesso account propone dedup senza perdita dati.
- Track privata non appare in profili, API pubbliche, anteprime, sitemap, share URL, contatori identificanti o widget Atlas.
- Togliendo l'opt-in da una activity si rimuove dalla scheda ufficiale, dal profilo e dalla cache; mai cancellare/downgradare dati ufficiali.
- Nessun overlap o variante cambia ID/slug, quality gate, fonte, difficoltà ufficiale o avvisi di sicurezza.
- «Ha percorso» non include tracce semplicemente pianificate, salvate o in attesa di verifica.
- Revoca claim riduce immediatamente autorizzazioni su risorse; non permette modifiche dopo scadenza.
- Il generatore Story non emette geolocalizzazioni censurate, token, EXIF o dati mancanti presentati come veri.
- Build/browser typecheck e regressioni E2E della scheda 42/58 e del permalink; test iOS Safari reale per funzioni touch/condivisione.

**Metriche di prodotto, solo aggregati appropriati:** quota di utenti che completano import, numero di activity volontariamente collegate a schede Atlas, percentuale di link contestati/ritirati, percentuale di correzioni approvate, tempo di moderazione, generazioni/condivisioni Story, retention del diario, report di abuso, costo backend per utenti attivi; per SEO misurare la qualità delle schede ufficiali **separatamente** dal volume community.

**Kill-switch:** disattivazione controllata di upload, visualizzazione community, creazione link, claim e share senza compromettere il consulto dell'Atlante.

## 13. Questioni aperte (non bloccare gli importer)

1. Quale policy definitiva per pubblicazione di attività di terzi e menzione degli utenti su schede ufficiali (opt-in diretto, visibilità e soglie)?
2. Quantità minima di geometria e metodo per riconoscere «seguito» rispetto a «variante»: definire con campioni reali di sentieri, ferrate, andata/ritorno, bypass e track rumorose.
3. Nomi/URL definitivi delle nuove pagine e strategia di ricerca distinta.
4. Se offrire «link riservati» veri (token revocabili) in una fase successiva, oppure solo privato/pubblico.
5. Costi di storage media/GPX, soglie e durata dei file originali; eventuali asset share elaborati sul dispositivo.
6. Accesso Garmin Courses API effettivo per Cima Becco e supporto reale dispositivi.
7. Policy editoriale su foto di terzi e output social nel rispetto delle licenze.
8. Modalità di protezione del master dopo la fine dell'ondata importer, senza perdere convenienza GitHub Actions.

## 14. Decisione finale

**Sviluppare prima la precisione dell'Atlante; predisporre ora i contratti community; non confondere censimento del territorio, proposta di percorso e attività registrata.** L'interfaccia community deve poter crescere senza rielaborare i dataset ufficiali, e il progetto deve rimanere utile anche a chi non vuole registrarsi.
