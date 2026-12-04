# I miei contenuti — prototipo non montato

## Audit del ramo main 25c0a80

Audit del codice e dello schema, senza login o scritture in produzione; non misura il deploy corrente.

| Funzione | Percorso e stato nel codice attuale |
|---|---|
| Nickname e avatar | /#settings/profile usa SettingsProfile: modifica o genera nickname, poi Save changes. Carica o rimuove la foto profilo dal bucket avatars tramite auth esistente; ritaglio JPEG quadrato 256 px e aggiornamento di profiles.avatar_path. Nessun upload nuovo. |
| Copertina | La stage «Copertina del profilo privato» di /#account è grafica e testo, non una copertina caricabile. Non risultano campo o azione di modifica della cover in questa vista. |
| Proiezione pubblica | /#account contiene il form già presente di biografia e visibilità. La pagina pubblica legge nickname/biografia e i salvati solo quando autorizzati; la lettura del profilo pubblico non seleziona avatar_path o copertina. Non cambia alcuna privacy. |
| Attività | /#account raggruppa già imprese, contributi falesie e privacy. Salvati e statistiche hanno hash dedicati. Il diario dei percorsi pubblicati dipende da COMMUNITY_ARCHIVE_ENABLED, che Pages tiene spento; Upload GPX o statistiche specifiche non sono nuove funzioni. |
| Schede assegnate | Nessuna lista nel profilo corrente. Esistono tabella e RLS di cima_org_assignments e anagrafica attiva cima_org_targets. |
| Bozze | Storico proposte falesie esiste già. Le descrizioni CAI/palestre continuano a usare la scheda assegnata; non c'è una API globale delle bozze nel profilo, qui non viene inventata. |

## Bozza

Un componente dormiente (nessun mount, routing, flag o cambio CSS di altre pagine): quattro sezioni, Profilo / Schede assegnate / Bozze e contributi / Attività. Profilo riusa SettingsProfile e PublicProfileSettings, senza modifiche. Il nickname non salvato resta nel componente quando si cambia sezione; l'account diverso azzera lo stato. La navigazione legacy e i suoi guard per modifiche non salvate rimangono inalterati. Prima di un mount reale tenere o riusare quel guard anche per l'uscita dalla nuova vista; in questo lotto non si promette integrazione hash o back/forward.

La scheda Incarichi usa verifiedSession esistente (GoTrue, email confermata e token della persona) e una sola SELECT con join FK verso target attivo, filtrata su utente corrente anche se amministratore, incarichi non revocati e correnti. 20 risultati + 1 sentinella, join/campo limitati, chiavi e slug canonici, cancellazione a cambio pagina/utente. I controlli a livello server restano quelli esistenti, nessuna nuova policy o RPC. Il collegamento riapre il dossier pubblico, non finge di aprire un editor diverso. Nessuna valutazione di pubblicazione, permesso addizionale, scraping o mutazione dell'identità qui.

Bozze e contributi monta lo storico falesie esistente e dice esplicitamente dove trovare le bozze organizzative; Attività riusa Le mie imprese e collega il vero percorso Luoghi salvati. Non aggiunge feed diario, copertina, cross-catalogo delle bozze, caricamenti, privacy o salvataggi sintetici mostrati come funzionanti.

## Evidenza locale

TypeScript strict e prova React/JSDOM con il form esistente e rete simulata: ospite niente nav/letture, email non confermata niente SELECT incarichi, proprietario confermato sola lista propria filtrata, link dossier canonico, cambio sezione conserva il nickname non salvato e cambio utente lo azzera, zero scritture. Le sezioni contributi/attività sono simulate come componenti già esistenti per verificare la navigazione. CSS responsivo definito ma layout non certificato in un browser reale; nessun tentativo alternativo al blocco browser. La query join è provata come fixture, non contro produzione. Nessuna CI, merge o deploy.
