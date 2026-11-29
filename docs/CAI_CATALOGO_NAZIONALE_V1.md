# Catalogo CAI nazionale: sezioni e sottosezioni — piano operativo / QA

**29 novembre 2026 — sviluppo isolato PR #117**. Riferimento vincolante: Bibbia §34, `AGENTS.md`, policy no-dati-inventati. Questo documento distingue **catalogo predisposto**, **candidate discovery** e **catalogo pubblicato**, che NON sono sinonimi.

## Inventario nazionale di controllo

- **Bilancio sociale CAI 2025**, pubblicazione su `cai.it`: **524 sezioni e 308 sottosezioni**. Di queste 521 sezioni e 291 sottosezioni appartengono ai 21 gruppi territoriali, tre sezioni e 17 sottosezioni alle strutture nazionali AGAI/CAAI/CNSAS. I numeri sono un *benchmark del 2025*, non una lista anagrafica 2026. `scripts/cai_census_2025_regional_baseline_v1.json` conserva fonte e valori per regione.
- L'elenco **corrente** sul sito `cai.it/sezioni-territoriali/sezioni-e-sottosezioni/` è JS/dinamico: i valori mostrati dalla pagina non forniscono automaticamente un dump accessibile, versionato, dei codici CAI e della gerarchia.
- Quattro rotte WP REST v2 formalmente pubblicizzate dal sito CAI hanno restituito HTTP 403 dai runner. Non aggirarle. La API CAI legacy con chiave ufficiale e tipo funziona per Padova, prova concreta G0 #102. Non indovinare ID.
- **Sezioni:** `discover_cai_social_report_codes_v1.py` acquisisce come *candidati storici* i codici stampati nella tabella del **Bilancio sociale 2023** e `verify_cai_historical_codes_v1.py` conferma uno per volta nomi/tipi sull'API CAI corrente. Non confondere una sezione attestata nel 2023 con una sezione attiva a novembre 2026. Sottosezioni assenti dalla tabella 2023: il parser non inventa righe.
- **Sottosezioni:** `discover_cai_subsections_v1.py` usa esclusivamente elenchi verificati sul sito CAI o siti ufficiali sezionali/regionali; registra `candidateId` stabile, nome, regione, `parentName` *se dichiarato*, URL, data, `sourceIds.cai=null` e `parentOrganizationId=null` finché non vi siano verifica del codice ed esplicito legame. Nessuna SEO/pubblicazione di candidate.

## Fonti sottosezioni nel primo batch

| Fonte ufficiale | Territorio | Come è verificata la gerarchia |
| --- | --- | --- |
| [SAT — elenco delle sezioni locali](https://www.sat.tn.it/sezioni/) | Trentino | Il CAI 2025 dichiara 1 sezione + 86 sottosezioni in Trentino: le sezioni SAT locali restano candidate **sottosezioni CAI**, mai 86 ulteriori sezioni nazionali |
| [CAI Brescia — le sottosezioni](https://organizzazione.cai.it/sez-brescia/chi-siamo/le-sottosezioni/) | Lombardia | Elenco all'interno del dominio della sezione madre CAI Brescia |
| [CAI Bergamo — le sottosezioni](https://www.caibergamo.it/sottosezioni) | Lombardia | Elenco sul sito ufficiale della sezione madre CAI Bergamo; gruppi non assimilati a sottosezioni |
| [CAI Rieti — sottosezioni](https://organizzazione.cai.it/sez-rieti/sottosezioni/) | Lazio | Elenco nel sito istituzionale della sezione Rieti; nessun gruppo informale convertito |
| [CAI Calabria — sezioni e sottosezioni](https://organizzazione.cai.it/gr-calabria/sezioni-e-sottosezioni/) | Calabria | Singola dicitura della forma "Sottosezione X (Sez. di Y)" |
| [CAI Campania — sottosezioni](https://www.caicampania.it/chi-siamo/sottosezioni/) | Campania | Coppie adiacenti **Sottosezione di X** / **sottosezione della sezione di Y**, senza prelevare PII da nomi di dirigenti, mail personali o numeri telefonici |

Questo è un batch **parziale**, non 308 record con codici correnti: ogni lista mantiene il proprio minimo di risultati attesi; discordanze, HTML alterato, blocchi HTTP o un collegamento ambiguo lasciano invariata l'ultima proiezione valida.

## Ordine di chiusura

1. **CI e fonti:** rendere verdi sintassi, parser e workflow; estrarre il PDF 2023 da `cai.it`, dimostrare almeno 300 codici 2023 realmente elencati, validare nomi/regioni e acquisire sorgenti ufficiali sottosezioni con report di copertura, tutto in `build/`.
2. **Identità nazionale:** usare codici del PDF 2023 e della directory ufficiale come chiavi candidate *soltanto se pubblicate nella fonte*; verificare codice + tipo + nome contro il servizio CAI corrente, preservare conflitti/orfani. La fonte corrente e la fonte storica restano distinte nel JSON.
3. **Gerarchia:** acquisire le sottosezioni mancanti da elenchi CAI regionali e siti madri, e i loro **codici ufficiali** tramite elenco istituzionale/export o servizio autorizzato. Promuovere `parentOrganizationId` solo con rapporto esplicito e identità corrente della madre; mai per provincia o prossimità.
4. **Schede:** per sezioni e sottosezioni verificate distinguere sede legale/operativa, contatti istituzionali, attività, corsi/eventi datati, pagina dei rifugi/sentieri **solo se gestiti o posseduti con prova**, media e stemmi/licenza esatta, testi originali con fonte e storia; usare `DetailLayout` unico, G1 noindex, G2 SEO solo con qualità sufficiente.
5. **Pubblicazione e manutenzione:** rilasciare solo proiezioni G2 con test, build UI, sitemap, credits e rollback verdi. Pianificare cron **solo dopo** verifiche di accessibilità, copertura e monotonicità dei dati, con snapshot idempotenti/limiti e staging fail-closed.

**Metriche reali:** `report_cai_census_coverage_v1.py` misura per ogni regione i candidati di sezioni del 2023, i candidati di sottosezioni da elenchi ufficiali, le identità di sezioni 2026 confermate e i parent già collegati, confrontando solo descrittivamente i quantitativi del 2025. **Nessuna lacuna viene riempita da una riga fittizia.**

Il passaggio da "pipeline pronta" a "catalogo CAI nazionale chiuso" richiede **l'anagrafica dei 524+308 record con identificativo, tipo e gerarchia verificati** o copertura equivalente aggiornata, test e deploy. Ad oggi questi requisiti non sono ancora dimostrati: la PR è correttamente in staging, senza indice pubblico nazionale.
