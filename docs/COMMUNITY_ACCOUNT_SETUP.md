# Cima Becco — Account e profili: stato e istruzioni operative

**Aggiornamento:** 28/11/2026 · **Database:** `cimabecco` (Supabase, progetto `xdzqxliaodmpwnbyjntd`, regione `eu-west-3`).  
**Stato:** schema reale installato e testato; SMTP confermato con invito reale, email verificata e password creata. Il singolo account invitato risulta **amministratore/proprietario** in `auth.users.raw_app_meta_data` (server-only). **Login beta esposto sul sito ai soli utenti già esistenti** con registrazione autonoma **nascosta nel frontend**. Rimangono test da completare: signup autonomo, reset password, preferiti multiutente, cancellazione di account secondario. Il flag UI non equivale a blocco delle API Auth.

## Eseguito e verificato

- Migrazioni applicate al solo progetto Cima Becco: **`20261128191846_cima_becco_community_identity_v1`** ([SQL](sql/community_identity_v1.sql)), **`20261128192712_cima_becco_saved_items_v1`** ([SQL](sql/community_saved_items_v1.sql)) e **`cima_becco_signup_handle_collision_v1`** ([SQL](sql/community_signup_collision_v1.sql)). L'ultima elimina il fallimento della registrazione per nickname già usati e assegna un nickname neutro, verificato da [smoke con due account](../tests/sql/community_signup_collision_rls_smoke.sql) con ROLLBACK.
- Tabelle `public.profiles`, `public.cima_public_profiles`, `public.cima_public_saved_routes` e **`public.saved_items`**; RLS attiva, policy/grant controllati, bucket `avatars` limitato per proprietario. `saved_items` permette la sincronizzazione privata dei preferiti; test SQL [per proprietario/anonimo](../tests/sql/community_saved_items_rls_smoke.sql) superato e sempre terminato con ROLLBACK. Account privato ≠ profilo opt-in ≠ percorso personale.
- Trigger `app_private.create_profile_for_new_user`, sincronizzazione handle pubblico e controllo nome: il valore inserito dal client viene sempre sostituito con l'handle dell'account verificato.
- **Test SQL RLS eseguito** sul database dedicato con [test ripetibile](../tests/sql/community_identity_rls_smoke.sql): due utenti fittizi, isolamento letture/scritture, nome non falsificabile, opt-in e revoca; **ROLLBACK** senza dati fittizi. Ora esiste un account reale confermato e invitato (proprietario); non cancellarlo durante QA.
- **Supabase Security Advisors:** nessun rilievo SQL/RLS relativo alle migrazioni e 4 tabelle con RLS. L'ultimo advisor segnala **Leaked Password Protection Disabled** (warning Auth; funzionalità Supabase disponibile sui piani Pro o superiori). Valutare il piano e applicare lunghezza/complessità adeguate; non presentare l'advisor come completamente verde.
- Edge Function `delete-account` **distribuita versione 1**, `verify_jwt=false` con validazione utente indipendente tramite `@supabase/server` `auth: 'user'`. Il client non può fornire un altro ID; la funzione autentica il token, rimuove avatar posseduti e usa l'admin SDK solo per eliminare l'utente verificato. Sorgente: [index.ts](../supabase/functions/delete-account/index.ts); configurazione: [config.toml](../supabase/config.toml). **Non è ancora stato eseguito un test di cancellazione con account reale**.
- Frontend: riuso `auth.ts`, `AuthModal.tsx`, `AccountPage.tsx`, `SettingsPage.tsx`; `PublicProfilePage` legge solo la proiezione opt-in, senza interrogare l'elenco account privati; flag `VITE_COMMUNITY_ACCOUNTS_ENABLED` separato da `SUPABASE_CONFIGURED`. Il login email/password funziona anche con Gmail; Google OAuth è **disattivato** fino a configurazione e collaudo del provider (flag distinto `VITE_COMMUNITY_GOOGLE_ENABLED`), indipendentemente dal Google Client ID di altre funzioni.
- CI separata in PR #75 con TypeScript/test/build, senza chiamare importatori, deploy Pages né frontend Story.

## Nickname e onboarding (28/11/2026)

Il generatore v2 usa sei famiglie coerenti di gergo boulder, falesia e alpinismo, oltre 4.300 combinazioni senza codici o suffissi alfanumerici; nessuna query di disponibilità ai profili privati. I nomi scelti manualmente non vengono mai cambiati automaticamente. In signup la proposta può essere editata; gli inviti senza nickname sono inizializzati dal trigger server di `community_witty_handles_v2.sql`, che riprova altre frasi complete nelle collisioni. Il profilo propone **Scegli il mio nome / Me lo tengo** soltanto agli account con handle suggerito, e il generatore in Impostazioni aggiorna solo la bozza finché l'utente non salva. Il flag pubblico signup resta OFF e la privacy è opt-in.

## SMTP transazionale — stato e registrazioni (aggiornamento 28/11/2026)

**Conferma email:** l'amministratore ha confermato di aver abilitato la relativa opzione in Supabase Auth e di aver impostato il Site URL `https://www.cimabecco.it`. Non confondere questa impostazione con la **consegna delle email**. Il servizio SMTP predefinito di Supabase è limitato ai membri autorizzati del team e attualmente a circa due messaggi/ora: **non adatto ad account pubblici**.

**Resend e SMTP confermati:** `mail.cimabecco.it` (EU `eu-west-1`), sending abilitato, receiving disabilitato, tracking aperture/clic disabilitato; tutti i record DKIM/SPF/MX/CNAME verificati. Il proprietario ha configurato Custom SMTP con credenziale dedicata **non salvata nel repo**. Verifica reale il 28/11/2026: email di invito consegnata (Resend `delivered`); Supabase registra `/invite` 200, `/verify` 303, login implicito, `/user` 200 e redirect a `https://www.cimabecco.it`. Un solo account invitato confermato e autenticato; trigger `profiles` creato correttamente. Non equiparare questa prova all'intero signup autonomo.

**DNS nella zona `cimabecco.it` (nomi relativi al dominio root, valore esatto restituito da Resend):**

| Tipo | Host DNS | Valore | Priorità |
| --- | --- | --- | --- |
| TXT (DKIM) | `resend._domainkey.mail` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCtf2c+Pep4smp+OceipHgiFuC0JEWAj4saHOk/nczjPI9janwhbVTAOZR8v/jtMH7GFH5JHkDAQ2VZKMe3JWFcdgceb6U85ZMKKANjrAqklgSUtuiRYsZC8ea4nhoOaTswMB5LPEcNOM10B/TqI+P+nzVsdqHI6oqKZKWqWZ0ndQIDAQAB` | — |
| MX (SPF feedback) | `send.mail` | `feedback-smtp.eu-west-1.amazonses.com` | 10 |
| TXT (SPF) | `send.mail` | `v=spf1 include:amazonses.com ~all` | — |
| CNAME | `rsend.mail` | `send.forge.rmta.net` | — |

Non cambiare record esistenti del sito `www` o apex. Nomi alternativi FQDN: `resend._domainkey.mail.cimabecco.it`, `send.mail.cimabecco.it`, `rsend.mail.cimabecco.it`. Se allo stesso nome esistono già record SPF/MX, verificarli e **non duplicare gli SPF**. TTL automatico; record DNS-only se il provider supporta proxy/CDN.

**Attivazione in un solo collaudo logico, non in settimane di micro-fasi:**
1. Configurare i quattro record DNS, ottenere `verified` in Resend. Controllare SPF/DKIM dalla dashboard Resend.
2. Installare l'integrazione nativa [Resend × Supabase](https://supabase.com/partners/catalog/resend) per il progetto `xdzqxliaodmpwnbyjntd` oppure configurare Supabase Auth **Custom SMTP** con `smtp.resend.com`, port `465`, username `resend`, password **API key Resend segreta**, sender `Cima Becco <no-reply@mail.cimabecco.it>`. Non creare né committare chiavi SMTP nel repo pubblico; non mettere SMTP user/password in `VITE_*`. Verificare che l'integrazione sia legata al progetto giusto, non agli altri prodotti.
3. Completare due test su caselle email effettivamente controllate: iscrizione con nickname, email di conferma, click e redirect alla home canonica, accesso email/password, recupero password, reset, profilo privato default, opt-in, cancellazione tramite Edge Function e verifica tabella `auth.users` / storage. Evitare iscrizioni su caselle di persone non autorizzate. Identificare i motivi degli eventuali bounce/rate limit nei log Auth e Resend.
4. La fase beta apre il **solo login** agli account verificati e invitati (`VITE_COMMUNITY_ACCOUNTS_ENABLED=true`, `VITE_COMMUNITY_PUBLIC_SIGNUP_ENABLED=false`); una volta superato il collaudo completo e predisposto antispam/rate limit server, si potrà attivare separatamente la signup. `VITE_COMMUNITY_ARCHIVE_ENABLED` e `VITE_COMMUNITY_GOOGLE_ENABLED` **restano false**. Per rollback della beta impostare `CIMABECCO_ACCOUNTS_ENABLED=false` nelle variabili Actions e ridistribuire. Le API Auth Supabase non sono bloccate dai flag Vite.

**Stato repository:** PR #72 (Bibbia Community) e PR #75 (identità Supabase) già integrate su main. Il frontend porta il login beta ON e la registrazione autonoma UI OFF; schema reale in 3 migrazioni, RLS testata, pubblicazione GPX community hard-OFF. Il flusso di invito deve offrire la scelta di password via `auth.updateUser` anche quando la sessione già esiste e l'hash del link è stato consumato, riconoscendo `invited_at` e memorizzando solo il completamento nell'account stesso (non è un campo di autorizzazione). Le azioni sui sentieri e gli importatori rimangono separate.

## Configurazioni necessarie prima dell'apertura (un'unica sessione)

1. **Auth → URL Configuration** nel dashboard [Supabase Cima Becco](https://supabase.com/dashboard/project/xdzqxliaodmpwnbyjntd/auth/url-configuration): `Site URL = https://www.cimabecco.it`; Redirect URLs almeno `https://www.cimabecco.it/**` e localhost solo se necessario a test. Verificare l'effettiva destinazione dei link email, non presumerla.
2. **Auth → Providers / Email**: conferma email attiva, template email controllati, rate limit anti-abuso e servizio SMTP adeguato al lancio. Google OAuth **opzionale** e da configurare separatamente; nessuna chiave segreta Google nel browser.
3. **Frontend GitHub Pages**: il workflow `deploy.yml` contiene già URL e **chiave pubblicabile** del progetto (non segreta, con override opzionale da repository vars); `VITE_COMMUNITY_ACCOUNTS_ENABLED=false` di default e `VITE_COMMUNITY_ARCHIVE_ENABLED=false` hard-off. Il codice separa le componenti legacy delle tabelle `routes`, `reviews`, `photos`, `reports` non ancora presenti, mantenendo i preferiti privati. Mai service_role o `sb_secret_` nel client. La PR #75 è già integrata su main; il collegamento Supabase è presente ma i form account sono nascosti finché il flag resta false.
4. **Test end-to-end con due veri account di collaudo** (non quelli temporanei SQL): signup, verifica email, login, reset password, cambi username, avatar, profilo privato di default, opt-in, pubblicazione/rimozione dei salvati e invalidazione delle viste, logout e **cancellazione reale attraverso Edge Function**. Ripetere su Safari/Chrome; controllare gli errori Auth e Storage. Test con API `anon`/JWT reali, non soltanto ruolo SQL simulato.
5. Il login beta per account già invitati è ora il default del deploy Pages (salvo Repository Variable `CIMABECCO_ACCOUNTS_ENABLED=false`). **La registrazione autonoma resta nascosta** tramite `VITE_COMMUNITY_PUBLIC_SIGNUP_ENABLED=false` hard-off; il server Supabase Auth accetta invece richieste secondo la propria configurazione, da mettere in sicurezza con limiti e antispam prima del lancio pubblico. Non confondere il test del proprietario con QA multiutente.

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

