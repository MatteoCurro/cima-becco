# Bacheca pubblica nelle schede Palestre

Componente frontend isolato `GymPublicBoard({gymId})`; non muta l'Atlante. Va montato nelle sezioni del dossier con il campo stabile `gym.id`, non lo slug. Distingue apertura della bacheca, indisponibilità e feed attivo senza contenuti. Usa il client a chiave pubblicabile e le policy di sola lettura della [bozza #271](https://github.com/MatteoCurro/cima-becco/pull/271): scope palestra, pubblicazione già avvenuta, massimo sei news e dodici corsi in programma con sessioni non concluse. Un corso annullato non presenta iscrizioni. I prezzi, quando presenti, sono quote del corso esterno, non tariffe della piattaforma. Non mostra fonti amministrative né inventa disponibilità o contenuti.

- Senza Supabase configurato o con schema mancante non simula un feed vuoto: mostra «Bacheca non ancora attiva per questa scheda».
- La visibilità dei soli pubblicati è garantita da RLS, non dai filtri frontend. Il browser non legge le tabelle private di accesso, moderazione o account. Non vengono caricati asset remoti.
- Per vedere contenuti reali serve un ambiente di prova con #271/registro applicati, una palestra presente e contenuti approvati per quella sede da un gestore verificato. Il mock del componente non è una pubblicazione d'esempio. Non riutilizzare testi/foto da terzi senza permesso.

Il workflow `test-gym-board-postgrest` fissa le migrazioni #271 a `9f4ce6b` e collauda il componente React non mockato, via client Supabase e PostgREST reale in CI. Il proxy locale riproduce solo il prefisso REST, non il gateway Auth Supabase. Fixture isolate: non applicarle a progetti veri.
