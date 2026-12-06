# Ultimo gate del pilota Abruzzo: identità e continuità

6 dicembre 2026. Due relazioni di escursionismo già incluse nel pacchetto regionale del 29 novembre, non nuove importazioni o schede. Il riscontro documentale e quello topologico sono controlli distinti.

| Identità documentale | Relazione OSM al controllo | Celle / way | Archi esatti pacchetto ↔ OSM (per way) | Grafo a ID nodo | Lunghezza geometrica |
| --- | --- | --- | --- | --- | --- |
| [Sentiero Italia CAI P11](https://sentieroitalia.cai.it/track/si-p11/), Rifugio Duca degli Abruzzi → Pietracamela, 13,0 km dichiarati. | [7424361](https://www.openstreetmap.org/relation/7424361), v23; ref SI, operatore CAI Sez. di Teramo. | 2 / 47 | 1.040 / 1.040 | 1 componente, 1.041 nodi, 2 estremi, 0 ramificazioni | 13,058 km |
| [Tappa 3 del Cammino del Gran Sasso](https://camminodelgransasso.it/faq/), Rocca Calascio → Santo Stefano di Sessanio. | [17247273](https://www.openstreetmap.org/relation/17247273), v11; ref CGS3, nome e operatore coerenti. | 1 / 22 | 360 / 360 | 1 componente, 361 nodi, 2 estremi, 0 ramificazioni | 5,089 km |

Nessuna way con ID aggiunto o mancante nelle due relazioni rispetto al pacchetto. La P11 è un abbinamento per operatore, territorio, estremi di località e lunghezza, non per un ref P11 esplicito nella relazione. Non si verifica qui la parità con il file GPX CAI, che non è stato importato. Gli estremi del grafo non vengono trasformati in accessi confermati; non viene verificata l'attuale percorribilità. Rete G0 soltanto; nessun routing, canonical o sitemap.

## Riproduzione

Usare il pacchetto privato Abruzzo da [build documentata](OSM_TRAIL_ABRUZZO_CELL_PACKAGE_G0_V1.md) e le risposte `/full` dell'API OSM. Il primo host API non ha risposto entro il limite; lettura riuscita tramite lo stesso endpoint su www.openstreetmap.org. L'XML pubblico può avanzare di versione. La prova abbina ogni arco esatto alla propria way e a una singola coppia di ID nodo. Il test di controllo include coordinate coincidenti con ID distinti: un componente geometrico, due componenti topologiche. Riusato il modello del grafo esistente, non si interpolano raccordi.

```sh
for rel in 7424361 17247273; do
  curl -fsSL "https://www.openstreetmap.org/api/0.6/relation/$rel/full" -o "$rel.xml"
  python scripts/audit_trail_region_relation_identity_v1.py abr13 "$rel.xml" "$rel"
done
python -m unittest discover -s tests -p 'test_audit_trail_region_relation_identity_v1.py' -v
```

Digest XML al controllo: 7424361 `fbbd621a777571df39785726f0deed69d9594141b04ef4817864df42f1ceb066`; 17247273 `3688b6af2ce78b95d17e4c641eef7c035cba2a10dafc07e4502bb9ec82363c68`. © OpenStreetMap contributors (ODbL), confini statistici Istat CC BY 4.0 come da documentazione del pacchetto. Due test specifici verdi. Questo chiude il campione operativo, non la copertura nazionale o la revisione editoriale dei sentieri.
