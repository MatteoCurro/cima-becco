# Cima Becco — Miglioramento 5: riconciliazione identità governata

**PR:** #248 · 30 novembre 2026  
**Ambito operativo M5 fase 1:** soltanto falesie community → falesie G1. Settori e vie restano esclusi finché non esistono navigazione pubblica e rollback end-to-end delle relative dipendenze.

## Obiettivo e limiti

Il precedente controllo duplicati `climbingDuplicateCheck.ts` suggerisce candidati da
nome, posizione o identificatori. Il suo output non è una prova di identità.
M5 aggiunge una **revisione umana** che può associare una scheda *community*
approvata all'identità **G1 esistente della stessa categoria** (per ora solo `site`), ma **non**
esegue una fusione fisica. Rimangono invariati:
- catalogo statico G1 (22.888 record al momento dell'audit), qualità, importatori,
  ID della fonte, grado originale, permalink, media, foto-topo;
- le tabelle `climbing_entity_state`, `climbing_entity_revisions`,
  `climbing_contributions`, `climbing_route_ticks` e
  `climbing_topo_drafts`, con profili/attività e audit precedenti;
- l'identità di origine e la sua URL `?community=...`, recuperabile dopo
  revoca o quando lo stato della fonte cambia.

**Non supportati e bloccati:** G1→G1, G0→G1, community→community,
cancellazione o spostamento automatico di figli, tick, singoli tiri, foto,
mezzi di protezione, cronologie e percorsi. A una segnalazione generica
di vicinanza geografica non corrisponde mai un merge.

## Flusso di prodotto

1. Nella scheda community G1-*distinta* l'utente registrato seleziona
   una scheda canonica **esistente**, inserisce evidenza HTTPS e motivo
   documentato (minimo 30 caratteri) e visualizza l'anteprima read-only.
2. Il server memorizza **solo una proposta** di identità, con
   `source_version` attesa. Se manca la fonte approvata, se è cambiata,
   se ha figli/attività foto o tick, o se esiste una proposta/alias aperti,
   la richiesta viene rifiutata. Limite 8 proposte/24 h per account.
3. Il moderatore amministratore nel pannello già esistente può
   confrontare dati tecnici e coordinate, controllare la prova,
   rieseguire la verifica e autorizzare l'alias **solo con motivo
   e attestazione esplicita**. Il server ripete versione e dipendenze
   sotto advisory lock di ID per evitare race conditions.
4. Approvazione: viene creato `climbing_identity_aliases`, un
   riferimento pubblico senza dati personali. Le differenze di campo
   restano nel rispettivo archivio: non si trasformano in fatti G1.
5. Con un alias valido e una versione sorgente invariata, la scheda
   community non compare in doppio nell'indice e la vecchia URL
   restituisce l'indirizzo canonico nel frontend. Si usa il permalink
   **corrente** prodotto da `buildClimbingPermalinks`: se esso è diverso
   da quello approvato, la sostituzione viene sospesa per evitare
   un redirect errato.
6. In caso di errore, `revert_climbing_identity_merge` elimina
   **esclusivamente l'alias**; la scheda originale, i media e i log
   restano presenti. Per questo la revoca è dimostrabile, non una
   ricostruzione di dati perduti.

## Persistenza e privacy

Schema additivo su Supabase Cima Becco:

| Tabella | Visibilità | Mutazioni |
|---|---|---|
| `climbing_identity_merges` | Solo autore o owner-admin (RLS) | Solo RPC |
| `climbing_identity_aliases` | Pubblico, solo ID/versioni/URL, senza UUID persone | Solo RPC |
| `climbing_identity_merge_events` | Solo owner-admin (RLS) | Solo RPC, append-only |

Le funzioni `submit_climbing_identity_merge`,
`review_climbing_identity_merge` e
`revert_climbing_identity_merge` sono `SECURITY DEFINER` con
`search_path=''`, `auth.uid()`, controllo firmato
`app_metadata.cimabecco_role=admin` e
`app_metadata.cimabecco_owner=true` per revisione e rollback.
Tutte le tabelle hanno RLS, nessuna mutazione diretta concessa ad
`anon` o `authenticated`; `EXECUTE` è negato all'anonimo.
Le RPC admin sono raggiungibili dal ruolo SQL `authenticated`
ma effettuano una verifica applicativa dell'owner **prima di scrivere**.
L'advisor Supabase segnala intenzionalmente le RPC `SECURITY DEFINER`
richiamabili da autenticati: è una superficie privilegiata da
riesaminare ad ogni cambio di ruoli, non un'autorizzazione implicita.

Migrazioni **già applicate** su progetto Supabase e presenti in repo:
- `supabase/migrations/20261130204543_cimabecco_climbing_m5_identity_merge_audit_v1.sql`
- `supabase/migrations/20261130205035_cimabecco_climbing_m5_real_g1_ids_v2.sql`
- `supabase/migrations/20261130205541_cimabecco_climbing_m5_sites_only_v3.sql`

La seconda corregge il validatore sulla **vera** struttura degli ID G1
(falesie `cragguide:/crags/2013`, settori
`cragguide:/crags/2013/block-1`, vie
`cragguide:route:<uuid>`); un regex che accetta soltanto
`cragguide:site:...` renderebbe inoperante l'editor sulla maggior
parte delle falesie reali. Nessun record pregresso è stato modificato. La terza migrazione blocca lato RPC, anche con client malevolo, invio/approvazione degli alias non-`site`.

## Test e verifica del rollback

- Test Vitest `climbingIdentityMerge.test.ts`: candidati
  omonimi, categorie diverse, assenza da G1, versioni obsolete,
  figli/relazioni, URL canoniche, revoca e integrità sorgente.
- SQL server: RLS attiva su tutte le tre tabelle; le policy
  negano letture private e scritture dirette non autorizzate.
  Il test transazionale con record sintetico ha simulato
  creazione dell'alias, due eventi di audit, revoca dell'alias
  e verifica byte/JSON della scheda originale. La transazione
  è stata annullata con `ROLLBACK`.
- Verifica successiva: **zero record sintetici residui,
  zero proposte, zero alias e zero eventi di audit**; nessuna
  identità community realmente attiva era presente al momento
  dell'attivazione dello schema.
- Verifica negativa sull'RPC reale: in transazione
  `SET LOCAL ROLE authenticated` senza JWT owner, una chiamata
  `review_climbing_identity_merge` è rifiutata con
  `Owner moderator role required`; nessuna scrittura effettuata.
  Verificati anche i deny di grant per `anon`, la negazione di
  mutazioni dirette sulle tre tabelle e i gate `site` nelle due RPC.
- La CI di PR verifica TypeScript, unit test, importatori
  Python, CSS, build Vite/SEO e browser Chromium/WebKit
  desktop/mobile. Non pubblicare prima dei quality gate verdi.

**Limite operativo**: per un merge con dipendenze reali
(tick, fotografie, figli, riferimenti di altre entità), M5
sospende l'approvazione; richiederà uno strumento specifico
di migrazione con snapshot e consenso, non l'alias leggero.
Anche l'esistenza di un record G1 viene verificata in preview
con il catalogo reale, mentre il server controlla pattern,
tipo dichiarato e autorizzazione del reviewer:
la verifica editoriale dell'identità canonica rimane
obbligatoria e non va presentata come automatica.
