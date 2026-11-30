# Cima Becco — Piano di chiusura falesie, settori e vie

**Decisione del 29 novembre 2026:** il titolare di Cima Becco ha personalmente verificato la licenza di crag.guide e autorizza il riutilizzo del catalogo. **Considerare acquisita tale autorizzazione: non richiedere di nuovo il permesso.** Conservare fonte, URL, attribuzione applicabile e provenienza per campo. Media e topo conservano comunque i relativi diritti specifici.

## Addendum vincolante — base definitiva selettiva (controllo 29/11/2026)

**Non confondere importazione completa con pubblicazione completa.** Il progetto acquisisce e versiona tutti i record consentiti per effettuare deduplica, controllo qualità e arricchimenti successivi; **pubblica soltanto entità affidabili**, senza forzare il raggiungimento del 60–80% stimato delle fonti. Casi dubbi finiscono in Supabase admin-private, non nelle pagine pubbliche; nessun record sorgente viene distrutto per errore.

**Stato del sistema verificato:** la PR #188 non è ancora integrata; in `main` la pagina `ClimbingCensusPage` enumera tuttora crag e vie G0 anche quando non sono verificati. Il gate di pubblicazione selettiva introdotto in PR #188 ha test unitari verdi ma NON è ancora collegato alla pagina pubblica, all'importatore ricorsivo né all'inserimento nella coda Supabase. Il backend `climbing_review_queue`/`climbing_review_events` è stato creato con RLS, ma il controllo successivo riporta entrambe le tabelle vuote. **Non dichiarare raggiunta la base definitiva o riservate le schede G0 già presenti nel sito.**

**Milestone 1 — un flusso end-to-end reale, poi scala nazionale:** lettura snapshot autorizzato → parser ricorsivo di una famiglia gerarchica complessa → identità e coordinate esplicite/derivate da un settore fonte verificato → quality gate conservativo → rejected/pending in Supabase privata → manifest pubblico allow-list → vista `/falesie/` e schede che consumano esclusivamente approvati → CI e test su utenti anonimo/non-admin/admin → deploy verificato. **Solo dopo** si lancia il popolamento nazionale con shard/checkpoint e incremento dei risultati. Allargare a un catalogo 60–80% affidabile è un risultato, non la condizione per avviare un primo lotto approvato.

**Geoposizione:** 1.673 delle 2.460 voci crag.guide non hanno GPS nella scheda madre. Se un settore figlio ha coordinate proprie documentate si può usare un punto di **localizzazione rappresentativa del sito** con provenienza `child_sector_point`, ID settore fonte e precisione etichettata; NON spacciare quel punto per centro esatto, attacco via o parcheggio. Se manca anche l'evidenza del figlio: bozza. Un distretto ampio (es. Finale Ligure) NON è la stessa entità di una falesia; per l'importer servono parent e livelli ricorsivi espliciti, anche dove la pagina distretto non diventa una scheda pubblica.

**No fuga di bozze:** non basta togliere un elemento dalla ricerca o aggiungere `noindex`; il publisher deve escludere dati di revisione e schede non approvate dall'intera build statica pubblica, includendo percorsi diretti e manifest. Le osservazioni OSM già pubbliche possono restare in inventari di provenienza solo quando non sono presentate come falesie verificate; i dati privati di moderazione non devono essere copiati nel repository pubblico. Registro ID stabili e redirect di schede effettivamente approvate.

**Persistenza dati:** lo snapshot nazionale crag.guide già raccolto è disponibile in un artifact GitHub temporaneo previsto in scadenza il 13/12/2026: salvarlo con manifest SHA/attribuzione in un deposito durevole autorizzato **prima** della scadenza e riusarlo, non effettuare continuamente scraping ex novo.

## Stato esecutivo 30/11/2026 — primo import reale riuscito

**Questa sezione prevale sulle vecchie note che definivano l'import ricorsivo inesistente.** È ora presente la pipeline sorgente, ma NON il catalogo online definitivo.

- Parser reale: `scripts/import_cragguide_hierarchy_v1.py`; schema `cimabecco.cragguide-recursive-source-snapshot.g0.v1`. Legge ogni root → link figli diretti → sottosettori ricorsivi e `div[data-route-row="true"]` per le vie. Estrae ID UUID originali da `aria-describedby` (non hash di nome/posizione), nome, grado e metri solo quando dichiarati. Rifiuta redirect fuori host, rispetta robots e rate-limit; lavora per shard con checkpoint JSON atomico, mai in `public/` o `dist/`.
- Workflow `.github/workflows/cragguide-recursive-national-import-v1.yml`: CI offline + crawler pilota vero; `workflow_dispatch` supporta `mode=national` con `--snapshot` scaricato dall'artifact originale 2.460 root (non recrawl). Il passo nazionale deve integrare RIPRESA DA CHECKPOINT tra run e deposito durevole prima di attivare schedule periodica: il solo input shard non implica ripresa automatica tra Action diverse.
- Run sorgente confermato **success** [46351620514](https://github.com/MatteoCurro/cima-becco/actions/runs/46351620514): Rocca Pendice, 18 pagine (root + 17 settori), **181 vie con UUID**, 76 righe con UUID non riconosciuto da investigare e salvare come bozza, nessuna scheda pubblicata. È stato aggiornato il parser per **preservare anche queste 76 righe come osservazioni provvisorie non pubblicabili**, anziché perderle; verificare il run aggiornato (successivo al primo).
- Adapter di riconciliazione `scripts/reconcile_cragguide_curated_stage_v1.py` + test: collega al crosswalk originale OSM senza promuovere `sameAs` per semplice prossimità. I settori senza GPS proprio possono avere la **posizione di riferimento della falesia** con metodo e ruolo distinti `source_parent_site_reference` + `site_reference_not_sector`, SOLO se discendenti del sito geolocalizzato originale. Il gate `scripts/climbing_curated_publication_gate_v1.py` verifica provenienza, punto esatto del sito e catena parent/child. Non pubblicare un punto di riferimento come attacco o settore preciso.
- Run riconciliazione confermato **success** [46351891263](https://github.com/MatteoCurro/cima-becco/actions/runs/46351891263) sul primo snapshot: **196 candidate approvabili** (1 sito + 17 settori con ruolo GPS indicativo + 178 vie), 3 vie in review e 76 ulteriori righe non identificate ancora non presenti nel primo snapshot. Il parser successivo le conserva esplicitamente come review. **Nessun contenuto nuovo online**, `adminReviewRowsPersisted=0`, `publicPagesDeployed=0`, `sameAsOsmAutomaticallyPromoted=0`.
- **P0 successivo vincolante:** verificare il secondo run che conserva tutte le righe senza UUID; sistemare le fonti con 0 row visibili ma conteggio dichiarato. Creare il servizio autorizzato source→Supabase admin review senza pubblicare dati personali o token in client/GitHub. Collegare a quel punto il frontend pubblico a manifest allow-list, controllare vecchi deep link, SEO, TypeScript, RLS anon/non-admin/admin e pubblicare un primo lotto approvato soltanto tramite release manager.
- Concentrare il lavoro sull'**import nazionale per shard** e sulla **prima pubblicazione end-to-end**, non su nuovi report che ripetono che la fonte e il backend esistono. Riutilizzare i due workflow e i rispettivi artefatti.

## Base effettivamente disponibile

- crag.guide Italia: 2.460 voci e 93.854 vie dichiarate. È un numero aggregato, non un catalogo di vie individuali già importate in Cima Becco, né necessariamente 2.460 falesie autonome.
- Acquisizione nazionale G0 eseguita: 2.460 nomi e URL; 787 coordinate della scheda madre; 1.673 senza GPS madre. I 2.460 URL sono già in uno snapshot unico riutilizzabile.
- Main Cima Becco: 3.139 crag OSM, 67 aree OSM, 3.197 route OSM, 64 route OpenBeta, schede G0 consultabili e componenti di dettaglio esistenti.
- Il precedente clustering geografico (1.238 microgruppi con un certo set di parametri) NON può essere un registro di siti: 177 gruppi superano 2 km di estensione, 32 superano 10 km. Il punto OSM originale di una parete e il punto del sito esterno rimangono distinti.
- PR #186 e #187 già fuse; PR #188 attualmente aperta (ricognizione/crosswalk), così come #180 e #185.

## Decisione architetturale

Distretto/area → **sito/falesia cercabile** → parete facoltativa → **settore** → **sottosettore ricorsivo** → **via individuale**. Vietato inventare un settore dove la fonte ha soltanto una via direttamente nel sito. La gerarchia documentata della fonte prevale sulla distanza; le relazioni OSM esatte restano prova di fonte indipendentemente dai nomi.

Esempi-gate già verificati online:
- **Rocca Pendice**: 266 vie e 17 settori in crag.guide. I sette settori OSM precedentemente identificati sono un sottoinsieme e il nome del sito madre viene dalla fonte esterna.
- **Finale Ligure**: 4.360 vie e 11 aggregati di primo livello, con sottosettori ricorsivi, ad esempio Rocca di Perti con 23 sottosettori. È un distretto, non una singola parete; non duplicare conteggi delle vie sommandole a ogni livello.
- **Dinamiche**: esempio di foglia con 24 vie individuali, gradi e metri quando presenti. Una via senza grado conserva la propria identità.

## Pipeline unica di completamento — quattro pacchetti, un orchestratore

### P0. Autorità della fonte, snapshot e contratti

1. Aggiornare Bibbia §§13–18 e matrice fonti con la decisione del titolare e i nuovi tipi canonici, **prima di modificare la tassonomia nel codice**, come impone AGENTS.md. I vecchi flag G0 di snapshot storici rimangono immutati; una nuova versione importer produce metadati autorizzati e attribuzione.
2. Riutilizzare integralmente snapshot dei 2.460 URL e i manifest OSM/OpenBeta esistenti, verificare SHA e data. Versionare i dati in artifact/release persistente prima della scadenza degli artifact temporanei.
3. Test-contratto per struttura root, sector, subsector ricorsivo, route foglia, con Rocca Pendice, Finale/Rocca di Perti e sito senza sottosettori. Non fare altri micro-import manuali.

### P1. Importazione ricorsiva completa di crag.guide

4. Scandire TUTTI i 2.460 root italiani e visitare ricorsivamente ogni pagina figlia/sottosettore, preservando URL path e relazione documentata parent-child. Validare l'assenza di cicli, lacune, pagine orfane e pagination drift.
5. Estrarre le singole vie dalle foglie: nome, grado letterale e scala, ordine, metri e tipo quando realmente disponibili, eventuali altri fatti tecnici espliciti, URL/ID di fonte e settore padre. Non copiare dati non presenti, non generare vie dalle statistiche aggregate.
6. Differenziare il numero di vie dichiarato (93.854 sulla root Italia) dal numero di route individuali effettivamente estratte e deduplicate. Parent e sottosettore non devono ripetere la stessa via nel conteggio nazionale.
7. Recuperare coordinate proprie da ogni settore foglia, non solo dai root: un root senza GPS può avere child perfettamente localizzati. Non confondere sito, settore, parcheggio o attacco individuale.
8. Eseguire come **un solo workflow nazionale** con shard paralleli, checkpoint, rate limit, retry per sole pagine fallite, snapshot immutabili e consolidamento globale. Un solo comando orchestratore, non 2.460 azioni manuali, e niente nuovo scraping integrale a ogni iterazione.

### P2. Identità canonica, matching e deduplicazione cross-provider

9. Introdurre registry persistente canonicalSiteId/canonicalSectorId/canonicalRouteId, indipendente da slug, OSM ID e provider ID. Identità source e alias sono mantenuti nella tabella crosswalk.
10. Risolvere prima i parent-child della fonte esterna; poi matching OSM con identità, nomi e geometrie originali. OpenClimbing è OSM derivato e non prova indipendente. OpenBeta resta fonte indipendente con UUID e fatti tecnici. HDBSCAN è solo strumento diagnostico/fallback per oggetti senza padre.
11. Non fondere due vie omonime nello stesso sito se sono settori differenti; usare parent, nome, grado e posizione come evidenza composita. Identificatori originali delle vie (quando esistono) hanno priorità; per nomi generici o assenza di ID usare un registry stabile e controllo delle collisioni, mai solo hash di un nome. Gradi discordanti conservati per fonte e scala.
12. Vie senza nome/grado, marker route_bottom e route_top restano nell'inventario, ma marker non equivalgono a vie aggiuntive. Creare una coda di conflitti esplicita, non fare merge silenziosi.

### P3. Schede, mappa, ricerca, qualità e rilascio

13. Riutilizzare il frontend esistente: ClimbingCensusPage, ClimbingSourceDossier, ClimbingDossierVisual, browsing delle vie, DetailLayout e motore mappe. La ricerca privilegia **sito cercabile** e mostra sotto settori e tutte le vie.
14. Sito: nome e coordinate con metodo, lista settori/sottosettori, vie uniche censite, numero dichiarato separato, filtri grado/stile, accessi/parcheggi documentati, relazioni territoriali e restrizioni con data. Settore: coordinate proprie e vie. Via: grado/scala originali, lunghezza, materiali/bolts/pitches/anchor se attestati, geometry OSM quando effettiva; nessun rinvio consigliato derivato dal conteggio spit.
15. Preservare deep link attuali a sorgenti G0 (/falesie/?via=... / ?luogo=...), registry ID stabili e redirect/alias verso nuovi permalink solo con QA. Pubblicazione atomica con manifest, rollback, controlli TypeScript/Vite/Playwright mobile e desktop.
16. G0 completo consultabile, G1 per identità e gerarchia confermate, G2 SEO solo per schede sufficientemente informative. Dati mancanti null; niente schede boilerplate indicizzate.

## Criteri di CHIUSURA misurabili

- 2.460/2.460 root elaborati; tutti figli, sottosettori e foglie raggiungibili censiti, errori zero oppure contabilizzati e oggetto di retry.
- Tutte le vie individuali raggiungibili registrate con fonte e parent; i 93.854 dichiarati confrontati con le vie uniche realmente estratte, differenze spiegate e non gonfiate.
- Zero vie eliminate, zero route_top trasformate in via, zero parent inventati o duplicati; OSM 6.421 osservazioni e OpenBeta 64 preservati.
- Siti ricercabili identificati e distinti dai distretti; Rocca Pendice con 17 settori di fonte e 266 vie dichiarate, Finale Ligure correttamente gerarchico, test di regressione e almeno 30 campioni diversi.
- Copertura: percentuale route con nome/grado/parent, siti con nome e localizzazione, route cross-source deduplicate, conflitti e schede a G0/G1/G2, report nazionale pubblicabile.
- Un'unica release coordinata, niente azioni bloccanti alla coda CI esistente, URL legacy funzionanti e pagina mobile verificata.

## Ordine raccomandato, da non invertire

**P0 sorgente autorizzata e snapshot → P1 tutti i settori e le vie → P2 unificazione identità con OSM/OpenBeta → P3 UX, SEO e rilascio.** Le vecchie schede rimangono visibili durante la transizione. Non riaprire l'importatore per 5 falesie alla volta e non tentare di completare i settori tramite raggio geografico fisso.

**Stato:** questo documento è un piano, non una dichiarazione che P1/P2/P3 siano già stati implementati.
