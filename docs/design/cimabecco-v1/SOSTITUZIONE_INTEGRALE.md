# Sostituzione integrale del tema — 1/12/2026

Decisione del titolare: niente mantenimento di classic o Terra Forma come temi runtime. Il recupero avviene da Git. Nessun terzo progetto grafico. Demo 00 e 03 sono il riferimento per componenti e navigazione, demo specialistiche per dossier/profili/editor.

Primo commit: rimozione dei due CSS Terra Forma e del bootstrap con preferenze tema; V1 unico, home sul medesimo AtlasShell con regole originali del laboratorio 00, nav flottante e mobile del 03, palette e tipografia originali. Dati, fonti, MapLibre, GPX, permalink e importatori invariati. Il vecchio componente Landing e la home Terra sono sostituiti.

**Non ancora certificato:** migrazione integrale dei moduli interni di dossier e dei filtri, rimozione dei rami JSX legacy residui, adeguamento test che asserivano il rollback classico, confronto browser con le demo, verifica Mapbox sul dominio. Non fare merge finché questi punti non sono chiusi. Issue #254. Baseline di recupero `27c4ff41a26a9ded2769ea01e5c8d4d77734c5d9`. PR #253 sospesa perché il nuovo bootstrap la supera.

## Secondo e terzo commit
Filtri dopo intestazione e prima dei risultati in tutti e nove gli adapter: la posizione è una proprietà di IndexTemplate, non di categoria. Caricati i font Archivo e DM Sans effettivi dall'URL del laboratorio. I vecchi parametri URL sono verificati come inerti nei test dedicati; ricerca globale disponibile nell'overlay per non perdere la funzione precedente. La suite generale dei vecchi layout resta da riallineare prima del merge. Gli screenshot e le misure sono da eseguire, non risultati già ottenuti.

## Quarto commit
Intestazione editoriale `DossierHero` estratta dal DossierTemplate e riutilizzata in 12 hero di rifugi, comuni, luoghi, trekking, tappe, ferrate, laghi e passi. Tutti i contenuti e le foto già presenti restano slot; metriche, fatti e intestazioni di sezione ricevono primitive condivise. Il dossier dei passi usa finalmente la shell V1. La Bibbia registra la decisione di tema unico. **Da verificare:** rendering, responsive, test storici, componenti specialistici, dossier cime/sentieri e profili, fonti reali, CSS generali residui e parità visiva. Nessun deploy.

## Sesto commit — regressioni rilevate dal primo ciclo CI
Sul commit c676ca49: build/typecheck/unit/SEO, indici V1 e dossier geografici verdi; 24/26 test del job cartografico superati, due fallimenti sul menu desktop (larghezza/sovrapposizione). Il menu flottante segue la struttura a due azioni della demo 03 (account + Esplora); Pianifica e Carica GPX restano disponibili nel fullscreen. Due suite laghi cercavano markup classic non più attivo: aggiornati selettori e filtro qualità, preservando il controllo di tutti i G1 e dei permalink noindex G0. Rimosso anche il ramo classic dalle schede falesia/settore/via. I risultati del nuovo commit devono ancora essere verificati.

## Settimo commit — cime, sentieri e foto-topo
I dossier GPX e Venue/Cime sono trasferiti alla stessa DossierPageShell (restano i controller, le foto, le recensioni, le azioni GPX e i modali). La navigazione può ricevere la ricerca specifica dell'adapter. Aggiornati i controlli foto-topo e catalogo falesie senza ripristinare il markup classic. La suite e il confronto visivo devono ancora essere validati sul nuovo SHA.

## Ottavo commit — QA canonica
Suite generale trasferita ai contratti effettivi della shell unica (non ai contenitori classic): mappa mobile prima del rail, colonne dei dossier, permalink GPX, altimetro, fonti, foto e ricerca fullscreen. Test browser aggiuntivo: il file demo 00 viene aperto direttamente e confrontato nelle due risoluzioni per famiglia/peso/dimensioni/interlinea/spaziatura dei titoli; vengono salvati entrambi gli screenshot. Questo è un confronto misurabile ma non certifica l'intera parità visiva delle cinque demo. Il gate resta obbligatorio. Sui commit precedenti i due laghi sono tornati verdi. Non mergeare su un risultato parziale.

## Nono commit — account, falesie community e accessibilità
Il profilo privato usa la shell e la copertina V1, senza inventare attività o coordinate; i dati e i controlli privacy rimangono quelli esistenti. Il menu riprende la voce IL MIO BECCO della demo, con accesso nel fullscreen anche a 320/390 px e link assoluti. Modali sopra la nav flottante; permalink cime senza una mappa sottostante nascosta; dossier community delle falesie sulla stessa shell. La build del commit 5be4e044 era verde. Ultima QA da completare su questo SHA. La pulizia dei CSS di dominio e delle pagine documentali/utilità non va confusa con il ripristino di un secondo tema runtime.

## Decimo commit — anteprima manuale e link account
Sul commit d9aaed65 sono verdi indici e confronto tipografico demo, dossier geografici e cartografia. L'unico fallimento unitario (498/499) era il contratto relativo degli href account: ora asserisce l'indirizzo assoluto necessario per la navigazione da permalink. La build già usata dal job indici viene anche impacchettata come artifact cima-becco-v1-manual-preview, senza un nuovo deploy né una build duplicata. Mapbox su localhost e autenticazione non certificati da questa anteprima.
