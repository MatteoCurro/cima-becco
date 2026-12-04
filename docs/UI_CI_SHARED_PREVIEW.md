# Controlli UI: una sola build, gate invariato

`Validate UI and alpine data` costruisce e verifica il sito statico una volta. Il job `preview-build` mantiene gli stessi parametri Vite/SEO e gli stessi controlli su home e permalink. L'artefatto per la revisione manuale conserva nome, archivio e istruzioni; aggiunge un checksum verificato dai job indice, cartografia e dossier. Le tre suite consumano i byte prodotti dalla **stessa esecuzione**, avviando lo stesso server preview e usando gli stessi Chromium/WebKit, comandi, retry e asserzioni di prima.

I controlli sorgente e la suite classica continuano in parallelo con la build. La suite classica conserva il server di sviluppo, che non è equivalente alla preview statica. Cartografia e classica adottano la stessa immagine Playwright già operativa per indice e dossier, controllata rispetto a lockfile ed eseguibili. Con `fullyParallel` la classica è suddivisa in due shard Playwright disgiunti, senza cambiare selezione dei test, retry o progetti. I runner separano server e directory, e gli artefatti visuali/trace hanno suffisso shard. `fail-fast: false` lascia concludere entrambe le frazioni per la diagnosi; il risultato aggregato deve essere riuscito. Il check protetto `verify` esige ancora successo da tutti i lavori, ora anche da `preview-build`; non cambia la branch protection e non si saltano controlli se un artefatto manca o non è integro.

## Misurazione

Nel [run di riferimento precedente](https://github.com/MatteoCurro/cima-becco/actions/runs/47230709025) su main, durata complessiva 6m31s. Le tre build ripetute impiegavano 39s + 39s + 52s e le due installazioni browser sostituite 71s + 59s. Sono **4m20s di lavoro runner grezzo** in quel run, non un risparmio netto né seriale promesso: si aggiungono un'installazione npm indipendente e il tempo di avvio, trasporto e verifica dell'artefatto. Confrontare per la nuova esecuzione durata della pipeline, somma delle durate job, durata dei trasferimenti e numero di test effettivamente riusciti, distinguendo code e retry. Non rinominare/eliminare altri gate o cambiare retry solo per migliorare il numero.

## Cadenza consigliata

- **PR con impatto UI o condiviso:** esegui le suite richieste sugli effettivi file condivisi (app, configurazione, runtime, browser e lockfile). Le PR superate da un nuovo commit vengono cancellate come prima.
- **Importatori e dati di una sola famiglia:** preferisci i test di quella famiglia e verifica build/preview solo se cambia l'output pubblico o una dipendenza condivisa. Non ridurre automaticamente le coperture richieste oggi.
- **Verifica ampia:** utile come sweep notturno separato, includendo combinazioni multigenere e rete autorizzata. Questa PR non configura nuove pianificazioni, non cambia workflow degli importatori o deploy, e non modifica il criterio di merge.


Prima variante [47262584540](https://github.com/MatteoCurro/cima-becco/actions/runs/47262584540) con la classica in container: tutti i gate verdi, 8m05s complessivi, 17m44s somma dei job. Il precedente run aveva 6m31s e 17m49s. La classica è salita da 114 a 116 test su snapshot diversi e da 1 a 4 retry WebKit; i tempi non isolano la causa. Questa variante mantiene lo stesso snapshot applicativo e la stessa immagine della prima, ma divide la suite classica in due frazioni. Non reintroduce l'installazione host dei browser, soggetta ai ritardi del mirror. Confrontare tempi, conteggio complessivo dei test, retry e artefatti effettivi prima di decidere se adottare lo sharding.


## Sync con il rilascio Ferrate

Ramo allineato alla base `2a7322dbed6fceb1779a63ecdc6c9fe2fae6c3a9`, merge Ferrate #307 già su main. I test nuovi, le prove dedicate Ferrate e il workflow PAT GPX restano intatti. Non si aggiungono trigger al workflow GPX, non si spostano i suoi controlli nell’UI e non si dichiarano eseguiti per sola corrispondenza del file. La verifica UI non modifica deploy, importatori o schedule.

Il checksum dell’archivio rileva una copia danneggiata, non firma il codice della PR. Il download è limitato allo stesso run e attende il job build; solo `dist` viene impacchettata. Il token pubblico Mapbox `pk.` è acquisito solo da un dispatch manuale con opt-in; nei run normali non si incorpora alcuna chiave di produzione. Non mettere segreti o credenziali private nelle variabili Vite. L’aggregazione verifica anche fallimento/cancellazione a monte, oltre a tutti i risultati richiesti.

Secondo sync: main `58fbbc8d9c2d8ef78c439cc8d46f58a85ccb6161` conserva #307 e aggiunge #267, #308 e l’aggiornamento località senza toccare questo workflow. Il run [47268990546](https://github.com/MatteoCurro/cima-becco/actions/runs/47268990546) del sync precedente ha passato tutti i gate in 5m28s, ma non prova questi aggiornamenti; il nuovo head li ricontrolla.
