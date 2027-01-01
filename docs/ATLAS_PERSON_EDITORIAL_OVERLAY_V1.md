# Revisione editoriale degli alpinisti già presenti nell'atlante

Questa corsia riguarda **solo** schede pubbliche preesistenti, con identità Wikidata e permalink verificati. Non è un importatore di nuovi alpinisti e non autorizza la pubblicazione delle fonti private. Il catalogo legacy continua a fornire ritratto, biografia originaria con licenza, ruoli e legami territoriali; il CMS fornisce soltanto la descrizione editoriale approvata. Il gate SEO preesistente continua a valutare la biografia documentata, non la descrizione CMS.

## Contratto di pubblicazione
- L'allowlist `legacy_person_catalog.mjs` associa QID esatto a nome e URL già pubblici. Lo shadow publisher verifica di nuovo l'identità rispetto a `people-v1.json` fissato alla release di riferimento.
- L'Edge worker verifica il documento di provenienza (provider ammesso, tipo person e identificativo esatto), la revisione congelata, il percorso pubblico, storico e assenza di collisioni. La richiesta è descrittiva: niente campi strutturati, track, foto o relazioni.
- Il nuovo editor non precompila descrizioni dal payload privato e il worker rifiuta il riutilizzo identico di un testo della fonte privata come se fosse una revisione editoriale. Non vengono inclusi `payload`, `source_documents`, asset, campi originali o documenti esterni nell'output pubblico. Solo la descrizione della revisione approvata e la sua eventuale formattazione.
- L'attivazione registra il percorso canonico nel normale ledger. Pubblicazioni successive sono cumulative, rollback rimuove l'overlay ma non la pagina legacy.
- La visibilità del record canonico indica che esiste una scheda pubblica; non annulla il flag `rights.publicationAllowed` della fonte privata. Le tabelle raw restano nello schema privato senza grant anon/authenticated, i RPC di consultazione raw sono riservati ad admin e il worker usa OIDC di GitHub.

## Aggiungere altre schede legacy
1. Individuare il QID esatto nel DB e il documento fonte (mai riconciliare per semplice omonimia).
2. Confermare che `personPermalink` e nome coincidano sia con `selectPublicMountaineers` del catalogo pinned sia con la proiezione pubblica effettivamente online; verificare HTTP 200 e URL canonico.
3. Aggiungere la coppia QID/nome/permalink all'allowlist e lanciare il test `node --test scripts/atlas_v2_person_overlay.test.mjs`. Nessuna modifica alle condizioni di sicurezza o ai diritti delle fonti.
4. Approvare una revisione CMS descrittiva e pubblicarla nella normale queue; verificare l'introduzione, la meta description, il testo indicizzato nella pagina statica e il contenuto originale preservato.

Le persone non riconciliate restano in bozza. Per creare nuove identità occorre una corsia separata con prova di fonte/diritti.
