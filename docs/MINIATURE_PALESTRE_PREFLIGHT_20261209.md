# Miniature Palestre: compatibilità con il CMS aggiornato

9 dicembre 2026. Dry run isolato, nessun workflow avviato. Il merge a tre vie di `.github/workflows/deploy.yml` tra `dd7c13e3d0c942c97db4a6575f53ecd7f14c1d98`, il candidato `e823919db1d64f4e9e2535a98d6acd9a617ef240` e main `16babfe011afc3d17325be3cc4d8f59244b301aa` è pulito. Nessuno degli altri nove file del candidato è nella differenza main rispetto allo stesso antenato.

Nel risultato temporaneo:
- Il gate versionato delle miniature precede la build ed è tuttora OFF nel candidato.
- L'anteprima CMS v2 resta di sola consultazione, coi flag e i controlli inventario già presenti su main.
- La generazione delle miniature viene dopo il controllo CMS e prima del controllo del peso e del caricamento dell'artefatto.
- Sul dominio la scheda King Rock risponde 200 e il vero manifest `/data/atlas/gym-index-thumbs-v1.json` risponde 404, coerente con miniature non attive. Il controllo non misura prestazioni.

Per chiudere: preparare un solo artefatto ON sul main corrente e misurare il limite Pages esistente, quindi verificare una lista che carica ridotto e una scheda dettaglio che conserva l'originale. Non rifare l'intera matrice OFF già passata in assenza di modifiche al relativo codice. Nessuna attivazione, commit di merge o deploy eseguiti.
