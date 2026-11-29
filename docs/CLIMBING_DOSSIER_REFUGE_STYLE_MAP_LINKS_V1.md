# Arrampicata — schede editoriali e mappa dei punti vie (fonte G0)

29/11/2026. Decisione di prodotto: **stessa qualità editoriale delle schede rifugio per tutte le falesie e vie già acquisite**. Si applicano Bibbia §§13–18, 28, 30–32, `AGENTS.md` e `docs/ARCHITECTURE.md`. Non crea un secondo layout/motore mappa, non cambia identificativi o policy G0/noindex.

## Vista tecnica completa, non tabella di staging

- `ClimbingDossierVisual.tsx` riusa **`FaIcon`, `DetailMetrics`, `DetailSectionHeading`, `refugeProfile.css`**, la stessa griglia 42/58 di Atlas. Header con fallback **topografico astratto, non fotografia di falesia**; titolo, testo descrittivo specifico e controllato dai valori espliciti della fonte, numeri principali con icone, badge di qualità G0.
- Fatti tecnici presentati come card con pittogramma, etichetta, valore, note sulla provenienza; i valori realmente assenti sono in un `details` «Altri campi non censiti» invece di dominare la scheda con decine di placeholder.
- Sezioni ricche con icone: struttura vie e settori, distribuzione gradi non convertiti, possibili limitazioni segnalate, altra arrampicata, **rifugi**, bivacchi, località, fonti.
- Il testo è **deterministico e non inventato**: una via dice grado, lunghezza, n. tiri e falesia padre solo se presenti; una falesia dichiara quante vie sono *direttamente attribuite dalla fonte* e non il totale reale di tutti gli itinerari fisici.

## Navigazione reciproca e mappa

- Fonte canonica del grafo: `buildClimbingRouteGraph` (identificatori OSM, parent relation esplicito, nesting e ambiguità rispettati). Nuovo `buildClimbingDossierScene` mette sulla mappa il **punto originale di ogni via direttamente attribuita**, oltre alla falesia e ai rifugi OSM/CAI già in Atlas entro 25 km. Nessuna assegnazione per nome/vicinanza; OpenBeta resta indipendente.
- `/falesie/?luogo=<id>`: elenco vie con ricerca nome/grado, paginato **solo nel DOM** (40 elementi alla volta, tutte le vie nel dataset), link scheda individuale e comando per inquadrare il punto in mappa. Clic su pin di fonte OSM → evidenza della via e collegamento alla scheda.
- `/falesie/?via=<id>`: link evidente alla falesia/area OSM padre, precedente/successiva fra **tutte** le vie sorelle, ricerca e navigazione verso ogni altra via attribuita alla medesima parete. La pagina della via usa la stessa scena mappa della falesia. Gli ID senza parent certo conservano una scheda consultabile senza associazioni arbitrarie.
- Rifugi, bivacchi e paesi più vicini: gruppi distinti con **icone originali Atlas, quote note e link alle schede**, raggio 25 km, distanza in linea d'aria (non accertamento di accesso, comune di appartenenza o percorribilità). I rifugi vicini sono anche visibili sulla mappa tramite l'overlay condiviso.
- **Limite tecnico dichiarato in ogni scheda**: una coordinata OSM di una *via* può essere un nodo o il centro di una geometria; non prova l'attacco del primo tiro. Coordinate di singoli tiri `L1/L2`, soste o tracciati verticali non sono attualmente censite individualmente, quindi non inventiamo una linea o più marker sovrapposti sullo stesso punto.

## QA di release

`src/lib/climbingDossierScene.test.ts` — tutte le vie, map pin genitore e sorelle, precedenti/successive, nessun merge di candidati multipli, nessuna geometria inventata.

`src/components/ClimbingDossierVisual.test.tsx` — testo legato ai metadati, iconografia SVG, listato e breadcrumb route↔crag, campi ignoti raccolti, niente numeri inventati.

`tests/climbing-dossier.spec.ts` incluso nel workflow standard `review-ui.yml` Chromium/WebKit: sceglie una falesia *reale* con vie collegate dall'intero export, verifica hero, icone, mappa, tasto localizza, route pager, ritorno alla falesia; su risoluzioni 320, 375, 390, 768, 1024, 1440 controlla visibilità e overflow. Allinea la verifica all'esperienza dei rifugi.

**Non comporta nuove pagine SEO indicizzate, migrazione slug, foto non verificate o fabbricazione di singoli pitch/soste.**
