# Dossier attività — tema unico V1 / 16 dicembre 2026

Riferimenti vincolanti: AGENTS.md, MODELLO_METADATI_E_LAYOUT.md §§1, 8–9, 17–21, 28–32; ARCHITECTURE.md; design/cimabecco-v1/SPECIFICA_UI.md; FONTI_ESCURSIONISTICHE.md; COMMUNITY_PROFILI_E_SOCIAL.md. Continuazione di #494 e #453.

## Correzione
- Le schede C2C già pubblicate (itinerari, scialpinismo, vie alpinistiche) conservano esattamente path/ID, gate G1, noindex, fallback HTML, GPX e crediti. Caricano lo stesso bundle V1. Il read-model compatto activity-dossiers-v1.json deriva dal medesimo catalogo autorizzato; non è una sorgente di verità e non dipende dal filtro/dedup dell'indice. Nessun record privato.
- DossierPageShell, DossierTemplate, DetailMetrics, DetailFacts, AlpineAtlasMap, ElevationProfile e AtlasEditorialPublished già esistenti: nessun CSS, shell, navbar o motore cartografico alternativo. Le parti GPX rimangono distinte; quote mancanti non producono profili o dislivelli fittizi. Relazioni e testo editoriale già pubblicati passano per il modulo comune. Le metriche geometriche sono distinte dai valori di fonte.
- Gli alpinisti pubblici mantengono il deep link storico /alpinisti/#wikidata-… e aprono un vero dossier V1 con fotografia verificata o fallback, ruoli e biografia/luoghi se documentati. Niente pin biografici dedotti, nuovi URL SEO o promozione delle bozze V9. Crediti nella pagina comune.
- Il layout bilanciato è quello concretamente usato oggi da DossierPageShell; nessuna modifica alle proporzioni globali. Test locali sul contratto proiezione e GPX; test browser desktop/mobile sui dati pubblici quando disponibili, fixture dichiarata solo nelle preview PR prive del corpus privato.

## Macrostep residui (un'unica consegna funzionale per macro)
1. Correzione UI e collaudo dei dossier delle quattro famiglie; verificare anche cime, ferrate, rifugi e sentieri per regressioni, link inversi e assenza di perdite.
2. Chiudere riconciliazione e pubblicazione incrementale delle relazioni C2C e dei candidati itinerari: 180 decisioni private, confronto tra geometria originale e CMS, titolo e accessi documentati, 13 con tutte le ancore. Non promuovere i 4.041 candidati audit in massa; classificare residuo (già esistente, nuovo pubblicabile, ambiguo, archivio). Nessun percorso bici o GPX fittizio.
3. Alpinisti/ascensioni: partire da 86 G1 in bozza (57 con biografia o ritratto verificati, 13 entrambi), 213 profili storici in bozza con evidenze, 60 ascensioni con cima pubblica, di cui 8 con partecipanti collegati. Dedup per identità verificata e fonti; nessun evento promosso per sola somiglianza. Relazioni inverse persona → via/cima → persona, titoli e biografie italiani con fonte/licenza; cronologia solo se documentata.
4. Completare C2C per famiglie residue (ferrate, passi/POI/strutture, falesie) e assegnare decisione terminale a tutte le fonti archiviate. Pubblicazione CMS da coda incrementale, rollback per batch, readback dei percorsi effettivi, differenze semantiche motivate. Nessun nuovo crawl/schedule; preservare il patrimonio legacy.

I conteggi sono il checkpoint documentato in #453, non attestazione del deploy di questo ramo. Gate CI e verifica live obbligatori.
