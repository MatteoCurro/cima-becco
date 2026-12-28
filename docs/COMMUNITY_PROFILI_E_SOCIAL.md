# Cima Becco — Bibbia operativa Community, Organizzazioni e Condivisione

**Versione:** 1.1 · **Aggiornata:** 28/11/2026 · **Stato:** contratto di sviluppo, non inventario di funzionalità attive.  
**Ambito:** utenti, profili, rivendicazioni, sezioni CAI, palestre, eventi, diario outdoor e arrampicata, GPX, Story, donazioni e integrazioni.  
**Gerarchia:** [MODELLO_METADATI_E_LAYOUT.md](MODELLO_METADATI_E_LAYOUT.md) **prevale** per entità, fonti, fatti, qualità G0–G3, sicurezza e SEO; [ARCHITECTURE.md](ARCHITECTURE.md) prevale per UI 42/58, componenti condivisi e permalink; [PIANO_IMPORTATORI.md](PIANO_IMPORTATORI.md) disciplina i job.  
**Stato integrazioni:** repository GitHub **pubblica** e GitHub Pages; pipeline Atlas/importatori **intoccabili mentre si completano**. Auth, GPX, analisi sovrapposizioni e parti del profilo sono **codice esistente da verificare**, non prova che il backend sia già attivo.

> **Obiettivo:** un atlante documentato che funziona senza login, arricchito da una community utile. Le persone condividono esperienze *legate* alle schede ufficiali: **non riscrivono i fatti dell'Atlante**. Tutte le funzioni del sito sono **gratuite**: nessuna sottoscrizione premium e **nessuna donazione obbligatoria**.

---

## 0. Istruzioni di esecuzione per AI developer — leggere prima del codice

**Evita un progetto infinito:** lavorare per **tre pacchetti verticali** (§11), ciascuno con dati, adapter, UI, test e rilascio. Non spezzare ogni sottofunzione in PR autonome; un piccolo task si assorbe nel pacchetto se condivide schema e test. Riusa codice e layout esistenti prima di introdurre librerie, pipeline e pagine. **Non aprire contemporaneamente modifiche agli importatori sentieristici e al frontend degli estrattori.**

**Prima di ogni lavoro:** (1) leggere Bibbia canonica e questo documento; (2) inventariare componenti/schema/route e workflow esistenti, senza assumere che codice = feature funzionante; (3) confermare fonti, endpoint e licenze su payload reali; (4) implementare percorso minimo end-to-end con flag disattivato; (5) test offline + pilota reale + audit; (6) solo allora attivare pubblicazione o schedule, senza cambiare il workflow precedente.

**Riuso concreto già individuato:** \`src/lib/gpx.ts\`, \`src/components/GpxDropzone.tsx\`, \`src/lib/routeQuality.ts\`, \`src/lib/routeAnalysis.ts\`, \`src/lib/localRoutes.ts\`; \`src/lib/auth.ts\`, \`src/lib/api.ts\`, \`src/components/AuthModal.tsx\`, \`src/components/AccountPage.tsx\`, \`src/components/PublicProfileSettings.tsx\`; \`DetailLayout\`, \`RoutePanel\`, \`AlpineAtlasMap\`. In \`routeAnalysis.ts\` overlap e fingerprint sono indizi geometrici, **non identificatori universali**. Il parser GPX deve preservare \`null\` per quota non nota, non sostituirla semanticamente con zero.

**Cosa non fare:** rifare router/mappe/AccountPage in parallelo, introdurre feed infinito o chat, generare nuove pagine SEO per GPX personali o blocchi indoor, pubblicare dati privati su GitHub Pages, usare una donazione come requisito di verifica, mescolare recensioni e fatti ufficiali, inferire sicurezza da chiusure mancanti, dichiarare test iOS effettuati senza dispositivo reale.

### Convenzioni contrattuali

- Nomi SQL/types di questo documento sono **contratti logici**, non migrazioni già eseguite; prima di crearli mappare tabelle esistenti, evitare duplicati e scrivere migrazioni verificabili.
- \`atlasEntityId\` è stabile e indipendente da \`slug\`, OSM, QID, codice CAI/FASI; aggiornare lo slug non spezza link community.
- \`null\` significa sconosciuto; quote, difficoltà, orari, stato apertura, date e distanze hanno fonte, scala/unità e validità.
- Componenti nuovi sono **moduli** nei template unici, non nuove shell; errori backend community devono degradare senza rendere inutilizzabile l'Atlante.

## 1. Posizionamento, gratuito per tutti e donazioni

**Libero:** consultazione, navigazione/cartografia consentita, account, diario, import GPX, tracce personali, profilo pubblico opzionale, upload/contributi moderati, Story, export standard, rivendicazione rifugi/sezioni/palestre, pubblicazione eventi e correzioni. Se integrazioni di terzi richiedono accessi/accordi, offrire sempre alternativa gratuita (esportazione GPX/download) e non prometterne l'attivazione anticipata. Nessuna pubblicità o funzione a pagamento è prevista in questa versione.

**Contributi volontari:** un solo canale di sostegno separato da \`entity_claim\`. Possibili CTA leggere: «Offri un caffè al Becco», «Mantieni in quota il progetto», importo libero **anche zero (nessun pagamento)**. La richiesta *dopo* una rivendicazione o uso riuscito è **facoltativa** e non dà vantaggi, priorità, badge, gestione superiore o precedenza SEO. Mai chiamarla «sponsorizzazione» se non esiste un contratto pubblicitario. Prima dell'attivazione: verifica fiscale per persona fisica e compatibilità con impiego pubblico; distinzione donazione/liberalità vs corrispettivo, termini provider, privacy e contabilità. **La funzione claim deve funzionare senza payment provider con zero dipendenze.** Pagamenti e giustificativi privati, nessun importo in repository pubblica.

**Valore differenziante:** AllTrails/Komoot già hanno tracce e community; Cima Becco compete sulla qualità del **grafo verificabile** sentieri–ferrate–cime–rifugi–sezioni–persone–falesie, e sulle relazioni delle esperienze degli utenti. Avvisi e rischi sono sempre sobri, mai ironici.

## 2. Ontologia: tre percorsi e un diario, sempre distinti

| Oggetto logico | Che cosa significa | Regola |
| --- | --- | --- |
| \`atlas_entity\`, \`atlas_trail_segment\`, \`atlas_itinerary\` | Censimento geografico, infrastruttura fisica, itinerario documentato con fonte/quality gate | Pubblicati da importatori Atlas, non modificati automaticamente da account |
| \`community_route\` | GPX creato/modificato/pianificato da un utente; possibile **variante** | Oggetto community, privato di default |
| \`activity_record\` | Una singola attività GPS registrata/importata o dichiarata dall'utente | Data, tipo, origine, privacy; **non prova indipendente di percorrenza** |
| \`route_atlas_link\` | Associazione tipizzata activity/route → ID Atlante, con matching e stato | Può essere candidata, confermata dall'utente o revisionata, mai modifica Atlas |
| \`climb_tick\` | Singola salita/tentativo/risultato sportivo personale | Via outdoor o versione indoor, non cambia il grado ufficiale |
| \`contribution_proposal\` | Segnalazione/aggiornamento/foto proposti dall'utente | Moderazione, evidenza, fonte, consent; non \`facts{}\` ufficiali |
| \`organization_event\` | Corso, manifestazione, gara, uscita o incontro organizzato da ente/palestra | Identità evento e validità temporale, indipendente dalla scheda organizzazione |
| \`entity_claim\` | Account → risorsa → ruolo verificato e scadenza | Backend privato, audit e revoca |
| \`public_profile\`, \`reputation_event\` | Profilo opt-in e reputazione da contributi approvati | Non sono una \`person_entity\` dell'Atlante |

**Dedup:** due persone/due giorni con lo stesso GPX sono due attività valide. Hash SHA-256 del file e fingerprint resampled prevengono reimport accidentali **per account**, non cancellano attività distinte né identificano una route ufficiale.

**Stato connessioni:** \`candidate → user_confirmed → reviewed\` oppure \`rejected\`; salvare \`method, algorithmVersion, sourceDatasetVersion, overlapFromAtlas, overlapFromActivity, medianDistanceM, reviewedAt\`. \`followed_itinerary\` ≠ \`overlaps_trail_segment\` ≠ \`variant_of\` ≠ \`planned_from\` ≠ \`reported_issue_on\`. Nessun \`same_as\` da sola geometria, nessun \`accessible_from\` da GPS, nessuna ferrata riconosciuta da velocità.

## 3. Schede ufficiali: modulo Community, senza inquinare i dati

**Componente da aggiungere solo quando esistono record pubblicabili:** \`CommunityActivityPanel\`, adapter unico del \`DetailLayout\` su sentiero/ferrata/itinerario (e future altre entità); sotto-componenti \`CommunityRouteSummary\` e \`CommunityRouteList\`.

Ordine: prima dati, descrizione e **allerte ufficiali**; poi «La community su questo percorso», con numero di **attività pubbliche effettivamente collegate** (distinto da numero di persone), avatar/handle solo se autorizzati, varianti etichettate **«traccia community, non itinerario ufficiale»**, fotografie e racconti moderati, eventuali segnalazioni separate dalla sicurezza ufficiale. Non mostrare «N persone l'hanno percorso» se N include GPX pianificati, privati, match incompleti o ripetizioni della stessa persona. I GPX privati non alimentano neanche aggregati identificanti.

**Infrastruttura:** fetch paginato lazy via backend community, cache breve e invalidabile alla revoca, fallback invisibile/offline. Map layer delle sovrapposizioni solo su richiesta e visivamente distinguibile, spento per default; mappa Atlas ufficiale resta quella già presente. Non aggiungere community al manifest dei sentieri, alle sitemap Atlas o a importer ufficiali. Page community \`noindex\` per default; pubblicazione SEO distinta solo dopo valutazione editoriale reale. Test 42/58, 320–1440 px, link/slug, no API = schema informativa ancora navigabile.

## 4. Profili leggeri, ruoli e rivendicazioni

**Nickname — il nome da battaglia del Becco:** onboarding con sei famiglie di combinazioni più spinte e tecniche, grammaticalmente coerenti, rigenerabili in locale senza codici finali (nessuna enumerazione dei nomi privati); nome suggerito sempre modificabile a mano. Inviti senza handle ricevono un nickname scherzoso dal trigger Auth; richiesta non bloccante di personalizzarlo o accettarlo al primo accesso al profilo. I nomi già scelti non si riscrivono mai, la visibilità resta opt-in. L'unicità è confermata solo dall'indice DB e le collisioni si risolvono senza svelare altri utenti. Non usare nickname per ruoli o sicurezza.

**Profili:** display name/handle, avatar, copertina, bio corta, discipline e area geografica generale, foto e diari facoltativi; statistiche private e raccolte, badge per contributi. Profilo pubblico **opt-in** e visibilità **per singola activity/foto/tick**, salvati e cronologia privati di default. Niente geolocalizzazione live, DM/feed infinito, liste pubbliche di presenza corrente; niente follower o commenti senza block/report/moderazione. Gli utenti possono eliminare l'account, esportare dati e revocare pubblicazioni; invalidare viste/cache e rimuovere card dalla scheda Atlas. Controlli di privacy su attività indipendenti da preferenza globale del profilo.

**Ruoli:** \`account\` ≠ persona pubblica dell'Atlante; un account può avere \`contributor\`, \`cai_editor\`, \`hut_manager\`, \`gym_manager\`, \`verified_person\`, \`moderator\`. Ruolo autoritativo solo server-side, scope \`organizationId/facilityId/atlasEntityId\`, \`validFrom/Until\`, approvatore e audit. Non dare privilegi in base all'email nel frontend o a \`user_metadata\`.

**Claim rifugio/palestra/sezione CAI:** \`not_enabled|requested|evidence_pending|under_review|approved|rejected|expired|revoked\`. Prova di email istituzionale *più* controllo indipendente e delega in caso di rappresentante; proprietario, gestore e responsabile eventi possono essere soggetti diversi. Sezioni e sottosezioni: grant subordinato all'organizzazione corretta, non all'intero CAI; palestra: controllare impianto fisico e titolarità, non soltanto iscrizione FASI. Eventuali cambi proprietà/gestione disattivano deleghe obsolete. Evidenze/documenti di identità in storage privato, minimizzati e con retention, mai in GitHub.

**Persone note:** collegamento ad account solo per persona vivente verificata e consenziente o rappresentante autorizzato; per persone decedute solo \`curator\` distinto, mai impersonificazione. Nessuna rivendicazione apre write diretto su \`facts{}\`, first ascent, difficoltà, quote, legami geografici o avvisi di sicurezza: sempre proposal/review.

**Modifica scheda verificata:** in prima versione il delegato può proporre aggiornamenti dei fatti e pubblicare eventi tramite backend, senza editing incontrollato dei dati statici Atlas. Un approvatore promuove i fatti con fonte/timestamp nel normale flusso editoriale; nessun conflitto con importer automatico.

## 5. Sezioni CAI, palestre, calendari: integrazione cataloghi

Il **master dell'anagrafica pubblica** è Atlas, non una tabella creata a mano dai gestori. Le nuove entità \`organization\` e le relazioni con rifugi/palestre sono definite nella Bibbia canonica §34. La Community gestisce soltanto \`entity_claim\`, deleghe, eventi, contenuti confermati e modifiche proposte.

**CAI:** directory [cai.it/sezioni-territoriali/sezioni-e-sottosezioni](https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/) accessibile ma enumerazione integrale/codici non verificata. **JSON su codice noto verificato** per [Padova, \`tipo=sezione&codice=9220008\`](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&tipo=sezione): \`titlePage, contents, generiche, indirizzi\` e contatti/indirizzo/anno; non fare guessing di codici. [organizzazione.cai.it](https://organizzazione.cai.it/sez-vicenza/) fornisce siti/eventi di sezioni; WordPress API pubblica da verificare per singola istanza, fallback HTML/RSS consentito. Archivio CAI solo storico. Se manca enumerazione ufficiale: batch piccolo su codici verificati, richiesta export/accordo, **no cron nazionale su enumeration incerta**.

**FASI:** [elenco nazionale](https://fasi.web.coninet.it/societ%C3%A0.html) HTML paginato, [offset 140](https://fasi.web.coninet.it/societ%C3%A0/societa.html?layout=elenco&start=140) e [Veneto](https://fasi.web.coninet.it/veneto/societa-veneto.html) letti il 28/11/2026: nome ASD/SSD, indirizzo, recapiti, link sito ove presenti. **Società FASI ≠ palestra**; trovare impianto tramite OSM con \`sport=climbing\` + \`leisure=sports_centre|sports_hall\` e contatti/sito ufficiali, con controllo umano nei match ambigui. Niente API FASI inventata, nessuna attribuzione della sede legale come muro fisico se non confermata.

**Corsi/eventi:** \`eventId\`, \`organizerOrganizationId\`, \`type=course|excursion|meeting|manifestation|competition|other\`, \`title\`, \`sourceUrl\`, \`startsAt/endsAt\`, \`timezone\`, \`location\`, \`registrationUrl\`, \`feeReported?\`, \`status=scheduled|cancelled|completed|unverified\`, \`checkedAt\`, \`createdBy\`, \`moderationStatus\`. I prezzi dei **corsi esterni** non sono tariffe della piattaforma. Import da fonte pubblica solo titolo/data/URL/organizzatore verificati e testo originale se consentito; il gestore verificato pubblica direttamente con revisione/limiti, mantenendo log. Se il feed sparisce non cancellare eventi senza evidenza; se annullato mostra rettifica; completati fuori dalle ricerche imminenti.

**Rivendicazioni organizzative gratuite:** proposta di collaborazione a sezioni/palestre solo dopo scheda G1/G2 coerente; nessuna sponsorizzazione implicita e nessuna precedenza in ricerca per donazioni.

## 6. Libretto della Roccia: falesie, vie outdoor, boulder e indoor

**Obiettivo:** diario delle salite per \`climbing_route\` / \`boulder_problem\` Atlas già identificati e per \`indoor_setting\` della palestra **con versione**. L'utente può fare logging anche con via non censita, ma la voce rimane \`unmatched_user_route\` privata/community senza creare automaticamente una pagina Atlas.

**\`climb_tick\` minimo:** \`tickId, ownerId, climbedOn\` (data/precisione), \`venueId?\`, \`routeId?\`, \`indoorSettingId?\`, \`nameUserEntered?\`, \`discipline=sport|boulder|multipitch|trad|toprope|indoor\`, \`ascentStyle=onsight|flash|redpoint|toprope|attempt|other\`, \`outcome=sent|attempt|unfinished\`, \`gradeReportedByUser?\`, \`gradeSystem?\`, \`notes?\`, \`mediaRefs[]\`, \`privacy\`, \`source=manual|imported\`, \`createdAt\`. **Un tentativo non è una salita completata**; la via di più tiri non prova esito di ogni tiro. Non mescolare scale French, UIAA, Font e V; conservarle originali. Grado «percepito» del tick non cambia \`gradeOriginal\` Atlas e non può essere usato per creare consenso numerico senza campione affidabile e policy anti-manipolazione.

**Indoor setting:** \`settingId\` stabile per *tracciatura specifica*, \`facilityId\`, \`sector\`, \`label/color\`, \`grade/system\`, \`setAt\`, \`removedAt\`, \`setterAttribution?\` con consenso, \`status\`, \`source\`, \`checkedAt\`. Smontaggio = fine validità **non cancellazione**: i tick storici rimangono collegati a \`settingId\`; la nuova via con stesso colore usa nuovo ID. Catalogo inizialmente manuale/CSV della palestra verificata; non pretendere esportazioni API non note. Nessuna singola linea indoor nella sitemap/SEO.

**UI riuso:** nella scheda falesia/via/palestra opzionale «Diario/Salite community» separato dalla difficoltà documentata, senza ticker di presenze live. Profilo: progressi privati, filtri per disciplina, gradi per scala, cronologia, Story di salita. Gestore palestra può aggiornare tracciature, **non** modificare tick degli utenti.

**Gamification:** progressi personali separati dalla reputazione editoriale. Premi per segnalazioni corrette, foto pertinenti, note documentate; nomi ironici («Capra di biblioteca», «Il rifugista sa cose») ma niente sfide di velocità, rischi, chiusure o salite non verificabili. Report/blocco/revoca e anti-spam prima di like/commenti. Reputazione \`reputation_event\` immutabile e revocabile da evento correttivo; mai acquistabile.

## 7. Import ed esportazione attività: non reinventare GPX

**MVP:** GPX scaricato volontariamente da Wikiloc/Garmin/Strava/Komoot o altro, letto **client-side** col parser esistente, senza scraping di contenuti terzi né upload obbligatorio; preview e privacy, salvataggio backend solo su consenso. Seguono TCX e FIT (valutare [Garmin FIT JavaScript SDK](https://github.com/garmin/fit-javascript-sdk)), KML solo se utile. Integrazioni dirette soltanto con API e autorizzazioni verificate; mai ottenere credenziali dell'utente per scraping.

**\`activity_record\`:** \`activityId, ownerId, startedAt?, endedAt?, timezone?, recordedOrPlanned, type, originalFileHash, originalFormat, sourcePlatformDeclared, externalId?, importedAt, lengthReportedM?, lengthDerivedM?, gainReportedM?, gainDerivedM?, elevationMethod, movingDurationS?, elapsedDurationS?, geometryPrivateRef, simplifiedGeometryRef?, matchStatus, privacy, privacyZone, photos[], licenceConsent, parserVersion, qualityFlags[]\`. Non calcolare velocità se GPX senza timestamps; l'altitudine sconosciuta non è zero. GPX RAW e foto privati in storage protetto, non dentro \`public/data\`. Semplificare vista e mantenere originale, checksum e fonte. Limiti file/punti e parser difensivo.

**Export:** GPX standard per itinerario Atlas o route community; «Apri in altra app» tramite share/download dove disponibile. Per Garmin: download/import manuale prima; invio automatico solo dopo accesso ufficiale e verifica della [Courses API Garmin](https://developer.garmin.com/gc-developer-program/enterprise/courses-api/). Non serve Connect IQ solo per trasferire corsi. App iPhone successiva: studiare [Ferrostar](https://github.com/stadiamaps/ferrostar), [MapLibre React Native](https://github.com/maplibre/maplibre-react-native), [Organic Maps](https://github.com/organicmaps/organicmaps) per navigator offline; **seguire GPX ≠ rerouting sicuro**.

## 8. Social sharing «Il Becco è stato qui»

**MVP autonomo, anche senza account:** utente importa/sele­ziona attività, sceglie foto propria o sfondo Cima Becco, formato Story **9:16**, post **4:5**, card **1:1** o **sticker PNG trasparente**; sceglie stile («Topografico», «Panorama + numeri», «Il verdetto del Becco»), traccia e metriche disponibili, anteprima ed export locale. Branding originale, leggibile e adattato alle safe area social. Il tono ironico riguarda fatica e avventura, **non** dati di rischio.

**Rendering corretto:** fotografia con traccia *decorativa* ≠ mappa georeferenziata; per mappa reale usare licenze e attribuzioni corrette. Numeri su Story derivano da \`activity_record\` con unità, precisione e metodo; **nessun dislivello, quota, durata, grado o punteggio finto**. Il grado di una via mostrato è quello di fonte o quello percepito con etichetta. Nascondi data/posizione, maschera punti vicini a casa/inizio-fine, elimina EXIF GPS dal file esportato e assicura che preview/export siano identici. Foto Commons/terzi solo se la licenza permette il media derivato e la corretta attribuzione **anche fuori dal sito**, altrimenti usare foto proprie o sfondi originali. Preferire Canvas/SVG lato browser con fallback, evitare upload e librerie pesanti quando non necessari.

**Share API:** download PNG/JPG garantito; \`navigator.share({files})\` solo se supportato e da azione esplicita. Non promettere invio diretto Instagram/Strava senza autorizzazioni. La Story può essere esportata da attività privata senza rendere pubblica l'attività e senza generare URL pubblico.

**DoD:** test su foto molto chiare/scure/orizzontali/verticali; traccia fit/padding; safe area; contrasto/accessibilità; EXIF/coordinate cancellati; nessuna metrica null mostrata come zero; render mobile e Safari **reale** per integrazione con il sistema operativo.

## 9. Backend, privacy e sicurezza

**Separazione:** Atlas rimane dataset statico/pubblico; community DB/API/storage separati (Supabase già dipendenza nel repository, **da audire**, non dare per configurato). Nessuna apertura account senza RLS, verifica accessi e controllo negativo. Tabelle esposte protette con RLS; autorizzazione per \`ownerId\` e scope organization specifico, non solo \`TO authenticated\`. Ruoli da grant applicativi server-side o \`app_metadata\` non modificabile dall'utente, **mai \`user_metadata\`**. Policy \`UPDATE\` con \`USING\` e \`WITH CHECK\`; proiezioni/view pubbliche security-invoker o implementate correttamente; service_role e chiavi segrete **mai** nel client o nel repository. Il frontend usa solo publishable key; limitare retention di URL firmati e file originali; codice in GitHub pubblico ≠ dati di account pubblici.

**Privacy:** attività, fotografie, timestamp, coordinate, luogo di partenza e tick privati per default; consenso granulare all'inclusione nel profilo e nel pannello «Chi l'ha fatto». Revoca elimina il contenuto da API, cache e viste aggregabili identificanti; documentare eventuali copie social già esportate non ritirabili. Log di review/claim append-only con dati minimizzati. Export/delete account, moderazione abuso, antispam/rate limit, licenze per media degli utenti, privacy policy e GDPR prima del lancio. Claim documentale in bucket privato con accesso ristretto e retention verificata.

**Eventi operativi e safety:** avvisi ufficiali datati da fonti competenti restano nel canale Atlas; l'evento organizzato e la segnalazione di un utente non certificano sicurezza. Un claim «gestore» non prova automaticamente veridicità di un'apertura o dello stato delle attrezzature.

## 10. CI, scheduler e protezione degli importer esistenti

La pipeline attuale usa **GitHub Actions pubbliche + GitHub Pages**. **Non spostare i cron attivi o gli importatori sentieri**, non creare un master privato obbligatorio e non forzare un unico cron globale. I futuri job per CAI e FASI sono **indipendenti**, idempotenti e con cap delle richieste. Il report è parte del prodotto tecnico.

**Nomi candidati, non ancora file reali:** \`scripts/import_cai_organizations_v1.py\`, \`scripts/import_fasi_facilities_v1.py\`, \`tests/test_import_cai_organizations_v1.py\`, \`tests/test_import_fasi_facilities_v1.py\`, \`.github/workflows/import-organizations-v1.yml\`. Codice da creare dopo pilota, riusando il framework/registry/snapshot/QA già presente nel progetto.

**Due modalità e un gate, non sei fasi amministrative:**

1. **Sonda + test offline (\`--dry-run --pilot\`)**: sample HTTP su fonti ufficiali, snapshot/sha immutabile, schema inventario, parse, dedup, report \`sourceCount/parsedCount/unique/new/updated/unchanged/ambiguities/missing/errors\`; test di replay due volte e confronto output deterministici. Su CAI **non** programmare enumeration inesistente: codice campione noto e, per nazionale, prova di indice/codici o export ufficiale. Su FASI verificare attraversamento completo pagine con \`start\`, fine elenco, duplicati e pagine vuote; OSM per sede fisica.
2. **Pilota end-to-end (\`--pilot --publish-staging\`)**: campione regionale di sezioni CAI + palestre, verifica manuale di almeno 10 identità e relazioni eterogenee e tutti i conflitti; licenze, idempotenza, regressioni UI e permalink; nessun output G0 nel sitemap. Approvazione con report versionato e flag esplicito \`IMPORT_ORGANIZATIONS_PUBLISH_ENABLED\`.
3. **Produzione ricorrente (\`--publish\`)**: attivare solo i job promossi con \`workflow_dispatch\` e \`schedule\` in YAML dopo esito positivo, mantenendo modalità \`dry-run\` come default nei comandi manuali. Schedule iniziale **CAI settimanale solo dopo enumerazione**, **FASI settimanale dopo verifica completa della paginazione**, sito ufficiale palestra mensile, **eventi al massimo giornalieri** solo con feed/API stabili e permessi; frequenze configurabili con budget HTTP. Se fonte 403/429, layout cambiato, hash/schema inconsistente o boom di variazioni: \`fail-closed\`, conserva ultimo snapshot pubblicato e invia audit, **zero commit distruttivi**.

**Contratto job:** concorrenza per fonte con \`concurrency\` dedicata, timeouts e rate limit, \`permissions: contents: read\` per sondare e \`contents: write\` soltanto in publish, \`GITHUB_TOKEN\` minimo, pin di Actions/dipendenze dove previsto, cache HTTP/ETag, checkpoint e retry moderati, hard cap per run, reports come artifact temporanei **senza file privati**, snapshot sorgente durevole solo quando compatibile con licenza/privacy, no commit se content hash invariato. Scrivere in \`public/data/atlas/\` solo proiezioni approvate e senza PII, mai file raw e review. Un commit fatto con \`GITHUB_TOKEN\` **non attiva necessariamente gli altri workflow**: dopo release il job deve richiedere esplicitamente deploy secondo il pattern attuale, verificando esito, evitando dispatch duplicati.

**Stato delle prove al 28/11/2026:**
- **FASI:** prima pagina nazionale, offset 140 e pagina Veneto letti; non misurata una run autonoma completa su tutte le pagine o disponibilità per GitHub runner.
- **CAI:** JSON ufficiale per Padova \`tipo=sezione&codice=9220008\` letto; directory nazionale consultabile ma enumerazione e sottosezioni **non verificate**. Un singolo codice **non** autorizza sweep numerici.
- **OSM:** semantica tag sport=climbing / leisure=sports_centre documentata; nuovo import nazionale palestre **non ancora eseguito**.
- **Events:** pagine di sezione reali presenti; un feed WordPress REST affidabile su tutte le sezioni **non ancora dimostrato**.

## 11. Tre pacchetti verticali — consegne rapide, senza settimane di micro-step

| Pacchetto (ordine) | Lavoro integrato, con flag | Criterio per chiuderlo e proseguire |
| --- | --- | --- |
| **A — Organizzazioni Atlas** | Adapt CAI+FASI/OSM, schema organization, matching rifugi/sedi, pagine con template unico, report, test, Actions solo dopo pilot | Nomi/ID coerenti, gerarchie/ruoli non inventati, almeno 10 verifiche manuali per campione, nessuna regressione importer o URL, scheduler idempotente per fonte validata |
| **B — Collaborazione gratuita** | Audit auth/RLS esistenti, profili opt-in, claims CAI/rifugi/palestre, deleghe/revoca, proposte, evento/calendario e pannelli organizzazione | Nessuna azione privilegiata da anon, claim senza pagamento, eventi con stato/data/fonte, revoca e RLS testate, Atlante funziona se backend non risponde |
| **C — Diario e condivisione** | GPX privato e match ai sentieri, \`CommunityActivityPanel\`, \`climb_tick\` e cataloghi indoor CSV versionati, statistiche/badge, generatore Story; Garmin export standard | stesso GPX multiplo senza perdita, privacy/revoca verificate, route indoor smontata conservata, Story senza geotag nascosti, no nuove pagine Atlas da upload |

**Parallelismo intelligente:** durante pacchetto A si può realizzare in isolamento il generatore Story **solo client-side da GPX locale** (riuso parser, nessun DB): demo e test prima del social backend. Pacchetti B e C condividono auth/schema, da sviluppare sulla **stessa branch coordinata** o PR piccole non sovrapposte per file; nessuna riscrittura cross-team del catalogo degli importer attivi. Fare rilasci funzionali frequenti per pacchetto, non attendere un programma monolitico.

**Ordine dell'utente da rispettare:** completamento di sentieri/itinerari/Alte Vie/ferrate oggi in corso rimane priorità rispetto al codice importatori organizzazioni; la documentazione e i pilot isolati non bloccano il resto.

## 12. Test di accettazione e divieti di auto-approvazione

- **Dati Atlas:** import due volte stesso snapshot → stessi output; 403/429 → nessuna cancellazione e nessun nuovo deploy; duplicato nominativo CAI/FASI → review, non merge; società FASI senza impianto → resta organization senza gym; sezione CAI con rifugio non identificato → nessuna ownership inferita.
- **Community/privacy:** due utenti/due giorni stesso percorso → attività distinte; private e saved mai nei panel pubblici; revoca profilo/activity/tick/claim rimuove concessioni e proiezioni; nessun importer muta \`facts{}\` via activity.
- **Sicurezza:** endpoint backend non configurato → Atlas operativo; Auth e claim con RLS negative tests per scope; token/password/evidenze non nei log o GitHub; zero servizio a pagamento per pubblicare o rivendicare.
- **Climbing:** tick \`attempt\` ≠ \`sent\`; scala originale conservata; stesso colore indoor in due cicli → due \`settingId\`; rimozione linea non elimina diario.
- **Story:** metriche solo disponibili/derivate, export immagine reale + privacy, crop/EXIF verificati, download fallback, test browser e Safari dispositivo.
- **SEO/UI:** quality gate e fonte per ogni fatto, noindex per contenuti community e indoor effimeri, nessuna nuova sitemap per tick, 42/58 desktop e responsive mobile, risorsa ufficiale sempre consultabile senza login.

**Stop e recupero:** se manca enumerazione CAI, continua FASI e batch CAI verificati senza fake coverage; se manca API Garmin, export GPX; se backend non è pronto, Story client-side; se mancano vie indoor, diario per via non censita senza creare facts Atlas. **Non aggiungere uno step di progetto per ciascun blocco: applicare il fallback dentro il pacchetto.**

---

## Fonti operative e stato

- [CAI directory](https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/) — accesso pagina sì; enumeration non provata.
- [CAI JSON per sezione Padova](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&tipo=sezione) — risposta di esempio verificata.
- [Sito CAI Vicenza](https://organizzazione.cai.it/sez-vicenza/) — pagina e programmi reali; API WP da verificare.
- [FASI società nazionale](https://fasi.web.coninet.it/societ%C3%A0.html), [pagina nazionale offset 140](https://fasi.web.coninet.it/societ%C3%A0/societa.html?layout=elenco&start=140) e [Veneto](https://fasi.web.coninet.it/veneto/societa-veneto.html) — contenuto HTML letto, no claim API.
- [Tag OSM climbing](https://wiki.openstreetmap.org/wiki/Tag:sport%3Dclimbing) — distinguere palestra e falesia.
- [Garmin Courses API](https://developer.garmin.com/gc-developer-program/enterprise/courses-api/), [Garmin FIT JavaScript](https://github.com/garmin/fit-javascript-sdk), [Ferrostar](https://github.com/stadiamaps/ferrostar), [MapLibre RN](https://github.com/maplibre/maplibre-react-native), [Organic Maps](https://github.com/organicmaps/organicmaps) — candidati per integrare, non funzionalità attive.

**Regola finale:** prima pubblicare conoscenza accurata; poi organizzazioni che la mantengono; infine tracce e diario che la valorizzano. Nessun incentivo economico, social o algoritmico deve falsare un fatto geografico o una decisione di sicurezza.

## Foto community — estensione iterazione 3
Un solo servizio di contribuzione fotografica per entità Atlas, collegato a ID stabili e distinto dalle foto editoriali. Vedi [COMMUNITY_PHOTO_CONTRIBUTIONS.md](COMMUNITY_PHOTO_CONTRIBUTIONS.md). Il codice storico della migrazione 20261130133545 prevede nickname e bio pubblici di default per nuovi account confermati; non estendere tale default a foto, GPX, diario, completamenti o preferiti. Non modificare la scelta di visibilità già salvata. La pubblicazione delle foto segue il consenso e la revisione propri.

## Decisione community del 25 dicembre 2026

Il titolare ha richiesto amicizie reciproche, messaggi privati e tracce GPX utente con fotografie. Le amicizie e la chat estendono, senza sostituire, i principi di privacy: la richiesta richiede accettazione, il blocco interrompe l'amicizia e la messaggistica, la segnalazione rende visibile ai moderatori solo il messaggio specificamente segnalato. I contenuti privati non sono pubblicati nel repository né indicizzati.

I GPX sono originali compressi in Storage privato e restano privati fino alla scelta per singolo elemento; il profilo deve essere pubblico perché una traccia scelta appaia agli altri. Il visitatore può scaricare il file originale, con eventuali coordinate, tempi e metadati in esso presenti: l'utente ne viene informato prima della condivisione. I segmenti restano separati. Le associazioni ai sentieri sono dichiarazioni dell'autore, non classificazioni ufficiali o verifiche di sicurezza. Le tracce community negli indici sono etichettate e separate dai dati Atlas.

Le foto delle tracce vengono ricodificate senza metadati sul server; il titolare autenticato e verificato dichiara diritti e consensi e può pubblicarle automaticamente sulla propria traccia. La visibilità resta vincolata alla pubblicazione della traccia e del profilo; la moderazione può revocarla. In caso di errore nella pubblicazione resta disponibile la revisione. Le foto associate a un sentiero compaiono anche nella relativa sezione community.

## Aggiornamento del titolare: caricamento community

I nuovi caricamenti propongono la condivisione come scelta predefinita e mostrano esplicitamente che il GPX originale può contenere coordinate, orari e metadati. L'utente può scegliere il salvataggio privato prima dell'invio e cambiare la scelta in seguito; la visibilità pubblica rimane subordinata al profilo pubblico. Le scelte già salvate non vengono modificate. Una corrispondenza geometrica univoca può precompilare il sentiero come proposta modificabile, senza attestare identità o sicurezza e senza modificare i dati ufficiali Atlas. Titolo e descrizione automatici usano esclusivamente nome e misure ricavate dal GPX; le quote non disponibili non vengono inventate.

### Aggiornamento operativo: profili seguiti e nuovi GPX

Il pulsante «Segui» è distinto dall'amicizia: non concede l'accesso ai messaggi privati e l'elenco dei profili seguiti è leggibile solo dal titolare. Il blocco interrompe anche entrambe le relazioni di seguito. Il diario pubblico presenta insieme attività autorizzate e tracce visibili; non include contenuti privati.

I nuovi GPX caricati dall'area personale o dall'editor sono impostati per la condivisione, dopo aver informato chi carica che l'originale può contenere coordinate e orari. La visibilità effettiva resta subordinata al profilo pubblico. I GPX già privati non sono convertiti né pubblicati automaticamente; il proprietario può scegliere di condividerli. Questa distinzione evita di cambiare retroattivamente le scelte sulla privacy.

### Verifica operativa account e foto

La registrazione usa conferma via email. Il collaudo con account tecnici reali ha coperto registrazione, conferma, accesso, recupero password, ruolo amministratore, GPX, foto, seguito, amicizia, messaggi, blocco ed eliminazione dell'account temporaneo. I contenuti di prova sono stati rimossi. Il feed delle persone seguite mostra soltanto tracce pubbliche di profili pubblici e non presenta attività private come condivise. La protezione Supabase contro password note come compromesse risulta da verificare nella configurazione Auth.
