# Cima Becco — Miglioramento 3: editor topo fotografico v2

**Avanzamento:** implementazione M3 nella PR #246. Il deployment richiede CI verde e merge.
**Riferimento:** masterplan `docs/CLIMBING_MIGLIORAMENTI_MASTERPLAN_V1.md`
nella PR documentale #240. Questo documento registra il codice effettivo, non una
nuova lista di desiderata.

## Cosa viene riusato

- `ClimbingPhotoTopos`: galleria G1 verificata e allineamento vie↔foto, senza
  cambiare la licenza, il manifest pubblico, gli URL o i dati importati.
- `climbingTopoPath.ts`: formato OSM legacy `wikimedia_commons:path`
  validato, proiettato senza duplicare la geometria GPS.
- `climbing_topo_drafts`: bozze già private con RLS, compreso il record v1
  preesistente, conservato senza migrazione distruttiva.
- UI corrente e layout del dossier, foto e anteprime Commons; un solo
  motore SVG riutilizzato nei due percorsi di editing.

## Implementazione

| Modulo | Funzione |
|---|---|
| `src/lib/climbingTopoV2.ts` | `cimabecco.climbing-photo-topo-draft.v2`, `photoId=commonsFile`, routeId G1, segmentId, anchorId, coordinate 0..1, ritaglio normalizzato, curve Catmull-Rom rese in Bézier, bridge v1, snap, cronologia undo/redo (fino a 60 passi) |
| `src/components/ClimbingTopoCanvas.tsx` | Motore foto+SVG allineato, disegno, trascinamento, puntatori mouse/touch, pinch zoom, pan, tastiera, marker accessibili, crop che non modifica la foto |
| `src/components/ClimbingTopoEditorV2.tsx` | Edit per singola foto con più vie G1 selezionabili; bozze non salvate conservate passando fra vie; overlay originali e bozze; ordine per fotografia, marker, curve, annulla/ripristina, versioni |
| `src/components/ClimbingPhotoTopos.tsx` | Editor v2 montato nella galleria già pubblica, visibile e utilizzabile soltanto dopo login; viewer pubblico G1 preesistente invariato |
| `src/components/ClimbingTopoDraftEditor.tsx` | Vecchio API `onDraft` conservato sopra il motore SVG condiviso; percorso v1 non eliminato |
| `src/lib/climbingUserActivity.ts` | Recupero v1/v2 privato, indice per foto, recupero revisioni e salvataggio atomico tramite RPC |
| `supabase/migrations/20261130191217_*.sql` | Append-only `climbing_topo_draft_revisions`, `topo_revision` e RPC SECURITY INVOKER, RLS proprietario, compare-and-swap |

### Dati e licenze

- Ogni bozza cita `routeId` G1 esistente e `commonsFile` verificato. Il
  codice non crea vie, foto di pareti o nuove corrispondenze con l'OSM.
- `points[].x/y` è riferito ai pixel **originali della foto** e compreso in
  [0,1]; `crop` e zoom visuale non modificano le coordinate. Integrazione
  con dati GPS **esclusa**.
- Punti tipo A sono **simboli proposti**, non soste sicure; lo snap è solo un
  ausilio grafico. Curve e anchorIds non sono convertiti in tracciati geografici.
- Le linee e il copyright restano nella foto verificata, con provenienza
  Commons e manifest OSM verificati; nessun editor GPL/AGPL è stato copiato.
- Le nuove revisioni non toccano `climbing-photo-topos-approved-v1.json`,
  gli importatori, G0/G1/G2, SEO, permalinks o le Actions.

### Persistenza e concorrenza

- `save_climbing_topo_v2` ottiene l'utente da `auth.uid()`, usa
  `SECURITY INVOKER` e una transazione unica per aggiornare la bozza
  corrente e aggiungere uno snapshot immutabile.
- Il client passa `expectedRevision`: modifiche concorrenti o una
  bozza già revisionata sono respinte, **non sovrascritte**.
- L'elenco versioni è owner-only; il ripristino di un vecchio documento
  diventa una nuova modifica che deve essere salvata esplicitamente.
- La colonna `path` v1 rimane per le pipeline esistenti, ma i campi di
  curva, segmentId, crop e snap rimangono nel documento v2. La vecchia
  rappresentazione non può sostituire i metadati v2.

### Gate verificati / da mantenere

- Test di compatibilità v1 ↔ v2, marker/tratteggio, curve, snap, crop,
  due vie indipendenti sulla stessa foto, cronologia e convalida.
- Test UI reali di selezione via, persistenza delle modifiche non salvate,
  undo/redo, owner-only e blocco modifiche delle proposte revisionate.
- RLS verificata sul progetto live `xdzqxliaodmpwnbyjntd`:
  `anon` **non** può leggere le revisioni né eseguire l'RPC;
  `authenticated` possiede soltanto i grant su tabella e funzione, mentre
  RLS limita la lettura/scrittura alle proprie righe.
- Nessun **auto-approve**: un revisore deve validare prima di aggiornare
  manualmente l'allowlist pubblica G1. Questo M3 non aggiunge una funzione
  automatica di promozione dei topo in produzione.

## Verifiche di manutenzione

Eseguire `npm run typecheck`, `npm test`, `npm run build` e la suite
browser desktop/mobile. Verificare che ogni manifest G1 resti identico al
precedente, che il viewer senza login abbia la stessa resa e che l'editor non
scriva oltre la tabella privata o il registro versioni.
