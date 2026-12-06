# Primo audit nazionale di topologia OSM · 6 dicembre

Staging G0: non un import, una pagina pubblica o un controllo di percorribilità. Archivio Italia del 29 novembre, non i tile pubblici correnti. L’asset compresso è stato verificato con SHA-256 `1fd026b0675ce1217245f104a4ea28dcad9cd4b4f9c08587227e5801de549ab9` prima dell’audit.

Comando (`build/` privato e un output nuovo):
```sh
python3 scripts/audit_trail_national_relation_triage_v1.py italy.sqlite build/triage.json
```

| Esito tecnico (prima causa, categorie mutuamente esclusive) | Relazioni escursionistiche | Relazioni ferrata |
| --- | ---: | ---: |
| `continuous_path_candidate` | 28201 | 22 |
| `continuous_loop_candidate` | 828 | 0 |
| `missing_way_geometry` | 323 | 0 |
| `explicit_way_roles` | 917 | 5 |
| `branched` | 1635 | 2 |
| `nested_relation` | 446 | 0 |
| `connected_unordered` | 1195 | 2 |
| `repeated_ways` | 960 | 0 |
| `disconnected` | 1187 | 3 |
| `repeated_edges` | 5 | 0 |
| `no_ways` | 36 | 0 |
| Totale | **35.733** | **34** |

Tempo di sola elaborazione misurato: **25.32 s**, esclusi download, decompressione e verifica hash. **29.029** relazioni escursionistiche sono candidate topologicamente continue nell’ordine previsto (**28.201** lineari; **828** con topologia chiusa, non anelli editoriali confermati); **6.704** richiedono un criterio diverso o restano in attesa. Le 34 sono solo le relazioni con quella categoria primaria nel file, non il totale delle ferrate italiane. Non inferire da questi conteggi percorsi pubblicabili, unici, aperti o accessi.

Verifica mirata: 11 asserzioni su ordinamento, way rovesciata, anello, rami, buchi, ordine rotto, archi/way ripetuti, geometria assente, ruolo ed annidamento; un fixture SQLite in sola lettura. Nessuna assegnazione automatica della categoria pubblica.

**Prossimi riscontri:** unire la classificazione agli ID del [report territoriale](OSM_TRAIL_REGIONAL_COVERAGE_G0_V1.md), senza sommare le relazioni che valicano confini, e incrociare gli ID con le schede già live per individuare eccezioni ad alto impatto. Poi usare un campione di itinerari documentati per il primo lotto di nomi/GPX, conservando URL e nomi ufficiali. Questo primo output è nazionale aggregato, non ancora per regione.

## Incrocio esatto con l’indice pubblico

Snapshot effettivamente servito dal dominio: `2026-12-06T12:02:54Z` (SHA-256 del manifest `3644378f3d047f4c03fb43b2a0a7a3a981878ee5014d7676dddd6ac2db40bdf9`); controllo prima e dopo la lettura. Letti tutti i **235 file**, nessuno saltato; **41.718 slug univoci e 41.718 ID di relazione**, esattamente il totale atteso. Chiave: ID numerico concorde tra slug OSM e URL `openstreetmap.org/relation/<id>`; zero join per nome o posizione.

| Esito | Righe |
| --- | ---: |
| Match esatto con lo snapshot Geofabrik 29/11 | **22.968** |
| Di cui candidati continui (20.002 lineari, 655 topologia chiusa) | **20.657** |
| Altri match, da separare prima di cambiare schede | **2.311** |
| Assenti dallo snapshot G0 del 29/11 usato per l’audit | **18.750** |

Gli assenti **non sono tracce sbagliate né da eliminare**: indicano solo un limite del confronto fra i due snapshot e vanno riconciliati con una fonte più adatta prima di agire. I 20.657 non autorizzano una promozione in massa: la continuità del grafo non certifica origine, destinazione, percorso ufficiale o stato sul terreno. Prossimo passo: tabella territoriale e selezione del primo lotto con fonte indipendente, titoli e URL preservati. Nessun aggiornamento al dominio.
