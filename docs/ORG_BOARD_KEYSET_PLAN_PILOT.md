# Cursore bacheca: correzione pilota non attiva
Base bacheca `7c29e068`, fixture `8b605ac`. La migrazione proposta sostituisce **solo** `cima_org_list_board_drafts`, senza indici, nuovi grant o modifiche applicate al DB reale. Il primo passo autorizza come prima account, organizzazione e incarico. Il cursore cerca una sola riga per PK, poi controlla che appartenga a quell'incarico/organizzazione e sia una bozza; cursore assente e cursore altrui mantengono lo stesso PT404. I rami prima pagina e pagine successive restano separati. La seconda usa il confronto strettamente minore sulla coppia (data, UUID) e restituisce sempre massimo 10 elementi nello stesso ordine.

Il comando nel [benchmark offline](ORG_OFFLINE_SCALE_BENCHMARK.md) confronta la RPC vera prima e dopo la migrazione, sugli stessi 10.000 account sintetici, con 125 bozze nell'incarico testato e 9.998 record estranei, incluse date identiche a cavallo di pagina. Il risultato completo sulle due versioni deve coincidere: 12 pagine da 10, una da 5, poi vuoto; cursori altrui/inesistenti indistinguibili e incarico altrui negato. Nessun input reale o accesso a servizi.

| Piano misurato (cache calda, PGlite / Pg17.5) | SQL prima | SQL candidato |
|---|---:|---:|
| Generico: buffer hit pagina 2 | 222 | 125 |
| Custom: buffer hit pagina 2 | 16 | 16 |

È un miglioramento parziale nel caso sbilanciato, non un vincolo imposto al planner: la ricerca per PK non deve più filtrare 124 bozze per validare il cursore, ma il planner può ancora preferire l'indice tentativi/ordinamento per la lista. Il confronto forza i due modi **solo nella sessione della fixture**; il candidato non modifica alcun parametro. I buffer di PGlite non sono tempi produttivi, concorrenza o capacità Supabase. Proposta separata dalla release #353, senza effetto sul pannello o Media.
