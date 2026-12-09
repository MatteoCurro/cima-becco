# Bacheche CAI · Marostica e Thiene (9 dicembre)

Due schede distinte, una scuola comune. [Marostica](https://caimarostica.it/2020/11/19/scialpinismo-marostica-thiene/) e [Thiene](https://www.caithiene.it/scula-di-scialpinismo/) indicano entrambe [la Scuola nazionale di scialpinismo e snowboard alpinismo](https://www.skialpcai.it/), confermata dalla [Commissione CAI VFG](https://organizzazione.cai.it/commissione-nazionale-scuole-alpinismo-scialpinismo-arrampicata-libera-vfg/scuole-sezionali/). Il sito della scuola elenca cinque edizioni 2027 al controllo. Il link annuale già funzionante di Marostica è sostituito con quello stabile, specifico della scuola. Per Thiene si aggiungono anche gli [Avvisi](https://www.caithiene.it/category/avvisi/) e la [rubrica corsi](https://www.caithiene.it/category/corsi/), indicata come raccolta di avvisi e non come calendario. Tre link per Thiene, uno sostituito per Marostica, nessun altro dato aggiornato.

Sei RSS ufficiali HTTPS (200), preflight parser #458:

| Fonte | Articoli letti | Esito |
|---|---:|---|
| [Marostica](https://caimarostica.it/feed/) | 10 | Notizie, annuncio corsi e resoconti/annunci gite mescolati; la classificazione generica del feed non basta. |
| [Thiene generale](https://www.caithiene.it/feed/) | 4 | 2 notizie e 2 annunci di attività nel parser. |
| [Thiene avvisi](https://www.caithiene.it/category/avvisi/feed/) | 4 | Include un annullamento e un avviso di chiusura datato; non usarli per dedurre lo stato attuale del sentiero. |
| [Thiene corsi](https://www.caithiene.it/category/corsi/feed/) | 4 | Due voci sono semplici gite, anche se la categoria del sito le fa classificare come corsi. |
| [Scuola intersezionale](https://www.skialpcai.it/feed/) | 10 | Blog; nessuna delle cinque edizioni 2027 è esposta come scheda corso strutturata nel flusso. |
| [Camerino](https://organizzazione.cai.it/sez-camerino/feed/) | 0 | Nessuna voce, non collegare il feed come fonte attiva. |

Zero date d’inizio strutturate nei sei RSS. [SA1](https://www.skialpcai.it/corso/sa1-scialpinismo/) e [SA2](https://www.skialpcai.it/corso/sa2-scialpinismo/) mostrano il 9 gennaio nel riepilogo, ma l’8 gennaio come prima teoria nel programma. Non importare date basandosi sul riepilogo; la presentazione/chiusura iscrizioni del precedente 11 dicembre è un’altra informazione. Se allineato al catalogo centrale, l’identità di un’edizione deve essere quella della scuola e dell’edizione, visualizzabile da entrambe le sezioni, mai due righe organizzatore duplicate. Nessun iscritto, testo, fotografia o modulo copiato; zero schedulazioni.

Prova: build statica isolata sui renderer `16babfe0` e blob `05c78bb6d36dba465766eb8b54dacc7a7bf40ad3`. Entrambe le pagine espongono un solo link alla scuola, Thiene i due link locali; Marostica resta in sitemap e Thiene fuori; nessun corso con data inventata. 166 identità e le 10 notizie di Reggio in bozza conservate. Nessun rilascio o attivazione.
