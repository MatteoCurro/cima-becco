# CAI: quando una scheda è completa nei dati di base

Decisione dell'8 dicembre 2026: una sola fonte ufficiale della sezione basta se fornisce **recapito istituzionale, indirizzo, città, telefono ed email ordinaria**. La PEC è un recapito aggiuntivo, non sostituisce l'email. Un numero personale o di un referente nominativo non viene acquisito come telefono della sede. La completezza anagrafica è indipendente dalla verifica editoriale, dall'indicizzazione e dalle autorizzazioni di pubblicazione.

Per i 533 ID del catalogo, deduplicati dando precedenza al profilo editoriale: **129** hanno tutti i campi, **381** hanno indirizzo/città ed email ordinaria ma non il telefono, **23** hanno indirizzo/città ma non telefono né email ordinaria. Numeri sulle informazioni già esposte dal sito, non sulle informazioni eventualmente disponibili altrove. Niente nuova promozione o import da questa modifica.

## Notizie e corsi, facoltativi
- Riutilizzare `import_cai_board_v1.py`, il collaudo di `stage_cai_g2_board_feeds_v1.py` e la bacheca esistente. Oggi 38 sezioni hanno collegamenti diretti a bacheche ufficiali e 26 hanno articoli; una ha corsi strutturati. Sono tre conteggi separati, non sommarli.
- Per estendere il flusso oltre i dossier già ammessi, serve un riscontro esatto dell'identità del canale: link pubblicato dal sito della stessa sezione, HTTPS e domini/percorso compatibili. Il nuovo criterio anagrafico non attiva automazioni, scritture, permessi di gestione o rilascio del feed.
- Senza RSS usabile, un link alla pagina ufficiale è sufficiente; esempio candidato non ancora aggiunto: [notizie della sezione di Reggio Calabria](https://organizzazione.cai.it/sez-reggio-calabria/news/).
- Non ripubblicare interi testi, foto o commenti. Collegare titolo, fonte e data della notizia. Un annuncio diventa corso a calendario solo con una data di inizio distinta ed esplicita nella fonte; niente date inferite dalla pubblicazione, nessuna affermazione sulle iscrizioni correnti.
