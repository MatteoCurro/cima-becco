# Focus 2.0: incompatibilità del frame della home attuale

**Decisione: mantenere Focus spento e non montato.** [#348](https://github.com/MatteoCurro/cima-becco/pull/348) prepara il calendario e il fallback V1, non un renderer. Il checkout di confronto è main `5297213de0c7682d992ea688645dc888fab4bc56`. Il modulo di calcolo `src/map/atlasCamera.ts` ha lo stesso blob in main e #348 (`c91c2b177510d4e819f709cf34577326138e8138`).

### Cosa è verificato

- La build locale main ha mantenuto la home V1 da 11 territori e nessun calendario pilota pubblico. Tutte le nove scene di #348 hanno conservato ID, nomi, livello, punti, composizione e bounds. Tutti i 48 permalink distinti hanno risposto localmente HTTP 200 con canonical esatto. Le quattro geometrie pubblicate coincidono per SHA-256 e numero di vertici: Siusi 14+60, Familienrundweg 40+51.
- La home usa slot editoriali V1 fissi e un solo loader di traccia. Lo strato MapLibre può già disegnare più linee intere, ma, con i parametri home attuali, `atlasCameraFrame` sceglie i POI prima delle linee. A Siusi, bounds stock `[[11.559685,46.5356],[11.627083,46.567843]]`, estensione geografica minima approvata `[[11.552004,46.5356],[11.635903,46.57144]]`. Con i tracciati reali risultano fuori dai bounds stock 14/14 e 36/60 vertici. A Familienrundweg i vertici rientrano per coincidenza, non per la regola di fit.
- Il test puro usa i POI del calendario congelato e una linea **sintetica** tra gli estremi per isolare il comportamento. Non conserva un tracciato nuovo né allarga il territorio.

### Cosa non è verificato o va preservato

Bounds geografici più stretti **non** equivalgono a clipping in pixel: padding, inclinazione, camera, DEM e controlli cambiano l'area proiettata. La prova non implica che l'anteprima privata abbia un difetto; il suo sorgente approvato non era accessibile nella verifica. Non ritagliare geometrie e non trasformare vertici in falsi POI per aggirare il frame. Separatamente, la guardia dei link del renderer condiviso respinge da sorgente anche alcuni permalink locali validi; verificare il vero tap in anteprima prima di un montaggio, senza dedurre 404 live dal solo codice.

**Prossima fase:** recuperare con accesso autorizzato il sorgente esatto della versione privata approvata. Nello stesso renderer condiviso, idratare atomicamente tutte le geometrie approvate e separare un profilo Focus che inquadri la loro unione con i POI. Verificare area utile, etichette e clic agli estremi del movimento su 390/1440/2048, rispettando interrompibilità e movimento ridotto; lasciare SAT/TOPO, meteo, overlay e V1 invariati a gate spento. Nessun montaggio o release implicito.

Riproduzione locale: `node --test tests/focus-v2-camera-parity-checkpoint.test.mjs`. È un test diagnostico del limite attuale: quando ci sarà un profilo Focus corretto, aggiungere una prova di unione e safe-area per quel profilo, senza indebolire le aspettative V1.
