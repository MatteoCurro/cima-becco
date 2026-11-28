# Cima Becco — Avvio account e privacy (handoff per AI developer)

**Data:** 28 novembre 2026. **Stato:** foundation su branch, **NON in produzione**.  
**Fonte di verità:** [Bibbia canonica](MODELLO_METADATI_E_LAYOUT.md) per dati/ID e [Bibbia Community](COMMUNITY_PROFILI_E_SOCIAL.md) per privacy, claim e ruoli.

## Che cosa è già presente e cosa è stato predisposto

Il frontend HillGPX riusato da Cima Becco include già \`auth.ts\`, \`AuthModal.tsx\`, \`AccountPage.tsx\`, \`SettingsPage.tsx\`, \`PublicProfileSettings.tsx\`, \`PublicProfilePage.tsx\` e il client Supabase in \`api.ts\`. Non duplicare il loro sistema di sessione o i componenti.

Questa prima implementazione:
- aggiunge il **blueprint SQL** [community_identity_v1.sql](sql/community_identity_v1.sql) con \`profiles\`, \`cima_public_profiles\`, \`cima_public_saved_routes\` e bucket avatar;
- **RLS privata di default**: \`profiles\` leggibile solo dal proprietario, pagina pubblica legge solo \`cima_public_profiles\` opt-in, percorsi salvati pubblici solo con \`is_public && show_saved_routes\`;
- crea profilo al signup con trigger Auth, senza usare \`user_metadata\` come autorizzazione e con nome pubblico sincronizzato al vero handle;
- elimina dalla pagina profilo pubblico le letture dirette di \`profiles\` e \`cima_public_route_owners\` (non dimostrata nel DB dedicato): **nessuna enumerazione di account privati**;
- separa la presenza di URL/chiave Supabase dal **flag di rilascio** \`VITE_COMMUNITY_ACCOUNTS_ENABLED=true\`; in assenza di flag il dialog mostra chiaramente che l'iscrizione non è ancora disponibile;
- include test frontend su privacy e stato di apertura; non tocca gli importatori.

### Stato del database al momento di questa modifica

Nel collegamento Supabase dell'utente sono stati trovati soltanto due progetti dedicati al trasporto di Venezia (uno produzione, uno inattivo). **Non esiste un progetto Cima Becco identificabile fra quelli collegati** e non abbiamo creato un progetto né eseguito SQL. Non prendere URL/chiavi dai progetti esistenti.

## Attivazione completa — una sessione tecnica, senza micro-fasi

1. **Progetto dedicato:** creare/collegare un nuovo progetto Supabase di Cima Becco dopo verifica del costo/quotas (non riusare altri database). Impostare Site URL \`https://www.cimabecco.it\`, allowlist \`https://www.cimabecco.it/**\` e URL di preview strettamente necessari. Email verification attiva, rate limit/CAPTCHA adeguati, SMTP verificato per invii reali. Per Google OAuth configurare IdP e client solo quando necessari.
2. **Schema:** creare migrazione attraverso CLI **\`supabase migration new community_identity_v1\`**, copiando e revisionando l'SQL di questa cartella, poi usare ambiente locale o dedicato con test RLS prima di applicarla al progetto. Non eseguire SQL come file «già migrato»: non è stato eseguito. I nuovi progetti Supabase dal 2026 possono non esporre tabelle alla Data API automaticamente: usare grant e configurazione espliciti, oltre a RLS.
3. **Test reali con due account di prova:** user A e user B, account anon. Verificare che \`profiles\` sia solo-owner, che ciascuno possa aggiornare solo il proprio handle/avatar, che due username uguali (ignorando maiuscole) siano impediti, che B non possa leggere/alterare dati A, che la pagina \`#profilo/:handle\` sia vuota fino a opt-in e che la disattivazione ritiri immediatamente il contenuto. Verificare insert/upsert, update e delete di \`cima_public_saved_routes\` con opt-in e opt-out; avatar solo nella cartella dell'owner. Non limitarsi a test con utente \`postgres\`/service_role (bypass RLS).
4. **Gestire le operazioni account legacy che richiedono backend:** \`auth.ts\` utilizza anche \`delete_user\`, gestione avatar storage, \`fetchMyRoutes\`, \`delete_community_route\` e \`edit_community_route\`. Questo blueprint copre **solo il nucleo profili**, non i percorsi né la cancellazione completa. Prima dell'apertura reale: implementare un endpoint server-side sicuro per eliminazione account con pulizia storage/sessioni e verifica recente di autenticazione; non usare un RPC pubblico SECURITY DEFINER senza revisione; fare UI graceful in assenza di tabelle delle route. Non dichiarare «account pronti» finché il ciclo iscrizione→conferma→accesso→profilo→logout→cancellazione non passa test reali.
5. **Build GitHub Pages e flag:** la build \`.github/workflows/deploy.yml\` non passa ancora \`VITE_SUPABASE_URL\` e \`VITE_SUPABASE_KEY\`. Solo dopo test e revisione aggiungere variabili di repository (non credenziali service_role) alle env del passo Vite build, e \`VITE_COMMUNITY_ACCOUNTS_ENABLED=true\` **come ultima operazione**. Non compromettere GitHub Actions degli importatori né spostare repo.
6. **Verifica post-deploy:** signup con conferma email, OAuth se disponibile, logout, password reset, una pagina privata da browser anonimo, aggiornamento nickname, avatar, profilo opt-in e disattivazione, cancellazione. Monitoraggio errori, disabilitazione del flag come kill switch, nessuna modifica ai dati statici dell'Atlante.

**Decisione chiave:** le registrazioni restano chiuse finché non sono rispettati TUTTI questi criteri, anche se un frontend mostra un form di signup.

## Test SQL / RLS da preparare nell'ambiente dedicato

| Attore | Lettura \`profiles\` | Lettura \`cima_public_profiles\` | Scrittura |
| --- | --- | --- | --- |
| Anonimo | nessun profilo | solo opt-in | nessuna |
| Utente A | soltanto A | A e tutti gli opt-in | solo righe proprie |
| Utente B | soltanto B | B e tutti gli opt-in | solo righe proprie |
| Moderatore (futuro) | privilegi di backend separati | secondo scope | mai elevazione da user_metadata |

Casi avversari obbligatori: tentativo di impostare \`user_id\` altrui in upsert, impostare \`display_name\` come nome di un altro utente, leggere percorsi salvati con \`is_public=false\`, cambiare path avatar con prefisso ID altrui, fare richieste dirette REST con publishable key e JWT non autorizzato, sessione scaduta, doppio nickname case-insensitive, URL handle percent-encoded non valido.

**Privacy:** la pubblicazione del profilo non equivale a rendere pubblici percorsi, attività, contatti, email o tracciati privati. Gli avatar caricati nel bucket \`avatars\` sono asset pubblici raggiungibili tramite URL: l'utente deve esserne informato; per media sensibili usare storage privato in seguito. Nessun dato personale o email in \`public/data\`/GitHub. La cancellazione deve revocare con celerità API/vista, e la retention dei file deve essere documentata.

## Scope escluso da questo primo passaggio

Nessun importer CAI/FASI o sentieristico, nessuna claim di rifugio/palestra/persona, nessuna attivazione della community pubblica, nessun GPX personale salvato su server, nessuna Story, pagamento o donazione. Le strutture future sono definite nella Bibbia Community; l'autenticazione è la dipendenza condivisa, non un motivo per creare tutte le tabelle immediatamente.
