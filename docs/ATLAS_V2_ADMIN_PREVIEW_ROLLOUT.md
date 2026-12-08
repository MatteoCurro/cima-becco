# CMS v2: rilascio anteprima di consultazione
Issue #453. Base main c2dd8fd34b6a0baf8d296df98da04957940e5e5c; candidato verificato cb989b805398a3c3beac74ca4a180f74f5eb8744.
Solo sorgenti UI CMS, adapter e flag deploy; nessun file public/data, nessun importatore o publisher, nessuna migrazione di rilascio.
Opt-in /amministrazione/?vista=panoramica&anteprima=v2 (sessionStorage per schede successive); uscita anteprima=off. Server gate admin esistente e RPC candidate. Modalità consultazione: salvataggi/restore, upload, nuovi collegamenti, contributi/topo di fonte disattivati nella UI candidata. Non costituisce un nuovo ruolo DB. Gli amministratori conservano le funzionalità legacy fuori dall'anteprima.
Kill switch repository variable CIMABECCO_ATLAS_V2_PREVIEW_ENABLED=false e nuovo deploy, oppure revert PR.
Prima della promozione verificare build/typecheck/test, dati public/data identici al main di base, QA autenticazione e navigazione (test reali browser ancora aperti). Non attivare publisher, non promuovere bozze o nuovi ID, non eliminare file. Mantieni separato il ramo feat/atlas-data-v2-foundation.
