# Revisione privata degli incarichi, per singola scheda

Questa bozza monta il componente già revisionato nel pannello editoriale protetto di `/amministrazione/`. Il sito pubblico non mostra pulsanti per reclamare, richieste, prove, motivi, account o elenchi di incaricati. La coda usa esclusivamente le richieste in attesa della scheda CAI o della palestra selezionata, con la stessa coppia stabile `kind/atlas_id` e con RLS. Nessun aggiornamento all'Atlante.

## Autorità e limiti

- Un account non anonimo con email confermata può presentare una richiesta tramite la RPC già prevista; la UI pubblica non viene introdotta qui. La stessa persona non può duplicare una richiesta sulla stessa scheda, ma può averne una su schede diverse. Le note sono visibili solo al richiedente e all'amministratore. Non inserire documenti d'identità o dati personali non necessari.
- Email confermata indica il controllo dell'account, **non** prova l'ente o la delega. Prima di approvare, l'amministratore verifica l'identità ufficiale dell'ente e la delega in modo indipendente secondo la Bibbia Community (§6); nessuna inferenza dall'email, nessuna procedura automatica di contatto, nessun invio o upload qui. Motivi amministrativi solo nell'audit privato.
- Una revisione confermata con motivo approva o rifiuta. L'approvazione e il nuovo incarico avvengono insieme. Un responsabile già assegnato non viene rimpiazzato; un tentativo lascia intatti il responsabile e la richiesta pendente. Nessun flusso di sostituzione o nuova revoca UI. Prima assegnazione responsabile solo dopo richiesta approvata. Il lock del target protegge anche la prova di occupazione a livello server.
- Un amministratore può assegnare d'ufficio soltanto un **redattore** per la singola scheda, dopo ricerca di una email esatta, motivo e conferma esplicita nella UI. Il chiamante ordinario non può effettuare lookup/assegnazioni. Una seconda chiamata identica non duplica il grant; chi ha già il ruolo attivo di responsabile non viene declassato né riceve un secondo ruolo. La migrazione conserva firma RPC, RLS/grant e riafferma i controlli lato DB.
- Non attiva la pubblicazione delle descrizioni, non espone bacheca, archivio GPX o nuovi contenuti pubblici e non implementa upload di foto/prove. Nessuna assegnazione reale, invito, email, grant di produzione o deploy da questa bozza.

## Gate

Questa migrazione additiva dipende dal registro e dall'accesso delle organizzazioni, dal pannello editoriale e dal fix HTTP 409. Va provata su PostgreSQL con RLS e su GoTrue/PostgREST effimeri in Chromium scollegato dai servizi reali; approvazione, rifiuto e incarico d'ufficio vanno testati sul vero permalink del pannello. L'eventuale promozione live è un passo separato da autorizzare. Disabilitare il pannello non revoca privilegi già assegnati: per una revoca serve un'operazione amministrativa separata, non cancellare l'audit.
