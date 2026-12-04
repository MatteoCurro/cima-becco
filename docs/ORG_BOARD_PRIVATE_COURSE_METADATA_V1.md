# Bacheca CAI/palestre: corso strutturato, solo in bozza

**Non è una migrazione autonoma da distribuire.** Si basa su #339 `7c22f784deb14bae30d5e691e1c5e49a41562ba8` e richiede la bacheca di #271 `9f4ce6bdcd8b4bb9e7d080e08507dd33f8458955`, migrazione `20261203210601_cima_org_board_v1.sql` blob `d2e036187f44f6871b1ae55a8504fd6459abb919`, che **non** è inclusa o da attivare da sola. Riuso di `cima_org_posts`, `cima_org_course_sessions` e ACL per target: nessuna seconda bacheca. Riferimenti: [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md) e [inventario #342](https://github.com/MatteoCurro/cima-becco/pull/342). Nessun cambiamento a proposte redazionali, GPX, UI o feed CAI importato.

## Contratto di bozza

- `course_environment`: `indoor`, `ambiente` o non dichiarato. Non è il campo legacy `location_kind` e non si deduce da quello. Non richiesto per salvare una bozza incompleta. Le notizie non ricevono campi del corso.
- Il luogo conserva nome e punto d'incontro nei campi già esistenti. Se si inserisce il nuovo indirizzo strutturato, servono paese (formato a due lettere, non un geocoding) e comune; area amministrativa e via/civico restano facoltativi. Nessuna coordinata congetturata o dato dei partecipanti. Sessioni, `Europe/Rome`, istanti e durata derivata restano quelli esistenti. Prezzo esterno in centesimi EUR, facoltativo e non riscosso qui.
- `places_available` è il dato dichiarato: `NULL` significa non comunicato, `0` significa nessun posto disponibile dichiarato. La capienza non compila tale campo e, se presente, fa solo da limite superiore. Nessun sistema di prenotazione.
- Nessun URL/credito/licenza libero nei campi immagine storici. Un gestore autorizzato può salvare **solo l'ID** di un asset attivo nell'inventario già approvato **della propria palestra**, con testo alternativo facoltativo; nessuna lettura diretta dell'inventario. Niente foto CAI, upload, nuovi bucket o identificativi fittizi in produzione. L'asset va nuovamente controllato rispetto ad attività e autorizzazione al momento di un'eventuale futura proiezione; essere idoneo per una galleria non è una licenza automatica per qualsiasi pubblicazione.
- Lo stato `published` è vietato dal database in questa fase anche per chiamate esplicite; rimuovere quel blocco richiede una decisione e una modifica future, non un flag UI. Una base con `published` o immagini storiche incompatibili fallisce senza riscrivere dati. Nessuna proiezione, manifest, sitemap o UI. RLS e concessioni restano quelle esistenti.

## Unica prova

Fixture sintetica e PGlite 0.3.15 in memoria, senza HTTP o servizi. Esegue bootstrap ACL #339, SQL #271 immutato, galleria esistente e nuova estensione nella sequenza. Verifica notizie e corsi CAI/palestra, disponibilità ignota contro 0 e maggiore della capienza negata, luogo indipendente da tipo, ACL/revoca, ID attivo proprietario ammesso, inattivi/estranei/CAI/URL negati, anche dopo disattivazione, pubblicazione rifiutata e zero record pubblici. Non è GoTrue/PostgREST, non è una verifica legale dei media, nessuna distribuzione.

```sh
QA="$(mktemp -d)"
(cd "$QA" && npm install --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.15)
curl -fSsL https://raw.githubusercontent.com/MatteoCurro/cima-becco/9f4ce6bdcd8b4bb9e7d080e08507dd33f8458955/supabase/migrations/20261203210601_cima_org_board_v1.sql -o "$QA/board.sql"
node tests/fixtures/organization-board/structured-private-courses.mjs "$QA/board.sql" "$QA/node_modules/@electric-sql/pglite/dist/index.js"
```
