# CAI — G1/G2, bacheca corsi e notizie, media e relazioni

**Data:** 29 novembre 2026. **Specifica vincolante:** Bibbia canonica §34 e Piano importatori.

## Verifica reale delle fonti

- Padova: il precedente pilot G0 ha acquisito ufficialmente il record CAI con codice 9220008 (run GitHub Actions #46225108404, 20 test superati).
- Il namespace REST pubblico cai-section v2 elenca endpoint per directory nazionale, dettagli e sottosezioni, **ma la prova reale sul runner** (run #46225401233) ottiene HTTP 403 su sections-list-simple, sections-list, sections-detail-simple/9220008 e sections/9220008/sub-sections-list. Nessuna enumerazione nazionale è verificata; non tentare codici progressivi.
- Il sito sezionale www.caipadova.it/sezione/ conferma sede in via Giovanni Gradenigo 10, Padova; l'archivio ufficiale della commissione rifugi conferma il 1908 come anno di fondazione della sezione, distinto dal CAI nazionale.
- Il sito CAI Vicenza organizzazione.cai.it/sez-vicenza/ espone notizie e un feed RSS rilevabile, ma il suo codice CAI non è ancora verificato: non collegare automaticamente quella fonte all'identità di Padova o a una sezione inventata.

## Implementazione separata

- scripts/build_cai_organizations_g1_g2_v1.py: trasforma G0 in G1 solo se codice, nome, sede legale e sito ufficiale coincidono. G2 richiede testo originale verificato, anno di fondazione documentato, link a bacheche e assenza di conflitti.
- scripts/cai_organization_editorial_evidence_v1.json: evidenze originali dell'unica sezione pilota documentata, Padova; non contiene altre sezioni immaginate.
- scripts/import_cai_board_v1.py: parser RSS2/Atom con dedup, controllo di appartenenza al sito sezionale, data di pubblicazione, categorie fonte; nessuna conversione automatica in evento di calendario.
- src/components/CaiOrganizationsPage.tsx: scheda con DetailLayout, metriche, contatti, storia, collegamenti ai corsi, notizie, attività; immagini visualizzate solo con identità e licenza dichiarate.
- scripts/build_seo.mjs e scripts/build_source_credits.mjs: permalink /sezioni-cai/nome/, noindex per G1, G2 solo dopo validazione; crediti fotografici e dei testi nella pagina centrale.

## Bacheca corsi Padova (primo campione G2)

Sono stati verificati sull'elenco ufficiale www.caipadova.it/corsi/ e sulle singole schede quattro corsi futuri con la sola **data di inizio dichiarata**:
- 1° Corso Alpinismo di Perfezionamento A3: 15/12/2026;
- 13° Corso EAI1: 21/01/2027;
- 55° Corso di Alpinismo A1: 02/02/2027;
- 3° Corso Attività Escursionistica Sociale E3: 04/03/2027.

Il registro conserva i singoli URL di fonte; i post non diventano eventi completi e la disponibilità di iscrizioni rimane non verificata. Il parser RSS/Atom incrementale è pronto per i siti sezionali con feed ufficiale: Padova espone invece un CMS diverso, pertanto una successiva discovery HTML deve essere verificata prima di abilitarne l'aggiornamento automatico, mantenendo nel frattempo i link ufficiali e il batch di prova.

## Disciplina degli aggiornamenti

Un corso segnalato in un post è un annuncio, non un evento futuro confermato. Per un evento vero servono data di inizio/fine, fuso orario, organizzatore, validità e stato. La bacheca pubblica titolo, link e data della **notizia**; se il calendario non è attestato la data del corso non viene inventata. Registrare cancellazioni datate, conservare lo storico e non scambiare vecchi programmi per iscrizioni aperte.

## Stemmi, fotografie e collegamenti

Il logo nazionale del CAI non identifica la singola sezione. Il logo della sezione Padova e la foto della sede sul sito ufficiale sono candidati: finché non siano provati autore e diritto al riuso rimangono **non pubblicati**, pur essendo previsto il modello media completo. Nessun rifugio o sentiero è attribuito a una sezione per vicinanza o omonimia. Sottosezioni solo con proprio codice e prova del rapporto gerarchico.

## Release e schedule

La nuova PR è staging e non modifica gli importatori paralleli. Workflow read-only con test offline, Padova reale e audit. L'export pubblico richiede build UI, SEO e crediti verdi, release indipendente e rollback. Senza enumerazione ufficiale la sincronizzazione nazionale resta disabilitata; dopo conferma, i feed delle sezioni possono essere aggiornati su schedule a bassa frequenza con cache, limiti, commit idempotenti e conservazione dell'ultimo snapshot valido.
