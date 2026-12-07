# Cima Becco — coinvolgimento e gamification, fase successiva

## Decisione di rilascio
Non introdurre punti, classifiche, premi o migrazioni nello stesso deploy della riorganizzazione CMS/profili. L'obiettivo è rendere utile il prodotto e testare prima privacy, contributi e revoche. Il progetto non premia il rischio, la velocità, le difficoltà tecniche, l'attività con maltempo, le uscite consecutive o i volumi di upload. Nessuna donazione attribuisce punti o privilegi.

## Tre filoni
- **Il mio Becco / passaporto:** diario privato, collezioni personali di sentieri, ferrate, cime, rifugi, falesie; progressi per area su insiemi editoriali stabili, non su tutti i record di un importatore. Completamenti dichiarati dall'utente, non certificati. Esempi: Primo Becco (prima attività), Merenderos (prime esplorazioni), Giro di casa (diversi luoghi nello stesso territorio), Passaporto delle Dolomiti (raccolta curatoriale).
- **Custodi dell'Atlante:** contributi approvati e utili, distinti dal diario. Occhio di Lince (correzione approvata), Paparazzo di Quota (foto approvate su schede diverse), Cartografo (topo revisionato), Custode dei Bivacchi (informazioni/foto verificabili). Dedup per entità e autore, nessuna ricompensa per duplicati, proposte respinte o cancellate. Missioni su lacune informative reali, non incentivi a recarsi in luoghi chiusi/pericolosi. Revoca con audit; i badge non sono certificati professionali.
- **Scoperta senza classifiche competitive:** collezioni a tema, missione del mese facoltativa, schede di zona da completare con informazioni utili. Recap personalizzato delle attività con opt-in, nessuna notifica automatica senza consenso; nessuna graduatoria globale per grado, metri, velocità o quota. Sfide di esplorazione flessibili e non legate a una scadenza pericolosa.

## Modello futuro
Registro versionato di definizioni delle missioni, eventi idempotenti server-side a partire da dati esistenti, progressi computati per account e visibilità scelta separatamente per badge e attività. Una singola chiave (utente, regola/versione, evento sorgente) impedisce doppio conteggio; ricalcolo dopo revoca. Badge cosmetici, nessun accesso amministrativo associato. Percorsi salvati, GPX importati, attività registrate e contributi accettati restano classi distinte. Mai pubblicare coordinate private, dati identificativi, o aggregati che rivelano l'attività privata. Non inferire verifiche da foto o spunte.

## Ordine
1. Upload foto e moderazione protetta, come COMMUNITY_PHOTO_CONTRIBUTIONS.md; pilota con quota e revoca. GPX #432 e recapiti #416 restano candidati separati OFF.
2. Passaporto e piccoli obiettivi privati calcolati da completamenti reali esistenti, nessuna nuova pubblicazione di dati.
3. Riconoscimenti per contributi approvati e missioni legate a lacune reali.
4. Eventuale condivisione opt-in, collezioni curatoriate, notifiche controllate e test anti-abuso.
