# Aprire l’editor dalla scheda pubblica

Su un **dossier** palestra o CAI compare «Modifica in amministrazione» solo con pannello e account abilitati, sessione esistente e risposta positiva di `cima_org_is_admin`. Non compare negli indici e non effettua chiamate di verifica per gli ospiti. Per ciascun dossier firmato si fa una sola verifica del ruolo; non si aggiunge una richiesta per ciascuna card.

Il link porta allo stesso editor separato di prima, ad esempio `/amministrazione/?tipo=gym&scheda=it-gym-0001`. I parametri sono il tipo e l’ID canonico, non uno slug né un URL di ritorno deciso dall’utente. Soltanto dopo il gate amministrativo il pannello legge la destinazione e cerca l’esatto record attivo. Un parametro mancante, doppio, non canonico o di una scheda non più presente non apre un editor e offre il ritorno al catalogo. Non viene caricato l’elenco se si arriva su un deep link valido; il clic da un elenco già caricato riusa la riga canonica verificata. Indietro/Avanti rilegge l'URL; i filtri rimangono nel catalogo durante la stessa visita del pannello. «Visualizza scheda» usa lo slug del registro, solo se valido, ed è nascosto quando il form locale contiene cambi non salvati.

Il link non è una barriera di sicurezza: il pannello rivalida il ruolo e le RPC mantengono le protezioni server già esistenti. Nessuna UI di editor inline; «Gestisci scheda» per assegnatario, proposte e altro lavoro sulla bacheca sono tranche distinte. Nessun aggiornamento SQL, permessi, flag o rilascio.

Test integrati locali con dataset reali e API isolate: King Rock + CAI Cuneo, navigazione indietro/avanti, anon/index senza gate, admin negato senza caricamento di target o editor, deep link malformati e target assenti. Riproduzione: `npx vitest run src/components/ContextualEditorialAdminLink.test.tsx src/components/EditorialGalleryIntegration.test.tsx src/components/OrganizationEditorialCms.test.tsx`.

## Collaudo di rilascio

Da ospite, aprire `/palestre/king-rock-verona/` e `/sezioni-cai/cai-cuneo/`: i canonical restano invariati e nessuna delle due schede deve mostrare il comando. Un operatore già autorizzato può invece aprire «Modifica in amministrazione», confrontare il nome della scheda e tornare con «Visualizza scheda». Non serve modificare o pubblicare una descrizione per provare la navigazione. Il collaudo con identità sintetica è quello locale sopra; non usare un account reale per il collaudo automatizzato.

Su mobile (circa 390 px), verificare che «Modifica in amministrazione» resti leggibile e raggiungibile da tastiera dopo il caricamento della scheda e che «Visualizza scheda» torni al dossier senza editor inline. Se il comando non compare con un account autorizzato, verificare prima sessione e ruolo senza cambiare assegnazioni di prova.
