# Cima Becco — Miglioramento 4: provenance, campi contestuali e GIS rigoroso

**Release candidate:** PR #247; da integrare solo dopo CI completa.
**Fonte di verità:** `docs/MODELLO_METADATI_E_LAYOUT.md`, §§ 14–18.

## Correzione richiesta contestualmente a M3

- `ClimbingTopoEditorV2` e `ClimbingTopoDraftEditor` iniziano con
  **Curve morbide = attive**. La scelta resta modificabile.
- Il nuovo punto imposta il parametro `curveNext` anche sul punto
  precedente, così *il segmento appena disegnato* è realmente curvo
  (non soltanto il segmento successivo).
- Non cambia il formato testuale OSM v1; l'informazione relativa alle
  curve rimane nel documento v2 privato. Verifica nella suite React.

## 1. Dati propri, contesto ereditato, sconosciuto

Il modulo puro `src/lib/climbingFactContext.ts` legge *solo* il manifest
G1 già validato e restituisce per ciascun campo:
- `explicit` — valore proprio della scheda e fonte individuale;
- `inherited_context` — fonte del **parent** con `inheritedFrom`,
  nome, tipo, URL, metodo e stato `area_context`;
- `unknown` — nessun valore verificabile; non aggiungere valori di
  default né convertirli in 0.

Tabella della propagazione, senza mutare l'archivio:

| Campo | Falesia→settore→via | Limite |
|---|---|---|
| Roccia/litologia | Contesto ammesso | Non è la litologia certificata della via |
| Orientamento/esposizione | Contesto ammesso | Non è esposizione misurata del singolo tiro |
| Tipo generale chiodatura | Solo falesia→settori | Non è la protezione installata sulla via |
| Accesso/permessi | Mai ereditati | Cambiano nel tempo e tra settori |
| Grado, metri, spit, pitch, rinvii, soste | Mai ereditati | Richiedono fonte specifica della via |
| Coordinate e accesso GPS | Mai ereditati | Riferimenti del parent ≠ punto di attacco |

I nuovi campi `orientationReported` e `accessReported` richiedono
`factProvenance` proprio come i dati tecnici già censiti. La loro
assenza nei manifest attuali **non** genera dati ipotetici. La UI
`ClimbingCuratedDossier` usa il `DetailFacts` condiviso con valori,
metadati e note per campo e rimando centrale a `/fonti-e-crediti/`.
Le modifiche community approvate sono **esplicitamente distinte**
dalle attribuzioni del manifest sorgente.

## 2. Zone geografiche, accessi e semantica

- `climbingSectorEnvelopes.ts` richiede almeno tre **vie differenti**
  e tre geometrie indipendenti; respinge punti errati/outlier. Il suo
  poligono morbido è sempre `geometryStatus:illustrative_computed`,
  `boundaryVerified:false`; conserva `evidenceRouteIds` e non si
  confonde con una delimitazione ufficiale.
- `climbingApproachGeometry.ts` richiede geometria **LineString
  originale OSM in WGS84 GeoJSON** e una fonte singola approvata con
  `sourceTag: path=climbing_access`, `proofOfSiteMatch`, licenza
  ODbL, data di review, corrispondenza esatta alla falesia e relazione
  padre/figlio coerente per l'eventuale settore.
- Una strada, un sentiero qualunque, un nodo via, una fotografia-topo,
  una vicinanza o il punto generico del sito **non** sono fonti
  sufficienti per una linea di accesso.
- `AlpineAtlasMap` riutilizzato: layer turchese tratteggiato solo
  per linee provenienti dall'allowlist, senza suggerire che siano
  percorribili o aperte. Click sulla linea apre un avviso e il
  collegamento alla feature OSM originale.
- Nuovo manifest **facoltativo**:
  `public/data/atlas/climbing-approach-verified-v1.json`.
  **Non viene creato** finché non esistono geometrie e relazioni
  G1 effettivamente controllate. HTTP 404 -> nessuna linea visualizzata,
  non un errore pubblico.

## 3. Test e limiti dichiarati

Vitest aggiuntivi:
- `climbingFactContext.test.ts`: fonte per campo, priorità child,
  cicli, valore unknown, niente eredità di spit/permessi.
- `climbingApproachGeometry.test.ts`: manifest/linee valide,
  confusione lat/lon, geometrie non plausibili, duplicati,
  parent/sector non congruenti.
- `climbingSectorEnvelopes.test.ts`: tracciato illustrativo
  documentato, tre vie distinte, punti non sufficienti.
- `ClimbingTopoEditorV2.test.tsx`: curve effettivamente morbide
  alla creazione, disattivabili dall'editor.

Convalide del deploy: TypeScript, unit, build SEO, pagine reali Chrome
e WebKit mobile/desktop. Mantenere invariati gli importatori, G0/G1,
permalink e l'intero progetto Supabase.

**Non compreso in questa versione:** un import automatico di
`climbing_access` nazionale (senza riconciliazione verificata
potrebbe attribuire accessi sbagliati) e la certificazione di limiti
settore/sentieri. Sono prerequisiti dati, non UI da simulare.

## Riferimenti tecnici consultati

- RFC 7946 — coordinate [longitude, latitude] e tipi GeoJSON:
  https://www.rfc-editor.org/rfc/rfc7946
- OSM Wiki — Climbing:
  https://wiki.openstreetmap.org/wiki/Climbing
- OSM Wiki — Walking Routes / approach:
  https://wiki.openstreetmap.org/wiki/Walking_Routes
