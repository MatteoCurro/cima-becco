import caiTrailRelease from '../../data/osm2cai/public-release-v1.json';
import { StatisticsPreferencesButton } from './StatisticsConsent';
import { useEffect, useMemo, useState } from 'react';
import { AtlasShell } from '../cimabecco-v1/AtlasShell';
import { V1Brand, V1FloatingNavigation } from '../cimabecco-v1/V1Navigation';
import { usePageTitle } from '../lib/pageTitle';
import { ContactForm } from './ContactForm';
import { CONTACT_EMAIL } from '../lib/contribute';

export type InfoPageId = 'privacy' | 'terms' | 'community' | 'data' | 'contact';
const TABS: { id: InfoPageId; label: string }[] = [
  { id: 'community', label: 'Il progetto' },
  { id: 'data', label: 'Fonti e crediti' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'terms', label: 'Contributi' },
  { id: 'contact', label: 'Contatti' },
];

type CreditPhoto = {
  kind:string; slug:string; name:string; entityUrl:string; sourceUrl:string|null;
  author:string; licence:string; mediaUrl:string|null; licenceUrl?:string|null; changes?:string|null; caption?:string;
  photoTitle?:string; editorialPhoto?:boolean;
};
type TextCredit = {kind:string;slug:string;name:string;entityUrl:string;sourceUrl:string;
  author:string;licence:string;sourceId:string;sourceUpdatedAt:string|null};
type CentralCredits = {
  schemaVersion:string;generatedAt:string;photoCredits:CreditPhoto[];textCredits?:TextCredit[];
  counts:{total:number;textTotal?:number};
};

function PhotoCredits() {
  const [data,setData]=useState<CentralCredits|null>(null);
  const [query,setQuery]=useState('');
  const [visible,setVisible]=useState(36);
  useEffect(()=>{
    let active=true;
    void fetch(import.meta.env.BASE_URL+'data/atlas/credits-v1.json')
      .then(r=>r.ok?r.json():null).then(result=>{if(active&&result?.schemaVersion==='1.0')setData(result);})
      .catch(()=>undefined);
    return ()=>{active=false};
  },[]);
  const matches=useMemo(()=>{
    const value=query.trim().toLocaleLowerCase('it');
    return (data?.photoCredits||[]).filter(p=>!value||
      [p.name,p.author,p.licence,p.kind,p.photoTitle??''].some(f=>f.toLocaleLowerCase('it').includes(value)));
  },[data,query]);
  const texts=(data?.textCredits||[]).filter(t=>!query.trim()||
    [t.name,t.author,t.licence].some(v=>v.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))));
  return <section aria-labelledby="cb-credits-photos-title">
    <h2 id="cb-credits-photos-title">Attribuzioni fotografiche</h2>
    <p>Autore, licenza e pagina originale rimangono associati a ogni immagine. Qui sono raccolte le attribuzioni delle immagini effettivamente pubblicate, non nelle schede individuali.</p>
    {data ? <>
      <p><strong>{data.counts.total.toLocaleString('it-IT')}</strong> attribuzioni registrate · {data.generatedAt}</p>
      <label htmlFor="cb-credits-search">Cerca per luogo, autore o licenza</label>
      <input id="cb-credits-search" type="search" value={query}
        onChange={event=>{setQuery(event.target.value);setVisible(36);}}
        placeholder="Nome, autore, CC BY…" className="cbv1-info__search"/>
      <ul>{matches.slice(0,visible).map((p,i)=><li key={p.kind+p.slug+p.sourceUrl+i}>
        <a href={p.entityUrl}>{p.name}</a>{p.photoTitle&&' · '+p.photoTitle} · {p.author} · {p.licenceUrl?<a href={p.licenceUrl} target="_blank" rel="noopener noreferrer">{p.licence}</a>:p.licence}{p.caption&&" · "+p.caption}{p.changes&&" · "+p.changes}
        {p.editorialPhoto&&p.mediaUrl&&<> {' '}<a href={p.mediaUrl}>Foto pubblicata</a></>}
        {p.sourceUrl?<> {' '}<a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">Originale</a></>:p.editorialPhoto?' · Fonte originale non registrata':null}
      </li>)}</ul>
      {!matches.length&&!texts.length&&<p>Nessuna attribuzione corrisponde alla ricerca.</p>}
      {texts.length>0&&<><h3>Testi e approfondimenti</h3>
        <p>Gli estratti di Wikipedia sono contenuti riutilizzati con licenza CC BY-SA, non testi originali di Cima Becco. Gli autori e le licenze restano identificati per singola scheda.</p>
        <ul>{texts.slice(0,visible).map((t,i)=><li key={t.sourceId+t.slug+i}>
          <a href={t.entityUrl}>{t.name}</a> · {t.author} · {t.licence}
          {!t.sourceUrl.includes('wikipedia.org')&&<> {' '}<a href={t.sourceUrl} target="_blank" rel="noopener noreferrer">Voce originale</a></>}
        </li>)}</ul>
      </>}
      {matches.length>visible&&<button type="button" onClick={()=>setVisible(n=>n+48)}>
        Mostra altre {Math.min(48,matches.length-visible)} attribuzioni
      </button>}
    </> : <p>Il registro dettagliato delle fotografie sarà disponibile con il prossimo aggiornamento dei dati. Le informazioni di provenienza rimangono comunque nei record originali.</p>}
  </section>;
}

function DataSources() {
  return <>
    <h1>Fonti e crediti</h1>
    <p className="cbv1-info__lead">Dietro ogni sentiero ci sono cartografi, volontari, escursionisti e tanti dati aperti. Qui trovi le fonti usate da Cima Becco, senza trasformare la mappa in una pagina di note a piè di pagina.</p>
    <h2>Sentieri e geografia</h2>
    <p>Le tracce escursionistiche importate automaticamente provengono da <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> e dai suoi contributori, con licenza <a href="https://opendatacommons.org/licenses/odbl/" target="_blank" rel="noopener noreferrer">ODbL 1.0</a>. Le schede mantengono il collegamento alla relazione di provenienza. Geometrie, classificazioni e quote possono essere incomplete o obsolete.</p>
    {caiTrailRelease.enabled?<p>Il catalogo Sentieri confronta le relazioni escursionistiche con il repertorio <a href="https://infomont.cai.it/" target="_blank" rel="noopener noreferrer">© Club Alpino Italiano / INFOMONT</a> e <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>, con licenza <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL 1.0</a>. <a href="/data/cai-trail-scope-v1.json">Elenco delle identità CAI usate nel confronto</a>. Un riscontro non certifica l’accesso, l’apertura o la percorribilità attuale. I tratti legacy non riscontrati non compaiono nell’indice.</p>:null}
    <p>Rifugi, località, fonti e fontanelle sono registrati su <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, con identificativi puntuali, metadata OSM e collegamenti alle tracce per prossimità geografica. Una fonte marcata potabile nei dati OSM non costituisce una certificazione dell’acqua; la disponibilità stagionale può cambiare.</p>
    <p>Toponimi e cime sono arricchiti da <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">GeoNames</a> (CC BY 4.0), <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">Wikidata</a> e, quando presente, Wikipedia. I collegamenti alle versioni originali dei testi riutilizzati sono raccolti nel registro dei crediti.</p>
    <h2>Ferrate e sentieri attrezzati</h2>
    <p>Le relazioni informative sono rielaborazioni di fatti documentati da <a href="https://www.vieferrate.it/" target="_blank" rel="noopener noreferrer">VieFerrate.it</a>, <a href="https://www.valgardena.it/" target="_blank" rel="noopener noreferrer">Val Gardena</a> e <a href="https://www.visittrentino.info/" target="_blank" rel="noopener noreferrer">VisitTrentino</a>. Le tracce cartografiche documentate provengono dalla <a href="https://geodati.gov.it/geoportale/visualizzazione-metadati/scheda-metadati?metadataid=p_TN%3Af3547bc8-bf1e-4731-85d2-2084d1f4ba07" target="_blank" rel="noopener noreferrer">Provincia autonoma di Trento · Tracciati alpini</a>, <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">CC0 1.0</a>. Non attestano l’apertura o la percorribilità attuale.</p>
    <h2>Comuni e documentazione istituzionale</h2>
    <p>L’anagrafe comunale, i codici e le gerarchie territoriali provengono da <a href="https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/" target="_blank" rel="noopener noreferrer">ISTAT</a>; i titolari delle cariche sono riportati dal <a href="https://dait.interno.gov.it/" target="_blank" rel="noopener noreferrer">Ministero dell’Interno / DAIT</a> con data di estrazione. Il sindaco non è un attributo automatico di frazioni e borghi. I testi territoriali, quando presenti, sono estratti attribuiti di Wikipedia CC BY-SA 4.0 collegati a una specifica identità Wikidata P635: non sono contenuti originali né descrizioni inventate.</p>
    <h2>Mappe, quote e immagini</h2>
    <p>La carta topografica predefinita è <a href="https://github.com/sletuffe/OpenTopoMap" target="_blank" rel="noopener noreferrer">OpenTopoMap-R</a>, distribuita come servizio tile da <a href="https://openmaps.fr/tile-usage-policy.html" target="_blank" rel="noopener noreferrer">openmaps.fr</a>. Le isoipse e la simbologia sono importanti per valutare i sentieri; per sostenere il servizio è possibile <a href="https://openmaps.fr/donate" target="_blank" rel="noopener noreferrer">fare una donazione</a>. I tile provengono da un servizio gratuito per piccoli progetti non commerciali, con limiti d’uso e disponibilità senza garanzie.</p>
    <p>La vista satellitare utilizza <a href="https://www.arcgis.com/home/item.html?id=50c23e4987a44de4ab163e1baeab4a46" target="_blank" rel="noopener noreferrer">Esri World Imagery</a> e i relativi fornitori. Prima di un impiego commerciale o su larga scala è necessario verificare i diritti di utilizzo del servizio e le attribuzioni specifiche. <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> resta il livello cartografico di ripiego. Le quote possono utilizzare <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">AWS Terrain Tiles</a> e sono stime non certificate.</p>
    <p>Le fotografie di rifugi e località sono collegate soltanto quando OSM o Wikidata identificano una specifica immagine <a href="https://commons.wikimedia.org" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>. Ogni foto conserva nome autore, tipo di licenza e pagina sorgente. La presenza della foto non equivale a verifica delle condizioni odierne del luogo.</p>
    <p>Le previsioni attuali, pioggia, neve e vento derivano da <a href="https://open-meteo.com/en/docs" target="_blank" rel="noopener noreferrer">Open-Meteo</a>; le medie stagionali sono ricalcolate dal modello storico giornaliero 2021–2025 e non rappresentano normali climatiche trentennali. Meteo e temperature in quota sono indicativi: per condizioni locali, pericolo valanghe e allerte consultare i bollettini ufficiali.</p>
    <h2>Palestre</h2>
    <p>Per le posizioni dei civici utilizziamo <a href="https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/">ANNCSU (Agenzia delle Entrate / Istat)</a>, licenza <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Le fotografie e i loghi autorizzati sono elencati nel registro.</p>
    <h2>Software</h2>
    <p>Cima Becco riutilizza codice del progetto open source <a href="https://github.com/StarlightsJourney/HillGPX" target="_blank" rel="noopener noreferrer">HillGPX</a>, distribuito con licenza MIT, mantenendone gli avvisi di copyright. <a href="https://github.com/MatteoCurro/cima-becco/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Leggi la licenza e gli avvisi originali.</a></p>
    <h2>Cataloghi CAI di rifugi, bivacchi e ricoveri</h2>
    <p>Le informazioni di <a href="https://rifugi.cai.it/" target="_blank" rel="noopener noreferrer">Unico Rifugi CAI</a> includono rifugi custoditi e incustoditi, bivacchi, capanne sociali e punti d'appoggio. Sono normalizzate per ID della struttura, con la tipologia originale e i singoli campi archiviati insieme alla loro provenienza. La classificazione amministrativa non conferma l'apertura corrente; acqua segnalata non certifica potabilità. I media CAI conservano autore e URL di provenienza.</p>
    <p>Per il territorio trentino utilizziamo inoltre il riferimento all'<a href="https://www.sat.tn.it/elenco-bivacchi/" target="_blank" rel="noopener noreferrer">elenco dei bivacchi SAT</a> e all'<a href="https://www.provincia.tn.it/News/Approfondimenti/Bivacchi" target="_blank" rel="noopener noreferrer">elenco provinciale</a> come fonti ufficiali da riconciliare con coordinate e identità delle strutture, senza deduzioni automatiche dalla sola somiglianza del nome.</p>
    <section id="sicurezza" className="cbv1-info__anchor" aria-labelledby="sicurezza-titolo">
      <h2 id="sicurezza-titolo">Sicurezza in montagna</h2>
      <p>Tracce, mappe, quote, tempi e gradi sono informazioni di orientamento: non certificano la percorribilità attuale. Prima di partire verifica condizioni, accessi, chiusure, meteo, bollettini ufficiali e attrezzatura adatta al percorso.</p>
      <p>I riferimenti cartografici delle ferrate non sono necessariamente gli attacchi, e i singoli tratti non garantiscono continuità. I punti acqua cartografati non certificano disponibilità o potabilità. Le vie tecniche richiedono preparazione e protezioni adeguate.</p>
    </section>
    <PhotoCredits />
  </>;
}
function Community() {
  return <>
    <h1>Cima Becco</h1>
    <p className="cbv1-info__lead">Ogni cima, un nuovo percorso. Un atlante escursionistico italiano per trovare una gita, capire dove porta un sentiero e portarsi a casa una traccia GPX.</p>
    <h2>Cosa c'è già</h2>
    <p>Una mappa delle cime e dei sentieri, un atlante dedicato a rifugi e borghi con mappe, punti acqua e meteo, un pianificatore di itinerari e un primo cruscotto di statistiche del browser. Le raccolte geografiche vengono aggiornate automaticamente a lotti.</p>
    <h2>Cosa stiamo migliorando</h2>
    <p>Descrizioni comprensibili, dislivelli affidabili, collegamenti ai rifugi, fotografie verificate e informazioni CAI/SAT. I tag scherzosi danno carattere al progetto, ma non sostituiscono mai la classificazione tecnica del sentiero.</p>
    <p>Il progetto è in fase sperimentale. La presenza di una traccia non garantisce che un passaggio sia accessibile o sicuro.</p>
  </>;
}
function Privacy() {
  return <>
    <h1>Privacy</h1>
    <p className="cbv1-info__lead">Il catalogo di Cima Becco è consultabile anche senza account.</p>
    <p>Il sito statico è distribuito attraverso GitHub Pages. Il browser contatta anche fornitori esterni per mappe, quote, immagini, previsioni Open-Meteo e caratteri, che ricevono i dati tecnici necessari alla connessione. I preferiti possono essere salvati nel browser.</p>
    <p>La pagina Statistiche del laboratorio mostra eventi di uso conservati soltanto nel browser tramite localStorage. Non è un conteggio dei visitatori complessivi e non comunica al sito uno storico dei tuoi spostamenti.</p>
    <h2>Cookie e statistiche facoltative</h2>
    <p>Se il servizio è abilitato e acconsenti, Google Tag Manager carica Google Analytics per misurare le visite alle pagine pubbliche dell’Atlante. La scelta è salvata nel browser. Prima di accettare, e se rifiuti, il sito non carica questi tag di misurazione. Non attiviamo tag pubblicitari né inviamo ricerche, dati dell’account o eventi della community a Google Analytics.</p>
    <p>Google può ricevere dati tecnici legati alla connessione e al dispositivo e usare identificatori statistici di prima parte, come i cookie <code>_ga</code> e <code>_ga_*</code>. Puoi rifiutare o revocare il consenso senza limitazioni alla navigazione: il sito interrompe questa misurazione e rimuove i cookie Google Analytics del sito accessibili al browser. La revoca non annulla i dati già inviati.</p>
    <p><StatisticsPreferencesButton /> <a href="https://policies.google.com/technologies/partner-sites?hl=it" target="_blank" rel="noopener noreferrer">Come Google tratta i dati dei siti partner</a>.</p>
    <h2>Account Cima Becco</h2>
    <p>Gli account facoltativi sono gestiti dal progetto Supabase dedicato a Cima Becco (infrastruttura in regione UE, Parigi). Quando abiliteremo le iscrizioni, Supabase tratterà l'indirizzo email e le credenziali di autenticazione; Cima Becco conserverà un identificativo tecnico, un nickname e le preferenze del profilo. Le password non vengono conservate in chiaro dal sito.</p>
    <p>Il nickname, la biografia, l'immagine profilo e i preferiti non diventano pubblici automaticamente: il profilo e l'elenco dei percorsi condivisi richiedono scelte esplicite e indipendenti. Le preferenze personali e i percorsi salvati nell'account restano protetti da regole di accesso per proprietario. Il file GPX importato localmente non viene pubblicato dal semplice fatto di possedere un account.</p>
    <p>L'accesso tramite account è ancora in preparazione; il sito resta consultabile senza iscrizione. Quando sarà attivo, sarà possibile disattivare la visibilità del profilo, esportare l'elenco dei salvati e richiedere la cancellazione tramite le impostazioni dell'account. Un'eventuale immagine avatar caricata sarà un file accessibile tramite URL pubblico: non inserire fotografie sensibili o con informazioni personali nell'immagine.</p>
    <p>La sessione di accesso viene conservata dal browser per permettere di restare autenticati; dati privati degli account e prove di rivendicazione delle schede non sono distribuiti nel repository GitHub pubblico. Le foto e tracce esportate volontariamente verso piattaforme esterne restano soggette anche alle informative di quei servizi.</p>
    <p>Per dettagli o richieste puoi usare la pagina <a href="#contact">Contatti</a>.</p>
  </>;
}
function Terms() {
  return <>
    <h1>Contributi</h1>
    <p className="cbv1-info__lead">GPX, fotografie e segnalazioni possono provenire da fonti diverse: ciò che è pubblicamente accessibile non è automaticamente riutilizzabile senza condizioni.</p>
    <p>Le tracce OSM sono soggette alla licenza ODbL. I contenuti condivisi dalle persone mantengono le condizioni e le attribuzioni dichiarate dai rispettivi autori. Per le fotografie rispettiamo la licenza specifica del file.</p>
    <p>Una traccia può contenere errori: la valutazione delle condizioni e dell'attrezzatura necessaria spetta a chi percorre l'itinerario.</p>
  </>;
}
function Contact() {
  return <>
    <h1>Contatti e correzioni</h1>
    <p className="cbv1-info__lead">Hai trovato una cima sbagliata, un'immagine fuori luogo o un sentiero da rivedere? Puoi segnalarlo.</p>
    {CONTACT_EMAIL && <p>Scrivici a <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>}
    <ContactForm />
  </>;
}

const INFO_STAGE: Record<InfoPageId,{kicker:string;title:string;copy:string}> = {
  community:{kicker:'CIMA BECCO',title:'Un atlante da usare.',copy:'Dati leggibili, mappe al centro e contributi revisionati.'},
  data:{kicker:'METODO',title:'Fonti, in un solo punto.',copy:'Le attribuzioni restano qui. Le schede restano pulite.'},
  privacy:{kicker:'PRIVACY',title:'Pubblico solo per scelta.',copy:'L’Atlante è aperto; profilo e contenuti personali no.'},
  terms:{kicker:'CONTRIBUTI',title:'Ogni modifica ha una storia.',copy:'Proposte versionate, fonti conservate e pubblicazione revisionata.'},
  contact:{kicker:'CONTATTI',title:'Segnala. Correggi. Costruisci.',copy:'Un canale unico per errori, immagini e nuove schede.'},
};

export function InfoPage({ page }: { page: InfoPageId }) {
  useEffect(() => {
    const safetySection = page === 'data' && new URLSearchParams(location.search).get('sezione') === 'sicurezza';
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.cbv1-info-shell .cbv1-rail__scroll')?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
      if (safetySection) document.getElementById('sicurezza')?.scrollIntoView();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [page]);
  usePageTitle(TABS.find((tab) => tab.id === page)?.label ?? 'Informazioni');
  const stage=INFO_STAGE[page];
  return <AtlasShell layout="balanced" expandStage={false}
    className="cbv1-info-shell" brand={<V1Brand/>}
    floatingNavigation={<V1FloatingNavigation/>}
    railLabel="Informazioni Cima Becco" stageLabel={stage.title}
    railHeading={<nav className="cbv1-info__tabs" aria-label="Informazioni Cima Becco">
      {TABS.map(tab=><a key={tab.id}
        href={tab.id==='data'?'/fonti-e-crediti/':`/#${tab.id}`}
        aria-current={tab.id===page?'page':undefined}>{tab.label}</a>)}
    </nav>}
    stage={<div className="cbv1-info__stage">
      <span>{stage.kicker}</span><strong>{stage.title}</strong><p>{stage.copy}</p>
    </div>}>
    <article className="cbv1-info">
      {page === 'data' ? <DataSources /> : page === 'community' ? <Community /> : page === 'privacy' ? <Privacy /> : page === 'terms' ? <Terms /> : <Contact />}
    </article>
  </AtlasShell>;
}
