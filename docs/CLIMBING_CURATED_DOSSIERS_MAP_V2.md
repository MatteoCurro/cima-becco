# Falesie G1: dossier, mappe e qualità dati (30/11/2026)

## Decisioni UI

- Pagine individuali falesia in /falesie/SLUG/ con layout DetailLayout condiviso 42/58.
- Pagina statica per ogni falesia verificata: HTTP 200 e noindex,follow. Nessuna G1 nella sitemap.
- Vie e settori aprono il documento esistente /falesie/?record=TOKEN_OPACO; nomi di provider (cragguide/OSM ecc.) assenti sia dai permalink sia dalla query. Gli identificativi di fonte restano solo nei dati.
- Testo con numero vie e settori, roccia documentata, lunghezza media del campione realmente disponibile, paesi vicini e cime G2; distanze esclusivamente in linea d'aria.
- Istogramma e filtro per gradi francesi di arrampicata sportiva; gradi di altre scale non convertiti. Tutte le vie rimangono nell'elenco, anche senza grado.
- Filtro ai settori e alle vie: se un settore non contiene vie compatibili viene nascosto dal filtro; nel default compaiono anche i settori vuoti.
- Righe con pill colorata del grado e icone SVG monocromatiche (lunghezza, spit dichiarati, tiri).
- Mappa MapLibre esistente, satellitare di default con tooltip nome/grado/settore e hover via dalla riga della lista.
- Solo per punti via individuali con coordinate proprie comprovate, involucro organico colorato per settore; contorni illustrativi non confini della parete.

## Quality gate e vincoli

- Il manifest pubblico G1 attuale non include punti delle singole vie: non rappresentare coordinate copiate dal settore o dalla falesia come attacchi.
- Il validatore permette un punto via soltanto con metodo source_own_route_point, role route_source_point_not_verified_start e coordinateSourceKey uguale all'ID della via; la posizione resta un punto di fonte, non attacco verificato.
- Non alteriamo importatori nazionali, cataloghi G0 in staging né promuoviamo schede G1 a G2.
- Rinvii consigliati e numero spit dichiarato sono due concetti diversi; nessuna conversione implicita.
- Verificare e2e: link diretti dopo refresh, settore annidato, mobile 320/375/390/768, hover mappa, filtri, assenza di falsi punti e rispetto del noindex.

## Rettifica 30/11/2026
- Sospesa automazione oraria nazionale falesie dopo censimento dello snapshot; il release manager resta attivo per il solo consolidamento di release esistenti.
- G1 main verificato: 505 falesie, 2.549 settori, 19.834 vie. Manifest pubblico non conserva coordinate vie (tutte 19.834 prive di punto individuale), mentre G0 OSM fonte conserva una classe di 3.197 vie documentali con coordinate OSM, non equivalenti per ID a G1. Crosswalk solo su identità e parent verificati; mai unire per sola prossimità.
- Slug di tutte le falesie: nome normalizzato + impronta stabile opaca di 16 cifre esadecimali; vietato inserire marchi o nomi di fonte nell'URL. Anche link query via/settore usano token opachi.
