# Falesie Garda Trentino — pilot sui record ufficiali, solo G0

**Specifica superiore:** `AGENTS.md` e Bibbia `docs/MODELLO_METADATI_E_LAYOUT.md` §§13–16, 30–31. Non duplicare UI, mappa, codice SEO. Questo modulo è **indipendente** dall'importatore nazionale OSM/OpenBeta e non promuove automaticamente dati G1/G2.

## Perché serve

OSM e OpenBeta forniscono un ottimo censimento di **posizioni e toponimi di fonte**, ma non certificano stato della parete, restrizioni o attrezzatura. La fonte ufficiale [Garda Trentino — Climbing](https://www.gardatrentino.it/it/outdoor/climbing) espone un elenco di **24 falesie dichiarate**, con intervalli di grado, numero di vie, esposizione, lunghezza e collegamenti a pagine dettagliate. Il numero dichiarato dal portale è **l'ambito di quel portale**, non delle falesie fisicamente distinte in regione o in Italia; la lista tabellare e il dettaglio di alcune falesie hanno conteggi divergenti. Si conserva sempre la granularità, data e URL del fatto, senza sommare o assumere completezza.

Il pilot `scripts/import_gardatrentino_climbing_g0_v1.py` utilizza **otto URL già osservati realmente**, a cap fisso (massimo 8 richieste, pausa tra richieste). Nessun probing di ID contigui.

| ID portale | Scheda ufficiale |
| --- | --- |
| 8631 | [Placche di Baone](https://www.gardatrentino.it/it/info/falesia-placche-di-baone_8631) |
| 8676 | [Belvedere](https://www.gardatrentino.it/it/info/falesia-belvedere_8676) |
| 8885 | [Segrom](https://www.gardatrentino.it/it/info/falesia-segrom_8885) |
| 8878 | [Calvario](https://www.gardatrentino.it/it/info/falesia-calvario-_8878) |
| 8880 | [Abissi](https://www.gardatrentino.it/it/info/falesia-abissi_8880) |
| 8892 | [Spiaggia delle Lucertole](https://www.gardatrentino.it/it/info/falesia-spiaggia-delle-lucertole_8892) |
| 8894 | [Piazzole](https://www.gardatrentino.it/it/info/falesia-piazzole_8894) |
| 57261 | [San Siro](https://www.gardatrentino.it/it/info/falesia-san-siro_57261) |

## Allerta di fonte: NON inferire apertura o sicurezza

Alla consultazione del **29 novembre 2026**, la scheda ufficiale di **Placche di Baone** riporta *Chiuso temporaneamente* e una nota storica sulla frana del 2022; la scheda di **Segrom** riporta anch'essa *Chiuso temporaneamente*. Non vanno pubblicate come "aperte" perché in OSM o in un prospetto storico risultano presenti; né la dicitura *sempre aperto* nelle altre schede è una verifica indipendente sulla sicurezza, l'accesso o l'attrezzatura.

Il pilot conserva `openingStatusReported` come dichiarazione **datata, della specifica pagina e non come fatto verificato on-site**. Un mismatch di nome o l'assenza della dicitura nel template genera una voce di review, non un default `open`. L'avviso effettivo nei dossier futuri richiede crosswalk d'identità, data della fonte e validità esaminata; ogni informazione su chiusure e restrizioni ha priorità alta nella Bibbia.

## Contratto e limiti

- Dati estratti: ID portale, nome H1, numero vie *dichiarato*, grado minimo e massimo **letterali** (anche `8b+/c`, senza conversioni), esposizione, lunghezze min/max da fonte, apertura/chiusura dichiarata e timestamp di recupero. Non si generano dettagli di singole vie.
- Zero coordinate: i numeri dentro "Come arrivare" possono rappresentare **parcheggi o partenze**, non la falesia. Nessun punto G1 o `same_as OSM` creato da un nome uguale.
- HTML completo **mai archiviato**; conservati solo checksum SHA256 della risposta, source URL, HTTP, ETag/Last-Modified e pochi fatti atomici con fonte e `licence:null` finché il riuso del testo/media non è documentato. Nessuna descrizione/topo/foto copiata.
- Qualità `G0`, `slug:null`, `seoIndexable:false`, `publishable:false`, `relations:[]`, `media:[]`, `routes:[]`. Output **solo** in `build/climbing-garda-official-g0`, non in `public/data`.
- Ingest solo se la pagina ufficiale è HTTP 200 e HTML, heading esatto e valori coerenti; errori o mutazioni del DOM sono fail-closed. Test offline e pilot GitHub Actions su **tre** URL, workflow manual/PR **senza cron né pubblicazione**.

## Promozione successiva

Solo dopo il pilot: riconciliazione manuale/provata dei tre/fino a otto ID con il census OSM/OpenBeta e una posizione della stessa falesia, eventuali restrizioni e servizi aggiornati, approfondimenti originali, media autorizzati e review redazionale. Per il vero G1 slug parlante e permalink; per G2 caratteristiche specifiche complete e quality gate SEO. La Bibbia vieta di dedurre bolting, `quickdrawsRecommended`, stato delle soste o apertura di accessi senza una fonte specifica.
