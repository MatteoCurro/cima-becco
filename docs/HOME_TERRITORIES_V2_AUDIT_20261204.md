# Focus territoriale 2.0: prova offline del motore A

Il comando legge un checkout e i permalink già generati da una build locale. Non scrive file, non usa rete, non è collegato a npm build, non esporta sitemap o pagine e non modifica il feed attuale. Node 22+.

```sh
node --test tests/home-territories-v2.test.mjs
node scripts/audit_home_territories_v2.mjs . dist
# Solo anteprima di sviluppo: includi tutte le scene nello stdout.
node scripts/audit_home_territories_v2.mjs . dist --all
```

## Decisioni e contratto

- Dossier e permalink preesistenti, controllati sul filesystem della build. Le fasce G1, G2, percorsi pubblici curati e dati pubblici di catalogo restano distinte; le righe G0 o in revisione non vengono promosse.
- Indice a celle geografiche, scelta deterministica da qualsiasi entità significativa, poi gruppi di 3–8. Decisamente preferiti 4–7; si mantiene una scena compatta di tre anziché allargarla solo per raggiungere quattro. Raggi operativi riferiti all'intera scena: preferenza 8 km, estensione a 12 con legame o composizione mista di montagna, fino a 15 soltanto con un legame documentato.
- Si usa un limite superiore conservativo, misurato dalle dimensioni della cornice che contiene i punti e tutti i vertici della geometria ammessa. Non equivale alla massima distanza esatta fra due elementi: può scartare alcune composizioni molto diagonali, ma non ritaglia le tracce. Le cinque ferrate PAT entrano solo se l'intero allineamento tecnico è disponibile e corrisponde a hash/numero di punti di QA; non vengono inferiti avvicinamento o ritorno. Nessuna ferrata puntuale è usata come scorciatoia per la scena.
- CAI/palestre non sono punti di partenza e non concorrono al minimo. Al massimo una per tipo e solo se il punto verificato è già dentro l'inviluppo convesso del gruppo principale. I contatti e la sede legale CAI non forniscono implicitamente coordinate. Nessuna foto è requisito né dà punteggio. Il motore attuale non include ancora media nel payload.
- Le relazioni danno bonus solo se marcate verificate con fonte o dai collegamenti espliciti del percorso; la vicinanza resta un criterio di composizione, non prova un legame o una connessione pedonale. Le falesie usano il registro canonico e il sito vale uno: settori e vie sono esclusi. Le rappresentazioni curate delle stesse ferrate non si sommano ai dossier tecnici.
- Dedup prima per membri canonici, poi per somiglianza del gruppo e vicinanza o sovrapposizione della cornice. ID derivato dall'ID dell'ancora, non dal titolo/sort/modalità visuale. La generazione è ripetibile a parità di input; fissare i vincitori attraverso revisioni dei cataloghi e stabilizzare il calendario restano in fase B. Il report regionale usa la fonte dell'ancora o una sola regione non ambigua fra i membri; ciò non prova confini amministrativi e gli ignoti restano espliciti.
- Struttura riusabile: ID ancora, tipologia indicativa, composizione, bbox, soglia con motivazione, riferimenti canonici e geometrie locali differite. Il campo `title` è il nome dell'ancora, non una nuova denominazione editoriale del territorio. La compattezza/scoring non certificano la resa 3D. Nessun contenuto è presentato come guida nuova o idoneo a SEO; previsione di calendario, rotazione, camera, rendering, integrazione e sitemap sono esplicitamente fuori da questo passo.

## Risultato misurato (4 dicembre 2026)

- **786 candidati distinti**, di cui **693 entro 8 km**, **93 tra 8 e 12 km**, nessuno oltre 12 km. **558** comprendono 4–8 entità, **228** il minimo di 3.
- **11** sono interamente G2; **579** sono misti con almeno un G2, **196** sono pubblici senza membri G2. Il conteggio 786 non equivale a 786 guide pronte né a 786 scene già validate visivamente.
- **15** scene con una palestra e **15** con almeno una delle cinque ferrate dotate di allineamento; **zero CAI** (160 record editoriali senza sede fisica pubblica verificata nel rilascio, non esclusione della categoria). 98 ferrate senza geometria tecnica locale ammessa, 29 percorsi di trekking senza verifica integrale di tutte le geometrie della scena, 2 geometrie troppo ampie. Scansione: 1.294 ms dopo aver preparato gli input, senza includere la build. Output identico in due esecuzioni del medesimo snapshot.
- Fonti locali verificate byte per byte rispetto a `95e1383e819aed733903014040ecc832d73d8745`; checkpoint HTML proveniente dal build precedente `d81d3ab` (audit conservativo: 11 nuove palestre con posizione e 11 laghi G1 non verificabili nel checkpoint HTML restano fuori; non è una stima del totale potenziale). I cinque GPX sono stati letti separatamente dal sito e confrontati con SHA-256 del registro, senza aggiungere fetch al comando. L'app pubblica continua a scaricare il suo `home-editorial-v1.json`: verificato che contiene ancora 11 focus. Non esiste né è stato dichiarato un preview v2 in homepage.
- Distribuzione per regione/tipo, spiegazioni degli scarti ed esempi nel report JSON. I 91 senza regione non vengono attribuiti a una regione dedotta geograficamente. Lombardia, Piemonte e Trentino-Alto Adige dominano questa prima copertura; qualità editoriale e bilanciamento vanno controllati prima della rotazione.
