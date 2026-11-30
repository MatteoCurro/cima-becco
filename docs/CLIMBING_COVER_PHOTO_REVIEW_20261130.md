# Cima Becco — revisione copertine falesie (30 novembre 2026)

## Distinguiere fotografie della parete da foto-topo

La foto *hero/cover* ritrae la falesia, la parete o una panoramica in cui sia chiaramente riconoscibile il luogo. **Non** contiene necessariamente una linea di arrampicata. La foto-topo è il supporto di precise annotazioni 2D su una specifica immagine e non va scambiata con una copertina.

La scheda dovrà dare precedenza a una copertina **verificata**, indipendentemente dal numero di linee fotografiche approvate. Quando non esiste una copertina verificata, il fallback astratto resta preferibile a una foto attribuita male.

## Inventario pilota reale

Workflow `climbing-photo-engine-pilot-v1.yml`, run `46404543864`:

- 60 falesie pilota, 505 punti falesie con coordinate nell'archivio G1;
- 213 candidate Wikimedia Commons + 82 Panoramax = 295 **fotografie candidate distinte**;
- 43/60 falesie con almeno una foto entro la finestra geografica del pilota;
- i conteggi di orientamento (47 compatibili, 47 incompatibili, 233 senza heading) riguardano **associazioni foto-falesia**, non singole foto univoche; il medesimo file può comparire per più luoghi limitrofi.

**Avvertenza sul rumore**: il raggio fino a 5 km utilizzato nella riconciliazione genera frequenti falsi positivi (persone, insetti, pannelli e paesaggi non rappresentativi). Un titolo simile, un geotag o un azimut coerente da soli non autorizzano la pubblicazione. Escludere automaticamente dalla priorità `orientation_conflict`; mantenere gli altri come candidati, non come confermati.

## Nuova procedura di revisione

1. Eseguire il workflow `Climbing oriented photo engine - G0 pilot (60 sites, no publishing)`, che non effettua commit sul catalogo.
2. Scaricare l'artifact `climbing-photo-engine-g0-pilot-60` e aprire `review.html` in un browser.
3. Per ciascuna falesia valutare visivamente il possibile abbinamento: «È la falesia», «Da scartare», «Non so». Lasciare note su settore, parete e punto di vista. Le foto Panoramax sono risolte tramite il link al singolo item STAC, con anteprima se disponibile.
4. Esportare `cimabecco-cover-review-g0.json` e conservare la revisione fuori da `public/` e da `dist/`.
5. **Secondo gate**: verificare licenza per *singola foto*, autore e attribuzione, corrispondenza geografica/visiva e fonte. Solo dopo si potrà produrre un manifest distinto `climbing-cover-photos-approved-v1.json` con crosswalk esplicito `siteId -> imageId`.
6. Un successivo intervento frontend userà il manifest delle *copertine* nelle hero e nell'indice, lasciando intatte le foto-topo, le vie, le coordinate e i permalink.

La valutazione visiva non equivale a verifica dei diritti, e l'export G0 non può essere collegato direttamente alla pubblicazione.

**Non modificare** `climbing-photo-topos-approved-v1.json`, `climbing-curated-public-v1.json` o la gerarchia G1 per questa revisione.
