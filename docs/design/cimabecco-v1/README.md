# CimaBecco V1 — sistema di template e laboratori

**Decisione approvata il 1/12/2026:** il tema si chiama **CimaBecco V1**. Le vecchie demo erano state sviluppate con un nome provvisorio ormai dismesso. I vecchi nomi tecnici dentro i prototipi storici non sono API da mantenere.

## Stato
- **Approvato:** direzione grafica, tipografia editoriale monumentale, indici a shell unica, navigazione flottante sopra la mappa/foto, filtri nella colonna sinistra, 39/61 indici, 50/50 dossier organizzativi/profilo, mobile a un solo scroll.
- **Verificato nel laboratorio:** scelta di attività in hover/focus/tap, ripristino automatico della copertina al mouseleave, filtri e nav demo, layout Chromium alle larghezze 320/390/768/1024/1440. I dati e i tracciati della demo sono **illustrativi**.
- **Non verificato sul sito reale:** browser Safari/WebKit, mappe e rilievo Mapbox, feed reali CAI, dati delle palestre, funzionamento della futura app.
- **Non pubblicato:** questa cartella non deve essere collegata a sitemap/SEO, né usata per aggirare i gate G0/G1/G2.

## Laboratori statici (autonomi)
1. [Indice unico e dossier](labs/00-indice-dossier-design-kit.html): base del design kit, layout e gerarchie.
2. [Falesie, settori, vie e editor](labs/00-falesie-varianti.html): varianti della scheda più complessa.
3. [Ecosistema](labs/01-ecosistema.html): profilo, editing foto-topo, CAI, palestre, agenda, GPX, condivisione.
4. [Profili, CAI, palestre](labs/02-profili-cai-palestre.html): bilanciamento e contenuti organizzativi.
5. [Navigazione flottante](labs/03-nav-flottante.html): variante approvata, con il fix copertina→mappa→copertina.

Le cinque demo HTML sono versionate, consultabili senza backend e non importate nell'app. I PNG delle prove storiche non sono nel bundle di produzione. Le vecchie denominazioni possono rimanere *solo* nello storico della demo, mai nel marchio UI, nei nuovi componenti o nelle specifiche canoniche.

## Punti di riferimento (non sostituire)
- [Bibbia dei metadati](../../MODELLO_METADATI_E_LAYOUT.md).
- [Bibbia Community](../../COMMUNITY_PROFILI_E_SOCIAL.md).
- [Architettura](../../ARCHITECTURE.md).
- [Piano operativo V1](PIANO_OPERATIVO.md).
- [Contratto tecnico del tema](SPECIFICA_UI.md).

### Regola di architettura
Separare presentazione e dominio: `src/cimabecco-v1` contiene **solo shell, componenti puri, token e template**. Cataloghi, router, auth, MapLibre/Mapbox e API rimangono nei rispettivi moduli già esistenti. Non duplicare alcuna pipeline. Nessun contenuto privato in `public/`.


## Audit della PR precedente
- [Riconciliazione PR #251](RECONCILIAZIONE_PR251.md): differenze effettive e regole di integrazione selettiva.
