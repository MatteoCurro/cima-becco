# Cima Becco — runbook operativo dell'importatore grandi trekking
Stato: 28/11/2026. **Derivato vincolante** da `docs/MODELLO_METADATI_E_LAYOUT.md` §§1, 9–11, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/FONTI_ESCURSIONISTICHE.md`. In caso di differenze prevale la Bibbia.

## Obiettivo e definizione di completo

Il programma gestisce **29 progetti madre**: per ciascuno devono essere indipendentemente documentate le **tappe ufficiali**, le varianti, la presenza di una **geometria sorgente per singola tappa**, la logistica e le relazioni ai rifugi, senza inferire continuità tra segmenti che si sfiorano. `29 guide pubblicate` **non equivale** a `29 trekking con tappe complete`. Una traccia GPX non certifica transitabilità, apertura, difficoltà o pernottamento.

Tre contatori distinti, mai confusi:
- **G0**: indice ufficiale con codice e permalink; può essere non idoneo alla pagina SEO;
- **G1**: dettaglio della propria pagina ufficiale, estremi e metriche verificati; permette un articolo originale e un permalink stabile se supera il gate SEO;
- **GEO**: file GPX o GeoJSON realmente fornito dalla *stessa* fonte, validato e archiviato con checksum, più parti disconnesse separate; non è inferito da OSM né dall'articolo G1.

## Pipeline unica, incrementale e ripristinabile

1. **Registro fonti**: `scripts/trekking_source_registry_v1.json` (29 slug stabili, provider, URL, metriche realmente pubblicate); `scripts/trekking_stage_sources_v1.json` per gli originali SAT. Nessuna alterazione degli ID/slug esistenti.
2. **Acquisizione per provider**: `scripts/import_trekking_stage_gpx_v1.py` (SAT, GTA, Balteo, Alte Vie valdostane), `scripts/import_vda_alte_vie_v1.py` (17 AV1 e 14 AV2 secondo la fonte regionale) e `scripts/import_cai_sentiero_italia_v1.py` (catalogo CAI 525 schede nel test 28/11). Un provider non deve bloccare i dati validi degli altri.
3. **Parsing G0/G1**: verificare codice, ordine, identità ufficiale, estremi e metriche; distinguere varianti e differenze tra fornitori. Sorgenti senza dettaglio restano G0; dati non noti sono `null`, non zero. CAI gestisce il testo `View` e il GeoJSON del pulsante `data-track-feature`.
4. **Geometrie**: link GPX esatto dalla pagina ufficiale, hostname ammesso, controllo dimensioni e dati, coordinate nei limiti, salti e lunghezza, parti disgiunte, SHA originale; quota assente o zero placeholder non diventa profilo altimetrico. Durante indisponibilità rete i file validati e le loro chiavi non vengono cancellati.
5. **Integrazione**: `public/data/atlas/official-trek-stage-harvest-v1.json` + `public/data/trekking-tracks/<trek>/<tappa>.json`; `scripts/assemble_treks.py` produce `public/data/trekking-projects.json` e collega tappa precedente/successiva nella sola sequenza ufficiale compatibile, non per vicinanza spaziale.
6. **Pernottamenti**: nomi specifici nella pagina fonte → tipologia dichiarata e ruolo relativo alla tappa; link a rifugio/bivacco interno soltanto per identità riconciliata. Non convertire rifugio nominato in disponibilità reale. Conservare fonte, orario di acquisizione, confidenza e alternative.
7. **SEO / pubblicazione**: il generatore HTML usa **gli stessi dossier** del frontend, produce URL canonici, breadcrumb, testo editoriale originale, link tappa→madre e adiacenti, sitemap e schema.org supportato. Non creare pagine G0 vuote, `/undefined/` o schede solo template indicizzate.
8. **Audit**: `scripts/audit_trekking_coverage_v1.py` distingue per ciascuno dei 29 trekking tappe attese (quando la fonte le dichiara), tappe G1, varianti, geometrie realmente presenti e lacune; fallisce se mancano ID, fonti, integrità dei file o coerenza.
9. **Quality gate**: test offline dei parser, replay idempotente, acquisizione pilota verificata, checksum, build UI, link e sitemap; solo dopo merge si usa il workflow **esistente** `.github/workflows/import-osm-routes.yml` con deploy esplicito. Nessun cron duplicato.

## Gestione failure e tempi

- **Overpass irraggiungibile**: segnala `warning` e stato degradato; conserva shard OSM e permette al flusso CAI/GPX già superato di pubblicare dati coerenti. Non dichiara aggiornate le celle OSM non acquisite.
- **CAI non disponibile**: preserva il catalogo e le geometrie già acquisite; blocca l'esito CAI nel report finale. Fonte senza metriche: backoff di 7 giorni per non bloccare le restanti schede, errori di rete ritentabili.
- **Incremento CAI**: due batch da massimo 150 pagine con checkpoint fra loro nell'unico cron; cron OSM/trekking già attivo due volte al giorno. Nessuna richiesta della stessa scheda G1 completata se già validata e senza aggiornamenti obbligati.
- **Alte Vie VDA**: controllare una per una le 17+14 pagine dettagliate tramite link tappa successiva; una sequenza completa e verificata viene rinfrescata dopo 30 giorni, mentre una parziale viene recuperata. Le 31 tappe sono un **target**, non 31 GPX confermati prima della prima run reale.

## Fotografia prima dell'estensione VDA (28/11/2026)

29 guide madre; 4 progetti con tappe strutturate: Sentiero Italia CAI, Translagorai, GTA, Cammino Balteo. Catalogo CAI nazionale: 525 link G0, 87 dettagli G1, 105 chiavi geometriche CAI; 108 tracce GTA, 24 Balteo, 10 Translagorai; 247 chiavi geometriche nell'archivio. Le **25 guide restanti** non possiedono ancora tappe strutturate; 17+14 VDA rappresentano la prossima espansione **subordinata alla verifica del primo harvesting effettivo**.

## Prossimi gruppi da chiudere

Lotti indipendenti e non inventati, ordinati per disponibilità di pagine tappa+GPX ufficiali, non per somiglianza a relazioni OSM:
1. Alte Vie Dolomiti n. 1–9 e Dolomiti Bellunesi: usare le ripartizioni specifiche di Dolomiti Belluno/DMO e le guide di singola tappa effettivamente pubblicate; non fondere definizioni editoriali contrastanti.
2. Dolomiti di Brenta Trek, Sentiero della Pace, Translagorai già parziale, rete SAT (Porfido, San Vili, Frassati, Vigilius, Marchetti, ALPIEDI e Perimetro): adattatori alla fonte precisa, in batch e con verifica G1.
3. Via Alpina, Alta Via Merano, Tour du Mont-Blanc, Alta Via dei Pastori: fonti transfrontaliere, geometrie provenienti dal proprio provider, variante e ripartizione ufficiale esplicita.
4. Sentiero Italia nazionale: proseguire l'arricchimento delle 525 schede effettivamente scoperte, distinguendo le varianti e mantenendo la rappresentazione SAT non duplicata.

**Gate di chiusura del blocco 3**: audit senza errori d'integrità, rapporto di copertura per **tutti i 29** e indicazione onesta delle sequenze non documentate o non disponibili; nessuna dichiarazione di 100% per progetto senza riscontro della fonte ufficiale e della geometria.

## Nuovo pacchetto SAT: Porfido, San Vili, Marchetti (28/11/2026)

- `scripts/trekking_sat_official_stages_v1.json` contiene **20 record**: Alta Via del Porfido 4 tappe + 1 variante verificabile, Sentiero San Vili 6 Basso + 5 Alto, Itinerario Marchetti 4. Le descrizioni e le metriche provengono dalle **tabelle pubblicate dalla SAT**, non dalla ricomposizione di OSM; il registro conserva URL originario, metodo, licenza ODbL, data 28/11/2026 e i **20 link GPX esatti** riportati sulle rispettive pagine SAT. Il GPX deve ancora superare il download e il controllo autonomo; una URL documentata non è una traccia acquisita.
- `scripts/import_sat_multi_treks_v1.py` verifica prima identità, ordine, indicatori e collegamenti sul sito originale. **Anomalia documentale San Vili Alto tappa 4:** elenco narrativo Larzana di Montagne–Caderzone Terme, tabella S. Lorenzo in Banale–Saone; conservarla in G0, `reviewRequired`, senza scheda SEO indipendente fino a riconciliazione. Basso e Alto sono itinerari distinti, mai una sequenza unica.
- Le pagine SAT a volte restituiscono ai runner GitHub un **challenge JavaScript in inglese** (12 KB) in luogo delle tabelle ufficiali (0 link GPX/0 tabelle), pur essendo consultabili regolarmente da browser. Non è prova di assenza della fonte. Solo per questa situazione è ammesso un **fallback su snapshot già verificato campo per campo, datato**, con `sourceFetchDegraded`, `sourceLastVerifiedOn` e controllo di età massimo 180 giorni; non aggiornare fittiziamente `checkedOn` e non contare la pagina come riacquisita. Lo snapshot scaduto non crea nuove G1; conservare i vecchi dati senza cancellazioni.
- Il server GPX SAT limita le chiamate (precedenti 429): mai superare **12 richieste nuove SAT per ciclo** e una ogni 12 secondi; il resto resta in coda incrementale. Invalidità/fetch fallito non distrugge una geometria già validata.
- Tappa Marchetti 2: percorrenza su ghiacciaio con rischi e classificazione **EEA** ufficialmente indicati; la durata 08:00/09:00 è un **intervallo**, non un valore puntuale inventato. Porfido: nota di chiusura Rifugio Tonini come avviso della fonte all'ultima verifica, non apertura in tempo reale.
- Tutti i 29 trekking rimangono registrati anche quando non possiedono una sequenza G1. La copertura deve distinguere schede, varianti, GPX scaricati e progetti incompleti, per evitare metriche di avanzamento gonfiate.

## Alte Vie Dolomiti 1–8: edizioni documentate e 66 tappe (28/11/2026)

L'adapter `scripts/import_dolomiti_edition_stages_v1.py` usa esclusivamente gli otto URL singoli `www.dolomiti.it/it/itinerari/alte-vie/alta-via-n1`... `-n8` registrati in `scripts/trekking_dolomiti_source_editions_v1.json`, *senza confondere le edizioni di un editore con una certificazione CAI*. Il pilota reale GitHub Actions #46193961651 ha trovato **66 paragrafi numerati di tappa**, ordine 12+13+8+6+7+11+5+4, senza errori indice. Metadati di ogni singola tappa ricavati da titolo e pannello tecnico; le denominazioni dei passaggi intermedi restano distinte dai due estremi e dalle alternative di pernottamento. Nei titoli di tre o più luoghi, l'ultimo è promosso a destinazione soltanto quando è chiaramente un rifugio/bivacco o un centro finale dichiarato, non una cima aggiuntiva; conflitti e possibili pernottamenti alternativi restano in G0. L'Alta Via 7 usa un piccolo registro di corrispondenze esatte verificate **sul testo di fonte identico**; in caso di rinomina il gate fallisce chiuso. Le durate composte o in intervallo vengono trattate come tali, mai sommate arbitrariamente. Tutti i dati hanno provider, URL, data, metodo, valori raw quando utile. Zero nuovi GPX, zero routing dedotto.

**Attenzione alla diversità editoriale:** Dolomiti.it pubblica 13 tappe per l'Alta Via n. 2, il registro DMO Dolomiti Belluno ne pubblica 12; mantenere entrambi i valori *con la rispettiva fonte*, senza sovrascrivere la panoramica madre. Le Alte Vie 1–8 **non** corrispondono a un grafico fisico continuo navigabile senza GPX verificati. Ulteriori varianti con soli titoli o descrizioni narrative non generano automaticamente un giorno alternativo G1.

## Sentiero della Pace — indici VisitTrentino e APT, 29/11/2026

L'edizione VisitTrentino dichiara **35 giornate**, ma i sei indici pubblici attualmente contengono **34 link autonomi** a schede itinerario (8+3+9+4+7+3). La n. 31 è sotto `/it/guida/attivita-outdoor/escursioni-a-tappe/`, anziché il più comune `/it/guida/tour/`; non esiste una trentacinquesima scheda creata automaticamente. Il registro è `scripts/trekking_sentiero_pace_source_groups_v1.json`. È un'edizione consigliata che contiene anche varianti e giornate suddivise, non una certificazione di continuità del tracciato storico.

Il parser `scripts/import_sentiero_pace_visittrentino_v1.py` crea G0 dall'indice; verifica singolarmente H1, estremi e pannello tecnico per G1. Per alcune tappe l'embed Outdooractive non è disponibile nell'HTML VisitTrentino: si usa allora **solo** la pagina dell'azienda per il turismo locale (APT) con H1, lunghezza, durata, dislivelli e link "Download GPX" documentato. Le prime quattro corrispondenze già individuate (1, 9, 10 e 11) sono in `scripts/trekking_sentiero_pace_external_gpx_v1.json`, con URL APT, URL Outdooractive **esatti**, ID `_tour_...` coincidente, partenza, arrivo e lunghezza. Nessun URL è generato da un template con ID ipotetici. I binari GPX restano **candidati** fino al download, controllo SHA256, coordinate, punti e comparazione della lunghezza con la fonte. Se non c'è una geometria indipendentemente verificabile resta `null`.

Nel percorso 1 la scheda APT segnala alternativa con cabinovia al tratto attrezzato *Sentiero dei Fiori*: l'identità della tappa non equivale a un itinerario tutto pedonale; il rischio e la presenza di una variante multimodale devono restare visibili. Il download pubblico non dimostra automaticamente una licenza aperta di ridistribuzione dei file: conservare URL, titolare e revisione dei diritti, e non dichiarare appartenenza CAI/SAT o apertura corrente.

Il job riutilizza esclusivamente il cron trekking/OSM esistente; su timeout, pagine senza pannello, fonte che cambia o dati contraddittori si mantengono i checkpoint precedenti e le nuove G0 non diventano pagine SEO.
