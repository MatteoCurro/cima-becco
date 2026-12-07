# Miniature indice Palestre · staging non attivo

Prova iniziale: cinque copertine reali ridotte a 560 px WebP q76, da 581.578 a 136.714 byte (−76,5%). I byte non rappresentano il primo caricamento. L'elenco usa già lazy loading, ma oggi usa gli originali.

Il piano riusa i convalidatori del catalogo e l'identità delle foto locali, senza eseguire il generatore SQL. Il renderer richiede Python con Pillow e crea **solo** una nuova cartella di staging (non in `public`), senza rete e senza toccare originali o licenze. Le foto che non si possono ridurre in modo utile conservano l'originale. Le miniature si collegano in un passo successivo **solo dopo** la scelta della foto già moderata da `selectPresentedGymPhotos`; nessuna promozione, aggiunta all'editor o modifica della galleria.

```sh
node scripts/plan_gym_index_thumbs_v1.mjs >/tmp/cb-gym-photo-plan.json
python scripts/stage_gym_index_thumbs_v1.py --plan /tmp/cb-gym-photo-plan.json --public public --out /tmp/cb-gym-thumb-stage
```

Per l'integrazione successiva: misurare tutte le foto locali, misurare limite dell'artefatto Pages, controllare casi mobile/DPR e le sei esclusioni editoriali. Una miniatura mancante usa l'originale della medesima foto consentita. Non cambiare workflow o URL pubblici in questa bozza.
