# Focus 2.0: confronto con l'anteprima verificata

Nessun montaggio o cambio della home. Il primo artefatto del confronto è il riferimento costruito e rilasciato per l'anteprima, identificato dal sorgente `ad59a5f02c8d93d4ce8047526afc5a22b82ff9e9`. Il checkout esatto è stato recuperato in sola lettura. Contiene il bundle compilato e le tre scene Puez, San Nicola e Siusi, non i moduli TypeScript originali. Non copiare il bundle nelle risorse pubbliche.

## Differenze osservate nel codice

- Entrambi partono dallo stesso renderer di famiglia MapLibre. La prova non si limita al fit a pianta: varia le pose su più campioni dello stesso movimento e usa la quota DEM di punti e tracce. Valuta diversi orientamenti e centri e lascia spazio alla UI in base alle dimensioni reali della mappa. La prova pixel su canvas neutro (#352) non dimostra questo comportamento.
- L'intro della prova parte solo con terreno e dati pronti, dura 6,2 s, mantiene stabile la quota mentre si muove, e si interrompe con tocco/scroll/tastiera. Con movimento ridotto sceglie una posa statica. Ha un fallback statico. Il comportamento desiderato è ravvicinato, non uno zoom numerico fisso. Non riprodurre alla cieca l'accesso a proprietà interne di MapLibre né il ciclo completo in ogni frame.
- Puez e San Nicola non acquistano tracce; Siusi mantiene entrambe le forme. La barra meteo e gli indicatori del tema rimangono nel renderer condiviso. L'anteprima artigianale non è un sostituto della home o della gestione meteo.
- Il filtro dei link della home attuale usa una classe di caratteri con escape letterali anziché i caratteri di controllo: rifiuta, fra gli altri, `/rifugi/rifugio-puez/`. Il candidato separato accetta le schede locali canoniche senza normalizzare in silenzio segmenti, path non locali o caratteri di controllo. Due prove mirate sono verdi. Il click è poi passato nella home di prova, con la limitazione qui sotto. Nessuna conclusione sui 404 live.

## Prima della pubblicazione

Prima il link reale pin/traccia → popup → dossier corretto, poi la camera con tutti i tracciati, riquadri utili e condizioni del terreno a 390/1440/2048, e fallback V1 con Focus spento. Provare interruzione e movimento ridotto prima di pianificare l'avvio. Non cambiare CMS, dati ufficiali, meteo/topo o calendario in questa bozza.

## Checkpoint browser · 5 dicembre ore 12:21

[Prova ripetibile](https://github.com/MatteoCurro/cima-becco/commit/bbc1a458d0b32748813adddaacf018c8face5ef6) su Chromium 390 e 1440 px, Vite e dati V1 già generati. Con mappa MapLibre reale e fondo neutro in locale, il test clicca un punto renderizzato del Rifugio Antonio Berti, apre il popup e segue il link alla scheda di quel rifugio; clicca anche la geometria documentata della scena, apre il popup del sentiero e segue il relativo permalink. Nessuna tile esterna, DEM, meteo o approvazione implicita del 3D. Prossimo confronto: altezza, overlay, inquadratura e movimento con terreno e scene della versione di riferimento.
