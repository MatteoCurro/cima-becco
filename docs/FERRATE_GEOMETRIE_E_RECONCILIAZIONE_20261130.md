# Ferrate: geometrie OSM reali e riconciliazione dei percorsi

**Decisione 30/11/2026.** Le 1.243 way OSM del censimento Geofabrik sono geometrie fisiche sorgenti, non 1.243 vie ferrate complete. Il feed VieFerrate G2 custodisce identità, testo e geoRole del punto, ma non collega ancora sourceWayIds alle schede; da qui l'assenza di molte tracce nelle pagine di dettaglio.

## Correzione immediata del frontend
- Il componente mappa comune visualizza facoltativamente le sole linee OSM originali entro ~1,5 km dal punto del dossier, ricavate da ogni segmento geometrico senza costruire connessioni arbitrarie. Sorgente georeferenziata: `public/data/atlas/ferrata-osm-geofabrik-italy-source-g0-v1.geojson` (ODbL © OpenStreetMap contributors).
- Le linee nei dintorni non hanno una relazione automatica `sameAs` col dossier: label esplicita, click sul way OSM, nessun pulsante GPX generato e nessun routing. Il layer è disponibile anche nei 17 dossier territoriali precedenti, senza cambiare il loro geoRole.
- Il file è caricato una sola volta per sessione di pagina; il sottinsieme vicino è calcolato con distanza punto-segmento ed è limitato a 18 way per prestazioni. Stato vuoto e fallimento del fetch sono gestiti senza falsi percorsi.

## Prossimo livello: traccia assegnata alla ferrata
1. Ricercare su indice OSM locale per `name`, `alt_name`, `ref`, relation e prossimità; verificare le way fisiche originali, non solo un centrotoponimo.
2. Per ogni ferrata accertare **stessa identità** mediante nome, fonte indipendente e posizione. Salvare identificativi delle way, URL, attributi, timestamp e ruolo `technical_section` oppure `approach`/`return` con validazione separata. Way senza nome richiedono relazione OSM certa o altra evidenza, non join per raggio.
3. Ricostruire solo la sequenza di way con ID nodali condivisi; mantenere `MultiLineString` per parti disconnesse, nessuna intersezione sintetica. Nessun way escursionistico viene promosso a tratto tecnico solo per appartenenza a un tour.
4. Recuperare GPX **originali** per l'itinerario integrale da gestori, SAT/CAI, APT o altre fonti con licenza verificata; conservare la traccia originale e distinguerla dalla geometria tecnica. Senza diritti di redistribuzione esporre il collegamento alla fonte, non ospitare la traccia.
5. QA prima del rendering come `traccia della ferrata`: sameAs verificato, topologia, GeoJSON valido, ruolo dei segmenti, provenienza e licenza, metadati di incertezza; poi `geometryReconciliation.status='matched'` con IDs persistenti e gate. Nessun dedup o GPX inventato.

Questo intervento mostra dati cartografici già disponibili senza dichiarare risolto il crosswalk delle 106 schede G2. Le schede editoriali restano valide anche senza una traccia assegnabile.
