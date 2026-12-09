# Baseline e importazioni successive
Decisione del 9 dicembre 2026: il patrimonio già acquisito è il punto zero.
Nessuna riscrittura retroattiva degli ID, dei dati, delle relazioni o delle date.
Gli ID canonici delle entità restano stabili.

Il DB ha già `seed_runs.run_id` per i seed Git, con vincoli specifici su commit e
provenienza; non riutilizzarlo impropriamente per Camptocamp o altri provider.
Per il prossimo import massivo, aggiungere un registro privato dei lotti
(UUID import_batch_id, provider, avvio/fine UTC, stato, versione del mapping,
hash/locator del manifest), con giornale append-only delle operazioni su entità,
revisioni, relazioni e associazioni asset. Registrare create/update/link e
identità stabile, pre/post hash, revisione precedente/successiva e fonte.
Non replicare foto e GPX nel DB. Non riscrivere il patrimonio baseline.
Il batch e il giornale devono essere transazionali con l'import, e l'import
idempotente. Il rollback selettivo richiede anteprima conteggi/conflitti,
compensazione degli aggiornamenti mediante nuova revisione, ritiro delle sole
nuove entità senza modifiche o dipendenze sopravvenute; niente DELETE CASCADE
indiscriminato. Per i casi conflittuali lasciare intatti dati e relazioni
successivi. Prima del massivo collaudare un lotto nuovo e il suo annullamento.
Questa è una condizione del macro-import successivo, non un nuovo macrostep
o una migrazione retroattiva del CMS.
