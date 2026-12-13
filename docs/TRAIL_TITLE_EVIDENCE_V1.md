# Titoli Sentiero Italia: P11 e B04

Questo candidato contiene solo la ricerca e il suggerimento di titolo per due tappe già pubblicate. Non include lo sforzo fisico, le ferrate, l'audit nazionale o un cambio di tassonomia. Nessuna riscrittura di titolo ufficiale, H1, URL, GPX, sitemap o dati.

| Tappa | Fonte primaria CAI | Punti del GPX già nel sito | Suggerimento |
| --- | --- | ---: | --- |
| P11 | [SI P11](https://sentieroitalia.cai.it/track/si-p11/) | 818 | Da Rifugio Duca degli Abruzzi a Pietracamela |
| B04 | [SI B04](https://sentieroitalia.cai.it/track/si-b04/) | 742 | Da Rifugio Lagazuoi a Rifugio Ospitale |

Il titolo ufficiale rimane leggibile e ricercabile. Per apparire in ricerca la tappa deve avere esattamente il codice, lo slug, la fonte e il percorso locale già documentati. Per calcolare il suggerimento serve inoltre una sola traccia con il numero di vertici atteso. Parole ambigue non scelgono una tappa; la lista non scarica il GPX. Il testo è una proposta editoriale, non un'indicazione di accessibilità o sicurezza.

`src/data/trailStageTitleReleaseV1.json` è ON soltanto in questa bozza candidata. La base di produzione non include ancora il pilota. Il passaggio a false spegne il suggerimento in un singolo commit. La variabile DEV è riconosciuta solo nell'ambiente di sviluppo. Per riprodurre le prove, compilare la variante OFF e una variante ON **nella sola copia di test**, servire ciascun bundle su 5498 e usare `tests/fixtures/trail-stage-title-browser.mjs` con `CB_EXPECT_TITLE_PILOT=true` solo per il bundle ON. La prova verifica il vecchio titolo, i permalink, gli alias, i casi ambigui e il mancato caricamento anticipato. La suite `src/lib/trailTitleEvidence.test.ts` copre anche forme, lacune e privacy del motore puro.
