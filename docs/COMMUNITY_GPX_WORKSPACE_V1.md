# Tracce GPX nel pannello Community

Candidato consolidato per il flusso Importa → Ritaglia → Salva la traccia → Il mio Becco → Proposte e contributi → Le mie tracce GPX. Il visualizzatore e il download restano disponibili senza account. A funzione spenta il comando di salvataggio e lo storico non vengono mostrati.

**Confini.** Si salva solo la geometria finale normalizzata, non il GPX originale, gli orari o altri metadati del dispositivo. Per salvare occorre un account con email confermata. La traccia resta privata per impostazione iniziale; l’approvazione automatica delle geometrie coerenti è indipendente dal consenso esplicito alla condivisione. Lo storico mostra le ultime 100 ricevute del solo account autenticato, senza geometria, senza caricare la mappa, senza dedurre itinerari o statistiche e senza collegamenti a permalink non ancora disponibili. Una proposta privata ancora in revisione può essere ritirata e corretta; nessuna modifica alle schede ufficiali dell’Atlante.

**Integrazione.** Le due migrazioni GPX sono additive. L’abilitazione dell’account è ora verificata nella migrazione GPX stessa: il vecchio ramo dipendeva da un helper del pacchetto Media/Storage che non è in main. Non va importato né riapplicato il vecchio pacchetto Media per usare questo flusso. Il database continua ad applicare i controlli di proprietà e stato; il browser non decide l’approvazione.

**Amministrazione.** La sezione «Tracce da controllare» usa il pannello editoriale esistente. Per un GPX anomalo mostra tipologia, misura, cause del controllo e uno schema dei segmenti senza mappe esterne. Il dettaglio si legge solo su richiesta. L’admin sceglie se approvare e conferma con una motivazione; il server verifica ancora ruolo, stato e consenso. Se la decisione non è confermata, si ricarica la coda anziché ripetere una scrittura alla cieca.

## Rilascio e ripristino

Il workflow Pages esistente esporta `VITE_COMMUNITY_GPX_ENABLED` soltanto da `main` e solo con `CIMABECCO_COMMUNITY_GPX_ENABLED=true`, account non disattivati e pannello di moderazione disponibile. Variabile assente o disattivata: visualizzatore e download invariati, nessun accesso al salvataggio, storico o coda nel sito. La vecchia community rimane spenta. Non cambiano trigger, permessi del workflow o importatori.

Ordine per una sessione di rilascio dedicata:

1. Verificare che il build resti spento e identificare il progetto Supabase Cima Becco. Confrontare lo storico e le firme RPC con il ramo approvato. Le due migrazioni additive sono `20261203210800_cima_gpx_private_intake_v1.sql` e `20261204153400_cima_gpx_withdraw_pending_private_v1.sql`, nell'ordine. Non riapplicare #278 o #340 né importare il vecchio pacchetto Media.
2. Lo smoke test PostgreSQL/PostgREST isolato copre account con email confermata, isolamento per proprietario, geometria privata, coda admin, consenso esplicito, ritiro e revoca. Riutilizzare l'evidenza del candidato; nell'ambiente effettivo verificare prima le versioni, i permessi e la disponibilità PostgREST senza scrivere contributi fittizi in produzione.
3. Prima di aprire l'accesso, verificare che una traccia eventualmente condivisa si possa rendere privata o ritirare anche dallo storico dopo un nuovo accesso. Il comando nella ricevuta appena salvata e la prova backend, da soli, non bastano. Le foto su Storage, i correlati editoriali completi e i permalink/sitemap delle tracce pubbliche non fanno parte di questo candidato.
4. Solo dopo questi controlli attivare la variabile nel repository, pubblicare con il workflow esistente e controllare il build pubblico e gli accessi per ruolo. Nessuna riscrittura dell'Atlante.

Per spegnere l'interfaccia, rimuovere o impostare a `false` la variabile e ricostruire il sito. Il flag regola **solo** il build: non chiude RPC e non rimuove proiezioni esistenti. Se occorre fermare nuovi invii lato Supabase, prevedere un'operazione autorizzata mirata a `public.cima_gpx_submit(jsonb,jsonb,uuid)`, senza revocare la facoltà del proprietario di ritirare o rendere privata una traccia. Non cancellare tabelle o contributi per un rollback.

## Rendere privata una traccia già condivisa

Apri **Il mio Becco → Proposte e contributi → Le mie tracce GPX**. Una traccia approvata con condivisione attiva mostra **Rendi privata** accanto alla propria ricevuta. La scheda non simula l'esito: prima verifica la sessione, poi invoca il comando esistente con l'ID privato e il consenso impostato a falso. Solo una risposta coerente fa apparire «Non condivisa». Un rifiuto lascia lo stato invariato e consente di riprovare. L'azione non ritira o cancella la traccia approvata; non invia geometria o analytics e non introduce una nuova forma di pubblicazione.

Modello per singola traccia: [Wikiloc](https://help.wikiloc.com/article/938-mark-trail-as-private) e [Strava](https://support.strava.com/it/articles/15401987-come-funzionano-i-controlli-per-la-privacy-delle-mie-attivita-su-strava). In questo candidato, senza editor per tracce già salvate, il comando è direttamente nello storico. Il collaudo sintetico verifica una nuova sessione, la negazione per l'altro account, zero proiezioni pubbliche dopo la revoca e la ricevuta ancora presente dopo il ricaricamento. Nessun aggiornamento dello schema o delle autorizzazioni; il flag di produzione resta fuori da questo cambiamento.


**Integrazione con la console e il profilo attuali (bozza):** navigazione e storico adattati ai componenti oggi su `main`. Questa bozza non modifica il workflow Pages o il flag di produzione: il percorso ON si verifica in isolamento con le fixture, non è una pubblicazione. Le istruzioni di attivazione sopra descrivono il candidato precedente e non sono una procedura da eseguire da questa bozza.
