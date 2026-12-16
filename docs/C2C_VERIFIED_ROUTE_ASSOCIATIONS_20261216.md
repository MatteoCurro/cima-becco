# C2C: relazioni fra percorsi e luoghi già pubblicati — 16 dicembre 2026

Checkpoint: release attiva `9250c9e182d48ecbe236791ded2d6a4e101feac876572ed31f2122671ee82c7a`.
1.232 cime C2C e 950 percorsi (542 scialpinismo, 115 vie alpinistiche, 293 itinerari), coda vuota.

Proiezione una tantum, non un nuovo import: 406 coppie distinte fra entità pubblicate (328 associazioni esplicite, 78 cime principali documentate). Include solo identità pubbliche e tipo. La fonte canonica resta il DB. Esportazione: percorsi membri della release attiva e con public_path, entrambi gli endpoint pubblicati; `related_to` con metodo `camptocamp_explicit_source_association_v1` e source_identity_verified=true oppure `destination_summit` con metodo `camptocamp_primary_summit_track_title_v1` e destination_verified=true. In caso di doppio arco, prevale destination_summit. Nessun match di sola prossimità, nessuna traccia inventata.

Il materializzatore editoriale esistente risolve gli ID sul catalogo effettivamente generato e pubblica gli archi nelle shard editoriali e nelle schede HTML. Se un endpoint è assente, ambiguo o rimosso tramite rollback, l'arco non viene esposto. Una disattivazione editoriale esplicita di related_to prevale. I collegamenti di fonte non implicano passaggio effettivo, sicurezza, accessibilità o destinazione; la cima principale ha etichetta distinta.

Nessuna nuova action periodica. Snapshot aggiornabile soltanto dopo nuova riconciliazione verificata; non è una sincronizzazione live delle relazioni canoniche. Non reinserire cime, non cambiare URL, non accodare di nuovo i 950 percorsi. In produzione confrontare i conteggi del materializzatore, verificare gli HTML di percorsi e destinazioni e le shard pubbliche; distinguere le coppie non renderizzate da eventuali rollback o limiti del catalogo. I casi incerti restano nel registro privato, non sono nuove entità.
