# CAI: fonte primaria istituzionale, schede di sede e mappa — revisione 29/11/2026

## Decisione di prodotto

La directory **corrente** `https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/` passa davanti ai PDF storici nella pipeline CAI. Nella sua versione indicizzata contiene **528 risultati** con titolo, indirizzo della sede, mail/PEC istituzionali e link «Dettagli». Il sito dispone di una mappa Leaflet `/mappa-sezioni-nazionali/`, ma la pagina può segnalare «Errore nel caricamento delle sezioni»: non assumere che ciò confermi disponibilità di GeoJSON o coordinate di tutti gli enti.

**Non confondere 528 schede di directory con le 524 sezioni + 308 sottosezioni nel Bilancio CAI 2025:** il sito può filtrare/impaginare; conta la verifica reale del layout, della paginazione, del tipo e del totale. Una sezione nazionale (AGAI/CAAI/CNSAS), una sezione territoriale e una sottosezione hanno ontologie diverse, che un titolo abbreviato non può sempre chiarire.

## Contratto di acquisizione e mappatura

1. `scripts/discover_cai_public_directory_v1.py` legge *solo il sito ufficiale pubblico*, in HTML oppure tramite un browser standard che esegue i normali script della pagina; **non accede ad API con 403, non cambia identità del client, non usa autenticazione/cookie o enumerazione indovinata**. Il primo pilota limita la navigazione alla pagina principale e non dichiara coverage di pagine che non ha letto.
2. Per ciascuna card visibile cattura, se presenti: denominazione, `subtypeCandidate`, indirizzo letterale della **sede**, contatti organizzativi, URL «Dettagli», codice CAI *solo se letteralmente presente nell'URL istituzionale*, timestamp e fonte. Mantiene `candidateId` distinto dall'`organizationId` canonico.
3. Le **coordinate non sono dedotte** dalla mappa generale, dai centroidi delle regioni, dalla località nel nome o dal testo di un indirizzo. `headOffice.geo.point` è un punto solo se la card contiene un lat/lon esplicito e plausibile: `method=official_card_explicit_coordinate`, precisione `source_reported_unverified_office`. Per la successiva geocodifica dell'indirizzo CAI si ammette soltanto match preciso del civico, verifica del Comune e fonte del geocoder/OSM con timestamp; ambiguità o solo centro abitato → `null`, nessun pin. La mappa è della **sede sezionale**, non del territorio di attività o dei rifugi posseduti.
4. I link di sottosezione → sezione sono prove di **gerarchia esplicita**; la posizione della sede **non prova** `parentOrganizationId` né la proprietà di sentieri/rifugi. G0/G1/G2 e schema unico `DetailLayout` invariati.
**Mappa senza coordinate CAI:** se la card contiene soltanto l'indirizzo, `scripts/reconcile_cai_office_geopoints_v1.py` permette di allegare in staging una **prova OSM già esaminata**, non avvia richieste massive a geocoder pubblici. Accetta solo URL dell'oggetto OpenStreetMap, fonte ODbL-1.0, lat/lon nel bounding box italiano, coincidenza di indirizzo CAI completo + via + civico + Comune e, se indicato, CAP. Prove multiple, senza numero civico, di un Comune diverso o anteriori alla modifica dell'indirizzo sono rifiutate; le coordinate già esplicitate dalla singola card istituzionale hanno precedenza. Il risultato è sempre un candidato `publishable=false` finché manca l'identità corrente della sezione.

5. `528 risultati` della pagina pubblica e `524+308` del bilancio 2025 sono **numeri di fonte diversi**, usati per crosscheck, non come contatori obbligatori di pubblicazione. Un parser che trova una sola pagina di un elenco più ampio segnala `hasUnloadedPages` e non dichiara copertura completa.
6. La scheda dettaglio CAI (fonte corrente) è da privilegiare per sito, sede e altre informazioni ammesse. L'API legacy `responseWebServiceCAI.php?codice=...&tipo=...` rimane il passaggio di **identificazione esplicita** del codice, non la fonte per indovinare un ID. Gli elenchi ufficiali locali (SAT/CAI madre/regionale) servono per colmare e verificare le sottosezioni non mostrate direttamente dal nazionale.
7. La CI `pilot-cai-public-directory-v1.yml` verifica parser offline e acquisizione reale tramite normale browser del sito, scrive soltanto in `build/`, conserva artifact e fallisce **senza sostituire** l'ultimo dataset buono se il sito non espone card o blocca il caricamento. Nessuna release né cron fino a prova d'accessibilità, completezza, rate limit e regressioni.

## Risultato attuale

Questa è una **correzione tecnica dell'importer**: struttura pronta e PR per test reale, non una dichiarazione di disponibilità di coordinate o import completo delle 832 organizzazioni. Per avanzare dalla scoperta alla pubblicazione servono risultati dei workflow, l'esplorazione delle schede dettaglio, la paginazione effettiva e il confronto con i codici CAI e le fonti gerarchiche.

Rispetta `AGENTS.md`, Bibbia §1 (fonti, identità, coordinate e quality gate) e §34 (organizzazioni). Non tocca importer trekking, ferrate o arrampicata paralleli.
