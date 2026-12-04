# Bacheca CAI e palestre: composito dark, prerequisiti e rientro

Il ramo composito riprende dalla prova nativa il prodotto dark esatto `7c29e0680da169b76c75edf3964ab75d9d670978` ([run 47384847394](https://github.com/MatteoCurro/cima-becco/actions/runs/47384847394), job `145222356505` GoTrue/PostgREST/Chromium success). La nuova integrazione tiene l'editor nella pagina riservata `/gestione/`, non nel dossier. Lì la conferma di sessione e il registro attivo precedono la capacità SQL della bacheca, che legge liste private solo se l'incarico è valido. Il dossier canonico G1/G2 e palestre monta la sola lettura pubblica; niente indici, G0, profili, media uploader, sitemap o modifica al feed importato CAI. Nessun segreto o account reale nelle prove.

## Ordine e perimetro SQL (non eseguire su produzione da questa bozza)

Confrontare schema installato e registri attivi con l'installazione pannello e inventario palestra: `cima_cms_private.description_assignment(text,text)`, lock target di assegnazione, `public.cima_org_assignments`, `public.cima_org_targets`, `cima_gallery_private.inventory` attivo. Verificare assenza dei nuovi oggetti prima del primo impianto e nessun SQL precedente alternativo da #271. In un ambiente effimero eseguire in ordine i tre file. Rispetto alla prova nativa originale, la sola differenza dei tre SQL è la rimozione prima del COMMIT del rispettivo GRANT privato; i Git blob che seguono identificano gli originali, non i nuovi file sealed:
1. `20261204172000_cima_org_private_board_v1.sql` — `9003b91ff0420ab3b2da32901f2a29f2b17c5cd7` Git blob.
2. `20261204174500_cima_org_private_board_revisions_v1.sql` — `e289c045f05630bfb68b3a90a95396429e47a0bf` Git blob.
3. `20261204181000_cima_org_board_publication_v1.sql` — `9234363559accc73a8fe8ee1682b1af9ffa562e9` Git blob.

Controllare ACL effettive e RLS: quattro nuove tabelle private (post, sessioni, impostazione, eventi) senza accesso diretto anon/authenticated; sette RPC di capacità/bozza/stato/decisione senza EXECUTE inizialmente; dopo apertura privata solo authenticated, vincolate all’incarico del target; unica RPC pubblica `cima_org_read_published_board` restituisce array vuoto se gate DB spento. Nessun bypass da site admin non assegnato. Il redattore può salvare e marcare pronta la sua bozza ma non pubblicarla. Il gestore attivo può pubblicare o ritirare la propria versione nel rispetto del confronto sotto lock. Revoca/scadenza, account non confermato o target disattivo fanno sparire lo snapshot dalla prossima lettura. Non si autorizza un successore a leggere bozze o snapshot privati precedenti.

La proiezione è una allowlist di contenuti pubblicati; non include autore, account, assegnazione, bozza, tentativo o indirizzo/punto di ritrovo privato. Testi liberi non sono anonimizzati automaticamente: avviso prima di Pubblica, non includere dati personali. Foto: nessun selettore o upload in questa fetta. Solo ID palestra già attivo/approvato e rappresentabile nella sua galleria; la disattivazione omette l'asset. Niente foto CAI, immagini esterne o URL arbitrari.

## Rientro

Prima del go-live richiedere checkpoint di inventario/ACL limitato ai nuovi oggetti (non un backup completo) e verificare fingerprint per entrambi i flag frontend: `VITE_ORG_PRIVATE_BOARD_ENABLED` e `VITE_ORG_BOARD_PUBLICATION_ENABLED` sono assenti/OFF in questa bozza; il solo flag del pannello base non accende la bacheca. Il record privato `org_board_publication_settings` deve essere `singleton=true,enabled=false` dopo installazione: nessun endpoint per cambiarlo. **I flag frontend non sono autorizzazioni:** proprio per questo i tre SQL mantengono le sette firme private revocate in ciascun COMMIT. L’installazione isolata apre solo una RPC anonima che, a gate DB false, risponde con array vuoto in no-store. Dopo l’operazione privata un assegnatario già attivo può usare le RPC di bozze anche se l’interfaccia non è ancora comparsa.

Operazioni esplicite e atomiche in `supabase/operations/`, esclusivamente per la Bacheca:

1. `org_board_private_open.sql` accorda EXECUTE su sole sette firme a authenticated; non tocca il gate pubblico. Le regole di ruolo, target, incarico e revisione restano nelle funzioni.
2. `org_board_public_open.sql` valida le autorizzazioni necessarie e accende il gate DB esplicito senza creare post. Prima di riaprire dopo un rientro, verificare gli snapshot precedenti: quelli ancora validi tornano visibili.
3. `org_board_close.sql` spegne il feed DB e revoca tutte e sole le sette firme nella stessa transazione. Mantiene eventi, foto, bozze, descrizioni, Media e ruoli. Disattivare separatamente i due flag frontend con un unico deploy successivo; il gate DB chiuso vale già per la prossima lettura.

Nessun database reale è stato modificato da questa bozza. Nel collaudo nativo ripetere una sola volta la sequenza sigillata → privata → pubblica → richiusa con record fittizi, verificando le firme effettive e due RPC di regressione (descrizione e Media). Il primo job nativo è evidenza della logica originale, non della successiva ACL sigillata.

Revocare durante una scrittura/conflitto, provare risposta persa, ritirare e verificare che una scheda concorrente non possa ripubblicare con CAS vecchio; misurare 200 del dossier pubblico, nessuna richiesta board con gate OFF e duplicazione assente nell'area di gestione. Il test nuovo usa browser reale e SQL effettivo in memoria, non ripete la prova nativa completa del backend invariato.
