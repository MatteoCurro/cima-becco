# VieFerrate.it — lotti editoriali G0 → G2 (29/11/2026)

## Stile editoriale obbligatorio

Le schede devono avere il tono di una guida di montagna: testo autonomo, descrittivo e pratico, non una relazione sul progetto di importazione. Nel titolo, sommario, descrizione del percorso, avvicinamento, rientro, preparazione e SEO non usare formule autoreferenziali come «nel nostro catalogo», «il nostro archivio», «questa scheda», «abbiamo censito», «Cima Becco propone», né sigle operative G0/G1/G2 o gergo tecnico dell'importatore. Descrivi invece il territorio, la via, le difficoltà, la progressione, gli accessi, i tempi e gli aspetti da valutare.

L'attribuzione a VieFerrate.it e gli eventuali confronti con altre fonti stanno nei campi dedicati, non ripetuti in ogni frase editoriale. Evita automatismi come «la fonte riporta», «secondo l'archivio»: racconta direttamente l'itinerario, mantenendo cautela su dati storici e condizioni non verificate. Non creare finte certezze su apertura, sicurezza, stato delle attrezzature, coordinate di attacco o sentieri di raccordo. L'avvertenza di sicurezza generale deve stare nell'apposito blocco, non ripetersi in ogni paragrafo. Lo stile si applica sia al primo lotto sia a tutti i successivi e viene verificato dal quality gate.

## Obiettivo operativo
249 documenti censiti, massimo **30 nuove fonti per esecuzione** del lavorazione editoriale in lotti, fino a completamento. La coda parte dall'ordine originale dei 249 record e non rielabora sourceId già nel ledger. Un lotto è un massimo, non un obbligo di pubblicazione: se 15 fonti non sono verificabili, possono finire in revisione. Il job di riconciliazione nazionale OSM continua autonomamente; non duplicarne il lavoro e non toccare import CAI, arrampicata o trekking.

## Fonti e diritti
L'utente ha dichiarato il permesso dell'autore di VieFerrate.it al riuso integrale dei contenuti con Creative Commons. Conservare fonte, autore quando noto, URL, licenza o variante effettivamente individuata; una fotografia, un GPX o un contributo di terzi necessita della propria autorizzazione/licenza. Per la versione di Cima Becco redigere testo originale sulla base delle relazioni: caratteristiche, accesso stradale, avvicinamento, parte attrezzata, rientro e osservazioni, distinguendo fatti da valutazioni e storicizzando le condizioni. Non copiare descrizioni di Ferrate365: usarlo soltanto per riscontro indipendente di nomi/localizzazione/fatti.

## Fonte di verità e stati
- Censimento immutato: `public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json` (249).
- Ledger: `data/snapshots/ferrata-vieferrate-editorial-ledger-v1.json` (`records` keyed `sourceId`), fuori dalla cartella pubblicata dal sito.
- Release G2 dedicata: `public/data/atlas/ferrata-vieferrate-reviewed-v1.json`. Per ora contiene zero elementi, non può aggiungersi alla mappa fino all'integrazione del suo adapter verificato e della generazione SEO.
- Una frana, un intervento di manutenzione o una chiusura temporanea non costituiscono motivi per escludere una ferrata fisicamente esistente. Il sito è una guida editoriale permanente, non un bollettino delle condizioni correnti. Non dichiarare vie aperte o sicure, e non pubblicare cronaca di ordinanze, smottamenti e riaperture. Una rimozione definitiva delle attrezzature, comprovata, mantiene il record come documento storico non indicizzato.
- Stato assente nel ledger = `pending`. Stati terminali: `published`, `linked` (alla G2 già presente, non duplicare), `review` (nessuna corrispondenza sufficiente), `error` (errore tecnico, possibilmente ritentabile). Ogni stato registra `sourceUrl`, `checkedAt`; review/error includono `reason`.
- La tipologia è obbligatoria: `kind=ferrata` oppure `kind=equipped_trail`; il sentiero attrezzato non può essere etichettato automaticamente come via ferrata.
- Un record G2 pubblicabile richiede `canonicalId` stabile, `slug`, `name`, `identityEvidence` (almeno VieFerrate e una fonte indipendente), `geo` (lat/lng/role/sourceUrl/method), `editorial` (summary, ferrata, approach, return), `facts`, `attribution`, `qualityGate:G2`, `seoIndexable:true`, `routingAllowed:false`. L'assenza di grado o altra metrica è `null`, NON blocca una scheda se l'identità è certa e i contenuti sono utili.
- Le coordinate vanno corredate dal loro ruolo. `ferrata_reference` non significa attacco; `ferrata_entry` e `ferrata_exit` solo se documentati. Una line OSM reale non dimostra connettività, certificazione, stato dei cavi o percorribilità. Per gli itinerari misti distinguere le vie ferrate dai sentieri attrezzati.

## Ciclo di ogni esecuzione
1. Leggere Bibbia, main, PR e Actions. Eseguire `python scripts/check_vieferrate_editorial_batch_v1.py --limit 30`: stampa i 30 `pending` successivi e i contatori.
2. Per ciascuna delle 30 fonti: aprire relazione VieFerrate, confrontare sul web una seconda fonte indipendente, estrarre fatti con unità e scala originali, ricercare toponimi e coordinate di ruolo noto, verificare possibile duplicazione con i 17 G2 e con le altre entità territoriali. Conservare URL e ragionamento sintetico verificabile.
3. Produzione editoriale originale della scheda; verificare contenuto tecnico, SEO, titolo e URL. Solo dubbi significativi d'identità/luogo → `review` con motivo esplicito; errori tecnici → `error`. Mai pubblicare per il solo match di nome o prossimità.
4. Aggiornare ledger e release. Generare release con `python scripts/check_vieferrate_editorial_batch_v1.py --write-release`; con `--limit 30` senza write deve combaciare byte-per-struttura logica con il ledger.
5. Integrare l'adapter della release G2 nel DetailLayout esistente, nel catalogo e nei permalink SEO (non aggiungere altro motore di mappa). Aggiungere QA al gate di build; `noindex,follow` se non ancora G2. Nessun rendering pubblico delle `review/error/pending`.
6. Aprire PR isolata e farla passare nella coda del release manager, che verifica merge, GitHub Pages, sitemap e URL live; solo dopo dichiarare **pubblicato** il lotto. Un PR aperto o feed aggiornato non equivale a deploy.
7. Report con conteggi processati, nuove G2 realmente pubblicate, linked, review/error, URL e PR/deploy; non indicare una scheda come online se non confermata.

## Amministrazione futura
La coda non è esposta dal frontend. **Il repository GitHub è pubblico:** il ledger in `data/snapshots` non è incluso nei file serviti da Pages, ma resta leggibile sul repository; non è una protezione di riservatezza. Il futuro pannello solo-admin dovrà leggere lo stato da un backend con controllo accessi server-side (ad esempio Supabase Auth + RLS/verifica role), mai da una semplice condizione React `isAdmin` o un URL non linkato. Il pannello potrà mostrare fonte, anomalie, confronti, posizione e azioni di riconciliazione, senza renderle pubbliche finché non approvate.

## Verifiche iniziali
```bash
python -m unittest discover -s tests -p 'test_vieferrate_editorial_batch_v1.py' -v
python scripts/check_vieferrate_editorial_batch_v1.py --limit 30
```
