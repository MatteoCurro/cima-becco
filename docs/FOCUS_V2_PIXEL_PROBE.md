# Focus V2: proiezione geometrica locale in pixel

**Prova isolata**, sopra #351. Non è un confronto con l’anteprima, né una misura della home integrata. Non modifica renderer, home, dati, meteo, flag, Analytics o bacheca.

## Metodo

MapLibre GL 6.10.0 con WebGL2 attivo in Chromium 143, DPR 1, asset del pacchetto da un server solo loopback; tutte le richieste esterne del browser sono bloccate. Stile neutro senza sorgenti, tile, DEM o etichette; il test proietta ogni coordinata con `map.project`, non verifica il rendering delle icone o l’occlusione. I due tracciati pubblici interi di Siusi sono identificati per slug e confermati per SHA-256 e conteggio rispetto a #348. Puez usa i sei POI congelati e non inventa un percorso.

Ogni misura usa un **canvas con le dimensioni dichiarate**, non l'area della home dopo pannelli/menu; il riquadro di prova toglie 45 px per lato (il padding attuale restituito da V1). Ai centri proiettati si sottrae un ingombro diagnostico di 12 px per POI e 2 px per traccia. Si riportano conteggio canvas, conteggio riquadro e distanza minima dal bordo del canvas dopo aver sottratto l'ingombro. I 72 campioni di metà segmento non sono vertici di catalogo e non provano la resa continua con DEM. Stesso fit MapLibre e limite zoom di V1 per isolare la differenza di bounds.

Pose indipendenti: piana 0°/0°; 42°/0° e 61°/+16° dai parametri sorgente V1, più campione aritmetico 51,5°/+8°; ridotta 61°/0°. Il fit viene inizializzato individualmente per piana e ridotta e per la serie di campioni (fit a 42°, poi si mantengono centro/zoom quando si applicano le due pose aggiuntive). Non riproduce la traiettoria: il vero intro attende tile DEM validi e può avere un altro centro, timing o traiettoria.

## Risultati

Ogni numero di distanza è il caso peggiore fra le cinque pose osservate, in px dal bordo **dopo** aver sottratto l’ingombro. La soglia del riquadro è 45 px.

| Canvas | Siusi POI / vertici / campioni nel riquadro | Siusi distanze minime POI / vertici / campioni | Puez POI / bordo minimo |
| --- | --- | --- | --- |
| 390 × 844 | 5/5 · 74/74 · 72/72 | 72,7 · 58,3 · 58,7 | 6/6 · 75,1 |
| 1440 × 900 | 5/5 · 74/74 · 72/72 | 362,1 · 372,1 · 372,4 | 6/6 · 337,6 |
| 2048 × 1152 | 5/5 · 74/74 · 72/72 | 488,1 · 498,1 · 498,4 | 6/6 · 463,6 |

Anche lo stock contiene questi campioni **in questo setup**: entrambi i fit sono limitati a zoom 11, e dunque cambiare lo spazio geografico iniziale non dimostra qui una differenza di clipping. Il vantaggio già provato in #351 è l'invariante sui bounds, non l'affermazione che lo stock tagli pixel nello stesso viewport. Nessun criterio di attivazione è soddisfatto per overlay, etichette, click, pannello affiancato, canvas reale, terreno e tutta la traiettoria. Non inventare questi input senza il layout integrato e il renderer autorizzato.

Riproduzione dal repo con dipendenze del lockfile già installate e Chromium locale funzionante:

```sh
FOCUS_NODE_MODULES="$PWD/node_modules" FOCUS_CHROMIUM=/percorso/al/chromium \
  node tests/fixtures/focus-maplibre-pixel-projection.mjs
```

Stampa un oggetto JSON per viewport; fallisce se il contesto WebGL2 non è disponibile o se la nuova proiezione esce dal riquadro del probe. La fixture non è montata, non avvia workflow e non legge sorgenti private.
