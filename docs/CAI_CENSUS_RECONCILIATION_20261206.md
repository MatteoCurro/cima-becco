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
