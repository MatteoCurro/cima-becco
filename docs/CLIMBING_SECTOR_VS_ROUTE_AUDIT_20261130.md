# Audit di classificazione G1: falesia / settore / via — 30 novembre 2026

## Oggetto e provenienza

Audit eseguito con [Action #46366304276](https://github.com/MatteoCurro/cima-becco/actions/runs/46366304276), **success**, su manifest G1 `main` a 4.172 record e quindici snapshot source-only originali: pilota Rocca Pendice, shard nazionali 0–13/96. Sono state verificate tutte le 419 schede di settore contro la gerarchia originale, senza rilanciare crawling e **senza mutare un solo record pubblico**.

**Limitazione strutturale:** il parser corrente attribuisce `sector`/ `subsector` in base alla profondità URL della pagina `crag.guide`; questa è una convenzione ragionevole ma non è una prova autonoma del tipo di entità. Un elemento che ha 0 vie visibili non va convertito automaticamente in una via. Anche `sourceReportedRoutes=N` è un conteggio di vie del settore, **non** prova che il settore stesso sia una via. Per riclassificare servono evidenza tecnica individuale e identificatore route UUID originale.

## Risultato verificato

| Segnale | Conteggio |
| --- | ---: |
| Falesie G1 | 81 |
| Settori G1 | 419 |
| Vie G1 | 3.672 |
| Settori con almeno una scheda figlia approvata | 294 |
| Settori senza figli G1 | **125** |
| Tra i 125, righe di vie lette ma nessuna via approvata | **86** |
| Tra i 125, numero vie dichiarato ma nessuna riga letta | **22** |
| Tra i 125, nessuna evidenza di vie dichiarata/estratta | **17** |
| Settori con attributi propri di una via (lunghezza/spit/tiri/grado/UUID) | **0** |
| Settori senza sorgente tracciabile | **0** |
| Settore e una propria via con **identico nome** | **32** |
| Nomi duplicati di due vie nello **stesso** settore, UUID diversi | **4 coppie** |
| Riclassificazioni automatiche | **0** |
| Bozze pubblicate dall'audit | **0** |

**Conclusione:** nessuna delle 419 schede ha al momento evidenza tecnica diretta sufficiente per affermare "questo settore è sicuramente una via". Tuttavia 125/419 settori sono privi di figli G1 e la qualità dei dati è incompleta per 108: è un problema di catalogazione delle vie dentro il settore, NON una correzione di `kind` dimostrata.

### I segnali che richiedono recupero dei dati, non riclassificazione

1. **86** settori presentano righe route nella fonte ma zero vie approvate: l'importatore salva le osservazioni provvisorie, spesso per UUID mancante. Recuperare UUID + genitore da dati consentiti, riconciliare senza duplicati; non trasformare il nome del settore in una via sintetica.
2. **22** settori dichiarano vie ma il parser non estrae le righe: priorità di adattamento ai template HTML; esempi **Falesia di Bagnasco** (100 vie dichiarate), **Settore A** di Crepe de Oucera Bassi (42), e varie sottopareti della **Pietra di Bismantova**. Numeri dichiarati dalla fonte, non conteggi certificati del catalogo.
3. **17** settori senza una via rilevata né conteggi dichiarati: verificare il tipo entità e mantenere *segnalazione di QA*, senza cancellazione o riclassificazione automatica.
4. **32** casi in cui settore e singola via hanno lo stesso nome: **tutti hanno più di una via nel settore** nel manifest esaminato (es. *Kundalini* a Rocca Pendice, *Lavagne nere*, *Verbum* a Pietra di Bismantova). Questo non prova una duplicazione; non cancellare la via con UUID originale.
5. **4 coppie** di omonimi in *Badolo / Altissimo* (**Masotti, Franca, Zuffa, Anna**) con UUID distinti: riportate nella fonte, nomi non utilizzabili da soli come chiave di deduplica. La [fonte originale](https://crag.guide/crags/badolo/altissimo) mostra due *Masotti*, due *Zuffa* e due *Anna*.

## Policy d'identità vincolante per i lotti successivi

```text
Pagina figlia crag.guide
  ├─ Ha UUID originale di via + metadati individuali + parent fonte coerente?
  │    └─ Classificare route con ID originale, non sector;
  │       se possibile preservare alias della vecchia pagina/slug
  ├─ Ha più route figlie con UUID veri?
  │    └─ Settore, indipendentemente da nome omonimo di una via
  ├─ Ha N route dichiarate ma 0 approvate?
  │    └─ Settore sorgente, recupero vie mancanti, NON rinominare in via
  └─ Né prova settore né prova via?
       └─ Review privata, NON promuovere come route senza identità
```

**Blocco hard-fail proposto:** se un'entità nominalmente `sector` presenta `lengthReportedM`, `boltsCountReported`, `pitchesReported`, `gradeReported` o `sourceRouteUuid` *individuali a sé stessa*, il publisher non può promuoverla automaticamente come settore; richiede revisione e identificazione come via prima della release. Al contrario, `sourceReportedRoutes`/conteggio aggregato non è indizio sufficiente.

## Integrazione tecnica

- `scripts/audit_climbing_sector_route_ontology_v1.py`: audit deterministico, nessuna riscrittura e report con ID di sole schede già pubbliche.
- `tests/test_audit_climbing_sector_route_ontology_v1.py`: casi sintetici di settore vuoto ma con vie fonte, gradi/metri propri da riclassificare, parent incoerenti, duplicati omonimi.
- `.github/workflows/audit-climbing-sector-route-ontology-v1.yml`: verifica `main` e snapshot originali con CI; pubblica artifact **solo con numeri aggregati**, non ragioni/private details.

L'audit non ha accesso al contenuto dei singoli template HTML non presente nello snapshot: per correggere le 22 pagine senza righe dovrà essere sviluppato un parser complementare. Testare in locale prima di import su nuovi shard.

Nessuna modifica al manifest fino a evidenza sufficiente. Non dichiarare nuovi settori "vie", non creare record o coordinate sintetiche. Non inserire dati privati di revisione in `public/` o `dist/`.
