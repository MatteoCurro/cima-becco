# Libreria Media: integrazione amministrativa spenta

Base del candidato: merge #353 d61abcd, con il prototipo 045edec applicato sui soli file Media. La scorciatoia «Modifica in amministrazione» continua a risolvere la scheda come in #353; Media è un ingresso separato dall'elenco admin. Nessun cambiamento ai dossier, ai flag live, a GitHub Actions o a Supabase.

## Ingresso e permessi

- Flag locale VITE_EDITORIAL_MEDIA_ENABLED, disattivo se assente. VITE_EDITORIAL_ADMIN_ENABLED, account e autorizzazione server del pannello restano obbligatori. Non impostare il nuovo flag nella configurazione di produzione prima del collaudo.
- Il link «Apri Libreria Media» compare nell'elenco Contenuti già protetto; la destinazione precisa è /amministrazione/?vista=media. Parametri tipo/scheda combinati non scavalcano l'editor canonico. Non ci sono link Media nei dossier.
- Il componente Media è lazy e il ramo non viene renderizzato finché la sessione non ottiene risposta positiva di isEditorialAdmin. I due RPC per copertina controllano nuovamente il permesso lato server. Ospiti, accessi negati e normale elenco Contenuti non caricano la vista, il catalogo o album Media.

## Letture e salvataggio

- Una lettura del catalogo al caricamento della Libreria, da cui derivano filtri, associazioni verificate, fonti e crediti già registrati. La griglia mostra al massimo 24 asset per pagina, immagini esistenti lazy (non file derivati). Il selettore locale raggruppa le palestre; l'elenco Contenuti mantiene la sua paginazione esistente.
- Una lettura pubblica batch iniziale della presentazione, riusando cache e feed già esistenti; non c'è una lettura per foto o palestra. Aprire «Cambia copertina» legge l'inventario attivo e ultima revisione dell'album selezionato. Nessuna scrittura prima del comando esplicito.
- Salva passa i parametri del RPC esistente e conserva ordine/visibilità correnti delle immagini attive. Solo risposta confermata invalida la cache esistente e passa al prossimo album con foto. Errori o conflitti non modificano il flusso di rilettura/anteprima del prototipo.

## Evidenza locale e rientro

TypeScript strict e prova React/JSDOM con API di fixture dal pannello: ospite/stop ruolo senza richieste, link visibile solo nel ramo consentito, una lettura di catalogo e batch, King Rock → anteprima senza scritture → salvataggio CAS e supervisione payload → Kletterhalle Sexten, con refresh del batch a conferma. La transizione dell’anchor nativo è modellata in JSDOM, non certificata in Chromium. Nessun test nativo, costo, modifica live, CI o deploy. Ripristino del solo candidato disattivando il flag, senza cambiare revisione/database. In integrazione futura eseguire un solo collaudo browser desktop/mobile con admin consentito/negato e backend fixture oppure sandbox, senza prove di scrittura in produzione.
