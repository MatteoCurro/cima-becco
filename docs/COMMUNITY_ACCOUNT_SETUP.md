# Cima Becco — Account e profili: stato e istruzioni operative

**Aggiornamento:** 28/11/2026 · **Database:** `cimabecco` (Supabase, progetto `xdzqxliaodmpwnbyjntd`, regione `eu-west-3`).  
**Stato:** schema reale installato e testato; Edge Function di eliminazione attiva; **registrazioni non abilitate sulla build GitHub Pages** finché non termina il collaudo end-to-end. La PR di codice è #75 e dipende dalla Bibbia Community della PR #72.

## Eseguito e verificato

- Migrazioni applicate al solo progetto Cima Becco: **`20261128191846_cima_becco_community_identity_v1`** ([SQL](sql/community_identity_v1.sql)), **`20261128192712_cima_becco_saved_items_v1`** ([SQL](sql/community_saved_items_v1.sql)) e **`cima_becco_signup_handle_collision_v1`** ([SQL](sql/community_signup_collision_v1.sql)). L'ultima elimina il fallimento della registrazione per nickname già usati e assegna un nickname neutro, verificato da [smoke con due account](../tests/sql/community_signup_collision_rls_smoke.sql) con ROLLBACK.
- Tabelle `public.profiles`, `public.cima_public_profiles`, `public.cima_public_saved_routes` e **`public.saved_items`**; RLS attiva, policy/grant controllati, bucket `avatars` limitato per proprietario. `saved_items` permette la sincronizzazione privata dei preferiti; test SQL [per proprietario/anonimo](../tests/sql/community_saved_items_rls_smoke.sql) superato e sempre terminato con ROLLBACK. Account privato ≠ profilo opt-in ≠ percorso personale.
- Trigger `app_private.create_profile_for_new_user`, sincronizzazione handle pubblico e controllo nome: il valore inserito dal client viene sempre sostituito con l'handle dell'account verificato.
- **Test SQL RLS effettivamente eseguito** sul database dedicato con [test ripetibile](../tests/sql/community_identity_rls_smoke.sql): due utenti fittizi, isolamento delle letture/scritture, nome non falsificabile, lettura anonima dei soli opt-in, revoca immediata; transazione **ROLLBACK** al termine. Confermato: 0 account di prova, 0 profili e 0 file residui.
- **Supabase Security Advisors:** nessun rilievo emerso per entrambe le migrazioni; 4 tabelle con RLS e 0 account/profili/salvati di prova residui.
- Edge Function `delete-account` **distribuita versione 1**, `verify_jwt=false` con validazione utente indipendente tramite `@supabase/server` `auth: 'user'`. Il client non può fornire un altro ID; la funzione autentica il token, rimuove avatar posseduti e usa l'admin SDK solo per eliminare l'utente verificato. Sorgente: [index.ts](../supabase/functions/delete-account/index.ts); configurazione: [config.toml](../supabase/config.toml). **Non è ancora stato eseguito un test di cancellazione con account reale**.
- Frontend: riuso `auth.ts`, `AuthModal.tsx`, `AccountPage.tsx`, `SettingsPage.tsx`; `PublicProfilePage` legge solo la proiezione opt-in, senza interrogare l'elenco account privati; flag `VITE_COMMUNITY_ACCOUNTS_ENABLED` separato da `SUPABASE_CONFIGURED`. Il login email/password funziona anche con Gmail; Google OAuth è **disattivato** fino a configurazione e collaudo del provider (flag distinto `VITE_COMMUNITY_GOOGLE_ENABLED`), indipendentemente dal Google Client ID di altre funzioni.
- CI separata in PR #75 con TypeScript/test/build, senza chiamare importatori, deploy Pages né frontend Story.

## Configurazioni necessarie prima dell'apertura (un'unica sessione)

1. **Auth → URL Configuration** nel dashboard [Supabase Cima Becco](https://supabase.com/dashboard/project/xdzqxliaodmpwnbyjntd/auth/url-configuration): `Site URL = https://www.cimabecco.it`; Redirect URLs almeno `https://www.cimabecco.it/**` e localhost solo se necessario a test. Verificare l'effettiva destinazione dei link email, non presumerla.
2. **Auth → Providers / Email**: conferma email attiva, template email controllati, rate limit anti-abuso e servizio SMTP adeguato al lancio. Google OAuth **opzionale** e da configurare separatamente; nessuna chiave segreta Google nel browser.
3. **Frontend GitHub Pages**: il workflow `deploy.yml` contiene già URL e **chiave pubblicabile** del progetto (non segreta, con override opzionale da repository vars); `VITE_COMMUNITY_ACCOUNTS_ENABLED=false` di default e `VITE_COMMUNITY_ARCHIVE_ENABLED=false` hard-off. Il codice separa le componenti legacy delle tabelle `routes`, `reviews`, `photos`, `reports` non ancora presenti, mantenendo i preferiti privati. Mai service_role o `sb_secret_` nel client. La PR #75 deve essere integrata prima che il collegamento compaia in main.
4. **Test end-to-end con due veri account di collaudo** (non quelli temporanei SQL): signup, verifica email, login, reset password, cambi username, avatar, profilo privato di default, opt-in, pubblicazione/rimozione dei salvati e invalidazione delle viste, logout e **cancellazione reale attraverso Edge Function**. Ripetere su Safari/Chrome; controllare gli errori Auth e Storage. Test con API `anon`/JWT reali, non soltanto ruolo SQL simulato.
5. Solo dopo 1–4 e controlli RLS negativi, impostare la Repository Variable **`CIMABECCO_ACCOUNTS_ENABLED=true`** e lanciare/attendere il deploy; rimetterla a `false` per chiudere le iscrizioni al successivo deploy. Il flag non è un blocco server-side delle signup API: verificare anche le impostazioni Supabase Auth per sospendere nuove iscrizioni se necessario.

**Nota:** non esiste alcun importer o cron CAI/FASI in questo database. I dati dell'Atlante restano GitHub Pages; `cimabecco` contiene solo infrastruttura account. Il database non contiene ancora né `routes` né `climb_tick` né rivendicazioni: non dichiarare disponibili attività community e inserimento dati finché i relativi modelli non sono implementati.

## Test obbligatori riassunti

| Attore | `profiles` | `cima_public_profiles` | `cima_public_saved_routes` |
| --- | --- | --- | --- |
| Anonimo | Nessun accesso | Solo profili con `is_public=true` | Solo salvataggi con doppio opt-in |
| Utente A | Solo A | A + utenti pubblici | I propri + quelli pubblicati consapevolmente |
| Utente B | Solo B | B + utenti pubblici | I propri + quelli pubblicati consapevolmente |

Negativi: B non può mutare A; un account non può impostare un'altra `user_id`; `display_name` deriva dall'handle controllato, non dal campo client; profilo privato e salvati non trapelano; password/segreti non sono pubblicati; chiusura e cancellazione revocano le viste. Distinguere test SQL di sicurezza già passati da test login/cancellazione **ancora non eseguiti**.

## Fuori da questa consegna

Nessuna registrazione live, nessuna Story, nessun GPX personale pubblicato, nessuna rivendicazione attiva, nessuna modifica a schedule, importer o dati dell'Atlante. Il modello futuro è in [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md). Si riutilizzano componenti e schema in modo incrementale, senza duplicare la piattaforma.

