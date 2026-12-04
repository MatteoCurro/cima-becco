# I miei contenuti — anteprima di integrazione

## Integrazione candidata (base main 5268bdc, con bacheca #357, prototipo 98adb72)

- `/#account` resta la panoramica privata; non sostituiamo impostazioni nickname/avatar, preferenze privacy, statistiche o salvati. GPX, feed e metriche nuove rimangono fuori.
- `/#account/assegnazioni`: elenco paginato di 20 incarichi attivi del solo account confermato (lettura diretta sotto RLS esistente), con permalink canonico e, soltanto se l’editor è abilitato, link al suo `/gestione/`. L’editor rifà le proprie verifiche a ogni accesso: il link non autorizza nessuna scrittura. Query e dati appartengono alla singola pagina, senza prefetch da anonimo, account non verificato o altre sezioni.
- `/#account/contributi`: cronologia reale delle proposte falesie già esistente. Le proposte/bozze organizzative rimangono per singola scheda in `/gestione/`; qui non c’è un elenco aggregato inventato.
- Nessuna modifica a profilo pubblico, `/#settings`, Media, gestione, API, schema, RLS, toggle o workflow. I due hash nuovi ricadono nel router account già esistente e non creano pagine statiche o URL in sitemap.

Test locale mirato con React/DOM e fixture (non autenticazione o database reale): link e hash, account anonimo/non confermato, pagina 1→2 con sentinella, ruolo e accesso diretto all’editor, flag OFF, cronologia contributi, ritorno alla panoramica e cambio account. Non rilasciato.
