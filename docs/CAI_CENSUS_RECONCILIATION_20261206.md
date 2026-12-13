# CAI: riconciliazione del censimento · 6 dicembre 2026

**Audit, non dati pubblicabili.** Non crea schede, revisioni o automazioni. Sezioni, sottosezioni, gruppi e rifugi non sono intercambiabili. Riusare il [report di copertura](../scripts/report_cai_census_coverage_v1.py) e il [manifest ufficiale](../scripts/cai_subsection_official_sources_v1.json), non introdurre un secondo censimento o riavviare il lavoro periodico.

## Due fotografie che non vanno sommate

Lo [snapshot nazionale G0](../public/data/atlas/cai-organizations-g0-census-v1.json) contiene 533 identità `cai_section`, nessuna sottosezione in quel file. Il [Bilancio sociale CAI 2025, p. 14](https://www.cai.it/wp-content/uploads/2026/06/Bilancio-Sociale_CAI-2025_Web.pdf#page=14) conta 524 sezioni (521 territoriali) e 308 sottosezioni (291 territoriali). Date e campi diversi: 533 − 524 non è un numero di sottosezioni mancanti. Con Trentino/Alto Adige aggregati, i confronti da risolvere per nome sono Lombardia +2, Lazio +2, Sicilia +2, Liguria +1, Campania +1, Sardegna +1. Nessuna inferenza sulla copertura odierna.

## Decisioni di identità

| Nome | Riscontro | Azione, per ora |
| --- | --- | --- |
| Monte Bulgheria | Sezione `org:cai:sezione:9238010` già presente una volta. [CAI Campania](https://www.caicampania.it/chi-siamo/sezioni/) attesta la sezione indipendente dal 2026, già sottosezione di Salerno nel 2022–2025. [Sito della sezione](https://www.caimontebulgheria.it/) e [vecchie quote](https://www.caimontebulgheria.it/quote/) mantengono tracce del cambio. | Mantenere una sola identità; storico 2022–2025, nessun parent attuale come sezione autonoma. È un riscontro nominale compatibile con lo scarto +1 in Campania, non una deduplicazione automatica di tutta la regione. |
| Bojano (variante di ricerca: Boiano) | [CAI Campobasso](https://caicampobasso.it/) e [bilancio consolidato 2024](https://caicampobasso.it/wp-content/uploads/2025/04/Bilancio-2024-_E-U_Quadro-riass_f-ASS_.pdf#page=1) attestano il legame; [CAI Scuola](https://caiscuola.cai.it/progetti-educativi/torna-in-cammino-nei-parchi-14-giugno-2026/torna-in-cammino-nei-parchi-14-giugno-2026/) conferma che è una sottosezione. | Candidata di Campobasso (`org:cai:sezione:9236001`). Codice della figlia non documentato; nessun record, URL o conteggio delle sezioni. |
| Montaquila «Valle del Volturno» | [Palinsesto locale 2026](https://caicampobasso.it/5-settembre-2026-il-cammino-dei-briganti-3-tappa-da-nesce-a-corvaro/), [CAI istituzionale](https://organizzazione.cai.it/commissione-centrale-tutela-ambiente-montano-campania/evento/promozione-del-patrimonio-dellambiente-e-della-ruralita-dellalto-fiume-volturno/) e [sito proprio](https://www.caimontaquila.it/coro-cai-mainarde/) confermano madre Isernia; CAI Scuola la distingue dalle sezioni. | Candidata di Isernia (`org:cai:sezione:9236002`), non Campobasso per il solo fatto che il calendario è condiviso. Codice della figlia non documentato; nessun record o URL. |

I 131 candidati e 46 parent link del [run storico](https://github.com/MatteoCurro/cima-becco/actions/runs/47145177434) restano il punto di partenza. Il Molise non compare nel manifest delle sette fonti di quel flusso. Il metodo per le due nuove candidate è fonte regionale o sezionale nominativa più riscontro CAI istituzionale: cognome, sigla sede, codice fiscale e contatori non sono codici CAI delle figlie. Non dichiarare 133/308 come copertura attuale (deduplicazione ancora da verificare sul nuovo estratto). Nessun cambiamento a `public/` o ai job.

Prossimi riscontri: associare le due candidate a codici figlia attestati senza numerazioni inferite; per Trentino confrontare le sezioni locali SAT già nella fonte del pilot, senza promuoverle a sezioni CAI autonome.

Baseline esatto del repository: `e8f851de9e0f51be078132fb123397e44ccfacd0`. L'API nazionale interrogata solo per i codici noti 9238010, 9236001 e 9236002 restituisce rispettivamente le sezioni attuali Monte Bulgheria, Campobasso e Isernia. Non è stato cercato un codice figlia per enumerazione. Verifiche ripetute sui due snapshot: sei scarti, quattro test del report positivi.

## Trentino: riscontro in lotto, 6 dicembre

L’adattatore esistente, applicato in sola lettura alla [directory SAT](https://www.sat.tn.it/sezioni/), restituisce **85 nomi e 85 URL distinti**, senza conflitti e sopra la soglia configurata. Il [comunicato ufficiale SAT del 13 ottobre 2026](https://www.sat.tn.it/sat-nuovi-progetti-servizio-civile-casa-della-sat-2027/) riporta lo stesso totale di 85. La [relazione SAT 2024](https://www.sat.tn.it/wp-content/uploads/2025/04/03.Relazione_di_missione_2024.pdf#page=10) chiarisce che le sezioni locali SAT non sono sezioni autonome del CAI nazionale. Il foglio nazionale 2025 conta invece 86 sottosezioni in Trentino: è una differenza documentata tra fonti, non un nome mancante identificato.

La madre compare nell’anagrafica CAI come `S.A.T.` (`org:cai:sezione:9218001`), verificata via [API nazionale](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9218001&tipo=sezione). L’adattatore in sola lettura, senza sorgente certificata di parent, non crea link verificati nelle singole righe. Nomi/URL delle 85 unità servono a riconciliare il gruppo, non sono 85 codici nazionali o nuove schede. Nessuna modifica alla soglia o al catalogo. Impronta SHA-256 dell’HTML letto: `0629c5b8794d65a8a14c5de0ddb6cfc84df962961dc4515d563b12f66ca1c5c8`.

## Sicilia: confronto nominale, 6 dicembre

La [directory regionale](https://organizzazione.cai.it/gr-sicilia/chi-siamo/sezioni-cai-della-sicilia/) elenca 19 sezioni e 5 sottosezioni. Il confronto dei 19 nomi delle sezioni con i 19 ID nello snapshot nazionale G0 produce **19/19 corrispondenze**, zero solo regionali e zero solo G0. Varianti editoriali ammesse: accenti, apostrofi, denominazione estesa di Erice, indicazione «sezione dell’Etna»/«Conca d’Oro»; niente confronti per prossimità.

- **Troina `9246021`**: già una sola identità G0. La [festa regionale di maggio](https://organizzazione.cai.it/gr-sicilia/2026/05/festa-cai-sicilia-a-troina/) la chiamava sottosezione; il [registro del CAI centrale](https://www.halleyweb.com/clubalp/zf/index.php/atti-amministrativi/delibere) documenta il parere di giugno e l'approvazione dello statuto sezionale di novembre. Non creare un secondo profilo storico.
- **Santo Stefano Quisquina dei Monti Sicani `9246022`**: già una sola identità G0 e voce non prefissata come sottosezione nella tabella regionale. La [sezione di Catania nel luglio 2026](https://organizzazione.cai.it/sez-catania/2026/07/comunicato-da-sottosezione-di-santo-stefano-quisquina/) la indica come propria sottosezione. Stato storico riscontrato, data/promozione non ricostruite senza atto; mantenere il G0 esistente, non promuovere o duplicare. I due nominativi spiegano dove cercare nello scarto 17→19, non dimostrano l’intero delta temporale.

| Candidata separata dalle 19 sezioni | Madre e prova |
| --- | --- |
| Randazzo | Catania `9246001`, [programma ufficiale sezionale](https://organizzazione.cai.it/sez-catania/wp-content/uploads/sites/16/2025/04/CAI-Catania-libretto-attivita-2025.pdf#page=134) e [conferma regionale 2026](https://organizzazione.cai.it/gr-sicilia/2026/02/la-casermetta-di-monte-spagnolo-al-club-alpino-italiano-gruppo-regionale-sicilia-sulletna-nuovo-rifugio-per-escursionisti/). |
| Alcara Li Fusi | Cefalù `9246016`, [madre esplicita sul sito sezionale](https://caicefalu.it/sottosezione-alcara-li-fusi/). |
| Taormina | Linguaglossa `9246004`, [sito della madre](https://www.cailinguaglossa.com/organigramma/) e [storia ufficiale della sottosezione](https://www.caitaormina.it/il-cai-a-taormina/). |
| Castellammare del Golfo | [CAI conferma la sottosezione](https://www.prenotarifugi.cai.it/dettaglio/?id=6314); Palermo `9246002` è ipotesi coerente con struttura della tabella, da verificare su una fonte attuale che dichiari esplicitamente la madre. ID di prenotazione `6314` non è un codice nazionale CAI. |
| Pantelleria | Petralia Sottana `9246003`, [CAI Scuola 2026](https://caiscuola.cai.it/news/parco-nazionale-isola-di-pantelleria-2016-2026-cai-scuola/). |

Quattro madri corroborate, una da confermare; zero codici figlia certificati. I cinque nomi fanno parte dell’audit delle sottosezioni, non sono nuove schede né sezioni. Nessuna modifica in `public/`.

## Verifica di parità degli export, 6 dicembre

Sui blob del commit `e8f851de9e0f51be078132fb123397e44ccfacd0`:
- Censimento: **533 ID e codici CAI distinti**, tutti `cai_section`. Dossier editoriali: **160 ID e slug distinti**, ciascuno collega esattamente lo stesso codice nel censimento, divisi in **122 G1 noindex e 38 G2 indicizzabili**. I restanti **373** non compaiono nell’export editoriale. Non sommare 533 e 160.
- Monte Bulgheria compare una volta nel censimento e una nell’editoriale con lo stesso ID; Troina e Santo Stefano Quisquina compaiono una volta ciascuno nel censimento e non nell’editoriale. Riconosciuti gli otto ID di sezione madre nominati dall’audit. Questo non assegna alcun codice nazionale alle figlie né conferma il legame ipotizzato di Castellammare.
- Verificati i valori `identityVerified=true`, `publishable=true` e la coerenza di `seoIndexable` per tutti i dossier editoriali. Nessuna sottosezione è entrata nei due file. Blob: censimento `efb375cb54b3d99e3ab116b3bd7cc9e9a9357e6f`, editoriale `18893cd79668f96a347f4fd03d528bd7145961e9`.

Riproduzione in sola lettura (dalla root del repository al commit sopra):
```sh
python3 - <<'PY'
import json
from pathlib import Path
root = Path("public/data/atlas")
g0 = json.loads((root / "cai-organizations-g0-census-v1.json").read_text())
editor = json.loads((root / "cai-organizations-v1.json").read_text())
base = {r["organizationId"]: r["sourceCode"] for r in g0["rows"]}
assert len(base) == len(set(base.values())) == len(g0["rows"]) == 533
assert g0["subsectionsIncluded"] is False
assert all(r["subtype"] == "cai_section" and r["qualityGate"] == "G0"
           and r["seoIndexable"] is False and
           r["organizationId"] == f'org:cai:sezione:{r["sourceCode"]}'
           for r in g0["rows"])
ids, slugs, gates = set(), set(), {"G1": 0, "G2": 0}
for e in editor["entities"]:
    key, q, src = e["organizationId"], e["quality"], e["sourceIds"]["cai"]
    assert key == e["id"] and base[key] == src["codice"]
    assert src["tipo"] == "sezione" and e["subtype"] == "cai_section"
    assert key not in ids and e["slug"] and e["slug"] not in slugs
    assert q["identityVerified"] is True and q["publishable"] is True
    assert q["seoIndexable"] is (q["gate"] == "G2")
    ids.add(key); slugs.add(e["slug"]); gates[q["gate"]] += 1
assert len(ids) == 160 and len(base.keys() - ids) == 373
assert gates == {"G1": 122, "G2": 38}
print("533 censite, 160 dossier (122 G1, 38 G2), 373 fuori dall’editoriale")
PY
```

**Check prima dell’ultima lavorazione:** la parità è provata sullo snapshot, non la completezza del censimento attuale. L’audit può essere chiuso senza riaprire l’intero import se il passaggio finale consegna una lista deduplicata dei casi sospesi, con criterio esplicito di promozione (codice CAI proprio + tipo e madre verificati); non pubblicare candidature senza quel riscontro e non usare il benchmark 2025 come elenco mancante.

## Consegna dell’audit: coda dei casi sospesi

Queste **sette candidate nominali** appartengono a due regioni non configurate nel [manifest delle fonti del run storico](../scripts/cai_subsection_official_sources_v1.json). Varianti nello stesso rigo non sono nuove entità. Sei hanno una madre corroborata; per Castellammare il CAI collega esplicitamente Palermo al corso **del 2016** (ripreso nell’[archivio della commissione](https://organizzazione.cai.it/commissione-centrale-tutela-ambiente-montano/2020/01/28-ottobre-al-1-novembre-2016-cai-aperte-le-iscrizioni-per-il-corso-nazionale-per-insegnanti-le-coste-del-trapanese/)), non dimostra l’affiliazione attuale. Nessuna ha un codice nazionale proprio documentato.

| Regione | Candidata | Madre / evidenza | Manca |
| --- | --- | --- | --- |
| Molise | Bojano (Boiano) | [9236001 · Campobasso](https://caicampobasso.it/) | codice figlia |
| Molise | Montaquila (Valle del Volturno) | [9236002 · Isernia](https://organizzazione.cai.it/commissione-centrale-tutela-ambiente-montano-campania/evento/promozione-del-patrimonio-dellambiente-e-della-ruralita-dellalto-fiume-volturno/) | codice figlia |
| Sicilia | Randazzo | [9246001 · Catania](https://organizzazione.cai.it/sez-catania/wp-content/uploads/sites/16/2025/04/CAI-Catania-libretto-attivita-2025.pdf#page=134) | codice figlia |
| Sicilia | Alcara Li Fusi | [9246016 · Cefalù](https://caicefalu.it/sottosezione-alcara-li-fusi/) | codice figlia |
| Sicilia | Taormina | [9246004 · Linguaglossa](https://www.cailinguaglossa.com/organigramma/) | codice figlia |
| Sicilia | Castellammare del Golfo (Castellamare nella directory) | [9246002 · Palermo (storico)](https://organizzazione.cai.it/commissione-centrale-tutela-ambiente-montano/2020/01/28-ottobre-al-1-novembre-2016-cai-aperte-le-iscrizioni-per-il-corso-nazionale-per-insegnanti-le-coste-del-trapanese/) | codice figlia e conferma della madre attuale |
| Sicilia | Pantelleria | [9246003 · Petralia Sottana](https://caiscuola.cai.it/news/parco-nazionale-isola-di-pantelleria-2016-2026-cai-scuola/) | codice figlia |

**SAT:** per le 85 unità locali, usare i nomi e URL della [directory SAT](https://www.sat.tn.it/sezioni/) e l’adattatore già configurato; mantenere il blocco separato, senza duplicarlo nella somma ai 131 candidati storici (Trentino è già fonte di quel run). Non usare il codice della SAT `9218001` per identificare una figlia. **Esclusi dalle nuove candidature:** Monte Bulgheria, Troina, Santo Stefano Quisquina (identità censite già esistenti, vedi sopra); per Santo Stefano manca l’atto che chiarisca il cambio, non un secondo ID. Gli scarti del 2025 non spiegati restano aggregati, senza segnaposto.

**Regola di promozione:** solo dopo avere il codice proprio da anagrafica o atto istituzionale, confermare tipo e nome (o alias documentato), madre attuale, unicità del codice e assenza di conflitti con lo snapshot. Un codice PIÙ una prova di identità non sostituiscono il gate editoriale. Se manca qualunque elemento, lasciare `sourceIds.cai:null`, `quality.gate:discovery_only`, `publishable:false` e `seoIndexable:false` nell’output di revisione del parser esistente, fuori da `public/` e sitemap. Non dedurre codici da sequenze, ID di prenotazione o dati associativi. L’audit del lotto si chiude qui; la copertura nazionale delle sottosezioni resta non dimostrata.

## Lazio: lo scarto 19/21 si decide per identità

Ricontrollo in sola lettura su main `3bb0247441db91a763a355ac94119c6b8676f9c7`, censimento sorgente verificato il 29 novembre: **21** codici distinti con regione dichiarata Lazio, **6** collegati a dossier G1 (Roma, Viterbo, Palestrina, Antrodoco, Aprilia, Monterotondo), **15** senza dossier editoriale. La [pagina del gruppo regionale](https://organizzazione.cai.it/gr-lazio/sezioni-del-lazio/) dichiara 19 sezioni ma non espone l’elenco nominativo nella propria pagina; rimanda al catalogo nazionale. I 21 record G0 non sono 21 dossier, e il conteggio regionale da solo non identifica gli eventuali record extra.

- **San Donato Val di Comino `9232024`**. Un solo record G0. La [storia ufficiale della sezione](https://caisandonato.it/cai/) data l’autonomia a ottobre 2026 e distingue il periodo come sottosezione di Cassino (costituita nel 2008). La vecchia dicitura di Cassino persiste in alcune pagine storiche: non creare una seconda identità e non registrare Cassino come madre attuale.
- **Guidonia Montecelio `9232025`**. Un solo record G0, come sezione nello snapshot nazionale. L’[atto pubblicato dal CAI Tivoli](https://www.caitivoli.it/wp-content/uploads/2018/10/COMUNICATO.pdf#page=1) e il suo [programma 2026](https://www.caitivoli.it/wp-content/uploads/2025/12/Programma_CAI_2026.pdf#page=6) descrivono il rapporto storico di sottosezione. Questa prova non decide lo stato a fine 2026: confrontare la risposta nazionale corrente sul codice già censito e cercare la data da fonte istituzionale prima di un dossier. Non promuovere o retrocedere per il solo disallineamento dei conteggi.

Conteggi nazionali ricontrollati sul main: **533 G0, 160 dossier (122 G1/38 G2), 373 non editoriali**, nessun dossier con identità non presente nel censimento. Blob editoriale corrente `ab023bf634e681b1a9233c650fe191621349139d`, diverso dal precedente per revisione del dato, ma parità confermata. Nessuna modifica di dati o riattivazione dell’import periodico.

### Riscontro diretto, 6 dicembre, dopo il checkpoint

Le due interrogazioni per codici **già noti** sulla fonte primaria nazionale restituiscono [SEZ. SAN DONATO VAL DI COMINO, 9232024](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9232024&tipo=sezione) e [SEZ. GUIDONIA MONTECELIO, 9232025](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9232025&tipo=sezione). L’anagrafica attuale di entrambe come sezioni è quindi risolta. Per Guidonia rimane non documentata qui la data esatta del passaggio da sottosezione, non il tipo corrente. Per i due codici non creare un record figlio aggiuntivo; non usare il 19 regionale come prova di assenza o di completezza.

Verifica anche sul dominio pubblico, non soltanto sui file Git: [export censimento](https://www.cimabecco.it/data/atlas/cai-organizations-g0-census-v1.json) e [export dossier](https://www.cimabecco.it/data/atlas/cai-organizations-v1.json) restituiscono rispettivamente **533** e **160** identità, **0** dossier senza riga base, **373** identità non editoriali. Le due verifiche sono in sola lettura. Nessuna nuova scheda, nessuna pubblicazione.
