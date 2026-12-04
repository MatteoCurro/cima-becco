# Libreria Media: integrazione amministrativa spenta

Base del candidato: merge #353 d61abcd, seguito dal solo aggiornamento documentale main 25c0a80, con codice Media del candidato già provato a 390 e 1440 px. La scorciatoia «Modifica in amministrazione» continua a risolvere la scheda come in #353; Media è un ingresso separato dall'elenco admin. Nessun cambiamento ai dossier, ai flag live o a Supabase. Il solo delta operativo è la lettura del flag versione nel workflow Pages.

## Ingresso e permessi

- VITE_EDITORIAL_MEDIA_ENABLED è separato e disattivo se assente. VITE_EDITORIAL_ADMIN_ENABLED, account e autorizzazione server del pannello restano obbligatori. Il file versionato config/organization-media-release.json è OFF in questo candidato; nessuna variabile di repository è stata cambiata.
- Il link «Apri Libreria Media» compare nell'elenco Contenuti già protetto; la destinazione precisa è /amministrazione/?vista=media. Parametri tipo/scheda combinati non scavalcano l'editor canonico. Non ci sono link Media nei dossier.
- Il componente Media è lazy e il ramo non viene renderizzato finché la sessione non ottiene risposta positiva di isEditorialAdmin. I due RPC per copertina controllano nuovamente il permesso lato server. Ospiti, accessi negati e normale elenco Contenuti non caricano la vista, il catalogo o album Media.

## Letture e salvataggio

- Una lettura del catalogo al caricamento della Libreria, da cui derivano filtri, associazioni verificate, fonti e crediti già registrati. La griglia mostra al massimo 24 asset per pagina, immagini esistenti lazy (non file derivati). Il selettore locale raggruppa le palestre; l'elenco Contenuti mantiene la sua paginazione esistente.
- Una lettura pubblica batch iniziale della presentazione, riusando cache e feed già esistenti; non c'è una lettura per foto o palestra. Aprire «Cambia copertina» legge l'inventario attivo e ultima revisione dell'album selezionato. Nessuna scrittura prima del comando esplicito.
- Salva passa i parametri del RPC esistente e conserva ordine/visibilità correnti delle immagini attive. Solo risposta confermata invalida la cache esistente e passa al prossimo album con foto. Errori o conflitti non modificano il flusso di rilettura/anteprima del prototipo.

## Rilascio e rientro separati

- Rilasciare soltanto dopo certificazione live di #353 e collaudo autorizzato di questo candidato; una futura attivazione richiede un commit esplicito che cambi a true il file versionato Media. Il file OFF non viene sovrascritto dalla variabile.
- Il resolver condiviso conserva il gate del pannello: Media può essere attiva solo se entrambi i file versionati e i rispettivi veto lo permettono. CIMABECCO_EDITORIAL_MEDIA_ENABLED=false o un valore non valido spengono Media senza spegnere Contenuti. Impostazione assente o true possono solo confermare un file già ON. Malformazione del file blocca la build.
- Per spegnere Media impostare a false il solo file Media (oppure il veto Media) e verificare il prossimo deploy: navigazione/rotta Media non montate, le schede e il pannello #353 ancora funzionanti. Non revertire #353, non annullare revisioni, non azzerare copertine o visibilità, non cambiare autorizzazioni/RPC. Eventuali foto già salvate sono modifiche intenzionali versionate e restano efficaci finché non vengono ripristinate con il flusso galleria già esistente.
- Pages mantiene trigger, concorrenza, permessi, Analytics e account precedenti. Il log stampa i due soli valori booleani per il rollout. Prima di dichiarare attiva Media verificare build e permalink davvero pubblicati e rispettare un eventuale veto, senza attivazioni automatiche.

## Evidenza

Prova del codice Media nel ramo 5c9d7d7: collaudo Chromium riportato a 390/1440 px, TypeScript e fixture React. Verifica di questo delta: otto prove Node sul resolver/workflow (quattro esistenti, quattro Media) senza riscrivere il branch o avviare Actions. Nessun deploy, confronto del sito live o cambio di configurazione effettivo in questo lavoro.
