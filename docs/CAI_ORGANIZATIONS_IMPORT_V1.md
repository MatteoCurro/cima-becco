# CAI — importatore organizzazioni territoriali v1 (G0)

**Ambito:** solo sezioni e sottosezioni CAI come organizzazioni, non rifugi, impianti, gestori presunti o persone. Vincoli: [Bibbia canonica §34](MODELLO_METADATI_E_LAYOUT.md), [Piano importatori](PIANO_IMPORTATORI.md), [AGENTS](../AGENTS.md).

## Stato e fonte

- Adapter Python 3.12 standard library: **scripts/import_cai_organizations_v1.py**.
- Registry esplicito: **scripts/cai_organization_known_codes_v1.json**. Unico seed verificato: **tipo=sezione, codice=9220008** ([API CAI Padova](https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&tipo=sezione)), già testata come campione nella Bibbia il 28/11/2026. Non estrapolare codici consecutivi.
- La [directory CAI](https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/) è una fonte candidata; **non è dimostrata** un'enumerazione affidabile di sezioni + sottosezioni né la gerarchia fra loro. I risultati mostrati dalla pagina non equivalgono a un catalogo nazionale importato.
- Identità stabile interna: **org:cai:tipo:codice**; sottotipo verificato dalla intestazione del JSON; slug assente fino a G1.
- Dati istituzionali selezionati: sede legale (senza coordinate presunte), email/PEC/telefono, sito, regione dichiarata, fondazione. Per ogni fatto: sourceId, URL, timestamp, metodo e confidenza. CF/PIVA, nomi di dirigenti, liste di soci, numeri degli iscritti privi di annualità e orari non datati non sono conservati come valori nel raw minimizzato; questi ultimi due danno luogo a motivi di revisione.
- Proprietà dei rifugi, gestione sentieri, localizzazione della sede fisica e appartenenza di una sottosezione non vengono mai inferite dal nome, dalla provincia o dalla vicinanza.

## Comandi

Da root repository:

~~~bash
python -m unittest discover -s tests -p 'test_import_cai_organizations_v1.py' -v
python scripts/import_cai_organizations_v1.py --pilot --dry-run --probe-directory --output build/cai-organizations-g0-v1
~~~

Il pilot accetta soltanto l'ID CAI di Padova. Per ulteriori codici ufficialmente verificati usare **--registry path.json --limit N --dry-run**, con prova specifica per ogni coppia tipo+codice, mai enumerazione indovinata. Con **--snapshot path.json** si può simulare un run completamente offline; il JSON deve avere retrievedAt esplicito e records indicizzati per sourceKey CAI. **--previous path/normalized.json** confronta il batch precedente senza cancellare scomparsi (orphanCandidate). **--publish** è un gate intenzionalmente bloccato: questa fase non ha ancora identità G1/G2 o approvazioni di riuso su scala.

## Output, QA e workflow

Scrive **esclusivamente in build/cai-organizations-g0-v1/** (escluso da Git):

| File | Contenuto |
| --- | --- |
| raw/records.json | SHA256 della risposta, URL finale, HTTP, ETag, Last-Modified, timestamp e soli campi minimizzati |
| normalized.json | entità organization CAI, facts documentati e G0/non indicizzabili |
| review.json | rifiuti e campi da verificare (gerarchia, identità, iscritti/orari) |
| report.json | sourceCount, parsedCount, uniqueSourceKeys, new, updated, unchanged, duplicate, missing, rejected, conflict, orphanCandidate, durata, errori e projectionDigest |

Il digest comparativo esclude i timestamp di recupero e prova l'idempotenza dei **valori**; il report resta datato e quindi non è byte-identico tra run. Un errore HTTP, una struttura JSON inattesa o una collisione fermano la promozione, mantenendo immutato il catalogo pubblico.

Il workflow [.github/workflows/pilot-cai-organizations-g0-v1.yml](../.github/workflows/pilot-cai-organizations-g0-v1.yml) esegue test offline e un pilot live a **un solo codice**, su pull request o avvio manuale, con permessi read-only. Conserva artifacts 14 giorni, **senza cron, senza push e senza pagine SEO**.

## Evidenza CI e API REST nazionale (29 novembre 2026)

[GitHub Actions #46225256329](https://github.com/MatteoCurro/cima-becco/actions/runs/46225256329) ha superato i **20 test offline** e il pilot API CAI reale Padova (1/1 parsedCount, 0 errori, 0 schede SEO).

Il probe REST v2 `scripts/probe_cai_rest_v1.py` ha richiesto quattro rotte ufficialmente registrate nell'indice `https://www.cai.it/wp-json/`: `sections-list-simple`, `sections-list`, `sections-detail-simple/9220008` e `sections/9220008/sub-sections-list`. **Tutte rispondono HTTP 403 dal runner pubblico.** La presenza delle rotte non dimostra accessibilità o copertura. Non usare questi endpoint per il batch nazionale e non aggirare il rifiuto. La directory web è client-rendered e non prova un feed nazionale per codici. Occorre un export/servizio ufficiale consultabile con condizioni d'uso chiare.

Il file di audit contiene solo struttura/count/hash e ID campione, non liste nominative, recapiti personali o raw nazionali.

## Gate necessari prima del rilascio

1. Verificare un metodo di enumerazione ufficiale di sezioni e sottosezioni, codici e parentela, oppure ottenere un feed/export dal CAI. La sonda HTML individua solo riferimenti espliciti candidati e non li importa automaticamente.
2. Audit di almeno dieci identità eterogenee per fonte, parentela e sedi corroborate; confermare condizioni di riuso su scala.
3. Modulo di revisione G1/G2 e crosswalk delle relazioni tipizzate alle strutture **solo con prova**. Usare il DetailLayout unico, la mappa esistente, crediti centralizzati /fonti-e-crediti/, slug parlanti e permalink stabili.
4. Test end-to-end di SEO, idempotenza, regressioni e pubblicazione GitHub Pages. Solo dopo abilitare eventualmente schedule settimanale CAI con commit idempotente e rollback.
5. Mantenere separati importatori FASI/palestre, eventi e claim della Community.

**Copertura attuale dichiarata: 1 seed verificato, 0 sottosezioni riconciliate, 0 schede indicizzate. Non è un censimento nazionale.**
