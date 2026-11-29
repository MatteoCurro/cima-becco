import { useEffect, useMemo, useState } from 'react';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type { FerrataDossier, FerrataTourMetric } from '../lib/ferrataRelease';
import { ferrataHref, loadFerrataDossiers } from '../lib/ferrataRelease';
import { SiteHeader, SiteFooter } from './SiteChrome';
import { DetailFacts, DetailLayout, DetailMetrics, DetailSectionHeading } from './DetailPrimitives';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import { MapContextLabel } from './MapContextLabel';
import { usePageTitle } from '../lib/pageTitle';
import '../alpineAtlas.css';
import '../alpineExplore.css';
import '../locationProfile.css';
import './ferrataPage.css';

const EMPTY_PLACES: AlpinePlace[]=[];
const viewSlug=()=>{
  const base=import.meta.env.BASE_URL;
  const path=window.location.pathname.startsWith(base)
    ?window.location.pathname.slice(base.length).split('/').filter(Boolean):[];
  return path.length===2&&path[0]==='ferrate'&&/^[a-z0-9-]+$/.test(path[1])?path[1]:null;
};
const formatted=(value:number,maximumFractionDigits=0)=>
  value.toLocaleString('it-IT',{maximumFractionDigits});
const tourValue=(f:FerrataDossier,key:FerrataTourMetric)=>Number(f.reportedWholeTour[key].value);
const tours=(f:FerrataDossier)=>[
  {label:'Giro completo · km',value:formatted(tourValue(f,'distanceKm'),1)},
  {label:'Giro completo · durata',value:Math.floor(tourValue(f,'durationMin')/60)+' h '+String(tourValue(f,'durationMin')%60).padStart(2,'0')+' min'},
  {label:'Giro completo · salita',value:formatted(tourValue(f,'gainM'))+' m'},
  {label:'Difficoltà tecnica · fonte',value:f.technicalDifficulty.originalValue},
];
function ironico(f:FerrataDossier){
  const gain=tourValue(f,'gainM');
  const distance=tourValue(f,'distanceKm');
  const original=f.technicalDifficulty.originalValue;
  const maxGrade=original.split('/').at(-1)||original;
  const highEffort=gain>=1000||distance>=14;
  if(highEffort)return {
    label:maxGrade>='C'?'IL VUOTO TI FA CIAO':'GAMBE IN SCIOPERO',
    reason:'Impegno fisico elevato del giro completo: grado originale '+original+' e lunghezza restano dimensioni distinte.',
  };
  if(maxGrade>='C')return {
    label:maxGrade>='D'?'IL VUOTO TI FA CIAO':'AVAMBRACCI IN LEASING',
    reason:'Grado tecnico originale '+original+' nella scala di fonte, senza conversione né stima da GPS.',
  };
  if(maxGrade==='B')return {
    label:'NON FARE IL FENOMENO',
    reason:'Grado tecnico originale '+original+': non significa ferrata priva di esposizione o rischi.',
  };
  return {
    label:'MUOVI QUELLE GAMBE',
    reason:'Grado tecnico originale '+original+': valutare anche cammino, dislivello e rientro.',
  };
}
function ferrataSource(f:FerrataDossier){return f.sources[0];}
function nameOfRole(role:string){
  return ({
    approach_area:'Area di avvicinamento',
    source_named_support_place:'Rifugio / punto citato dalla fonte',
    source_named_waypoint:'Riferimento nel percorso',
    route_area:'Area della ferrata',
    summit_area:'Area sommitale',
    return_area:'Area di rientro',
  } as Record<string,string>)[role]||'Luogo citato dalla fonte';
}
function FerrataDetail({entry}:{entry:FerrataDossier}){
  const point=entry.geo.point;
  const mood=ironico(entry);
  const source=ferrataSource(entry);
  return <div className="cb-explore-page">
    <SiteHeader sticky/>
    <main className="cb-explore-detail-shell">
      <DetailLayout backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate"
        sidebarLabel={'Riferimento geografico ufficiale · '+entry.name}
        className="cb-ferrata-profile"
        sidebar={<section className="cb-location-side-map" aria-label="Mappa del riferimento della scheda ufficiale">
          <MapContextLabel kicker="PUNTO DI FONTE · NON ATTACCO" title={entry.name}/>
          <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo"
            selectedPoint={{lat:point.lat,lng:point.lng,name:entry.name,icon:'⚑'}}
            height="100%" caption={'Riferimento geografico della scheda '+entry.name}/>
          <p className="cb-location-muted-note cb-ferrata-map-warning">
            Questo punto proviene dalla scheda dell'intero itinerario: non identifica l'attacco,
            l'uscita o una linea di ferrata. Nessuna connessione pedonale è calcolata da questa posizione.
          </p>
        </section>}>
        <header className="cb-location-hero">
          <div className="cb-location-hero-copy">
            <span className="cb-atlas-kind">VIA FERRATA · DOSSIER INFORMATIVO G2</span>
            <h1>{entry.name}</h1>
            <p className="cb-location-lead">{entry.shortSummary}</p>
            <p className="cb-location-muted-note">{entry.locationLabel}</p>
            <DetailMetrics items={tours(entry)} label="Metriche e grado riportati dall'ente"/>
            <div className="cb-ferrata-ironic" aria-label="Soprannome ironico, non difficoltà ufficiale">
              <strong>{mood.label}</strong><p>{mood.reason}</p>
            </div>
            <div className="cb-location-actions">
              <a className="cb-location-action-primary" href={source.url} target="_blank"
                rel="noopener noreferrer">CONSULTA LA SCHEDA UFFICIALE ↗</a>
            </div>
          </div>
        </header>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="01 / LA FERRATA" title="Caratteristiche e contesto"/>
          <p>{entry.description}</p>
          <DetailFacts rows={[
            {label:'Grado tecnico ferrata · originale',value:entry.technicalDifficulty.originalValue+' · '+entry.technicalDifficulty.sourceLabel},
            ...(entry.technicalDifficulty.sourceGradeVerbatim!==entry.technicalDifficulty.originalValue
              ?[{label:'Altra classificazione della fonte',value:entry.technicalDifficulty.sourceGradeVerbatim.split(' ').at(-1)+' · scala distinta'}]:[]),
            {label:'Scala dichiarata',value:entry.technicalDifficulty.originalScale},
            {label:'Distanza dell’intero giro',value:formatted(tourValue(entry,'distanceKm'),1)+' km (non sviluppo tecnico)'},
            {label:'Salita e discesa dell’intero giro',value:formatted(tourValue(entry,'gainM'))+' m / '+formatted(tourValue(entry,'lossM'))+' m'},
            {label:'Quote del giro · fonte',value:formatted(tourValue(entry,'lowestM'))+'–'+formatted(tourValue(entry,'highestM'))+' m'},
            {label:'Sviluppo del cavo / tratto tecnico',value:'Non rilevato separatamente'},
            {label:'Attacco e uscita esatti',value:'Non georeferenziati in modo autonomo'},
            {label:'Controllo dei dati descrittivi',value:entry.checkedAt},
          ]}/>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="02 / AVVICINAMENTO" title="Come si raggiunge la zona della ferrata"/>
          <p>{entry.approachDescription}</p>
          <p className="cb-location-muted-note">Descrizione editoriale verificata nella fonte; non è un percorso di routing né sostituisce la cartografia escursionistica aggiornata.</p>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="03 / RIENTRO" title="Discesa e alternative documentate"/>
          <p>{entry.returnDescription}</p>
          <p className="cb-location-muted-note">Non è disponibile una geometria autonoma verificata per concatenare avvicinamento, ferrata e rientro.</p>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="04 / TERRITORIO" title="Rifugi e luoghi citati nella guida"/>
          <ul className="cb-ferrata-places">{entry.sourceNamedPlaces.map(place=>
            <li key={place.name}><strong>{place.name}</strong><span>{nameOfRole(place.role)}</span></li>)}</ul>
          <p className="cb-location-muted-note">Luoghi nominati dalla fonte del percorso: non sono collegamenti verificati alle schede dell'Atlante, né garanzie di accessibilità, apertura o pernottamento.</p>
          {entry.documentedAlternativeTours.length>0&&
            <div className="cb-ferrata-alternative-tours">
              <h3>Altri giri documentati della stessa ferrata</h3>
              <p>Le schede qui riportate descrivono <strong>percorsi di accesso differenti alla stessa via</strong>, non altre ferrate o tracce automaticamente equivalenti.</p>
              {entry.documentedAlternativeTours.map(t=>
                <p key={t.sourceTourId}><a href={t.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Consulta il giro alternativo ufficiale {t.sourceTourId} ↗</a></p>)}
            </div>}
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="05 / SICUREZZA" title="Prima di metterti in marcia"/>
          <p>{entry.planning}</p>
          <p className="cb-ferrata-critical"><strong>CONDIZIONI DA VERIFICARE.</strong> Il dossier non certifica apertura, integrità di cavi e ancoraggi, presenza di neve, percorribilità o disponibilità degli impianti. Consulta la fonte e le comunicazioni locali aggiornate, usa equipaggiamento da ferrata adeguato alle competenze e valuta l'aiuto di una guida alpina.</p>
          <p>Fonte descrittiva e metrica: <a href={source.url} target="_blank" rel="noopener noreferrer">{source.provider}</a>. Per attribuzioni e provenienza consulta <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.</p>
        </section>
      </DetailLayout>
    </main>
    <SiteFooter/>
  </div>;
}
export function FerrataPage(){
  const [entries,setEntries]=useState<FerrataDossier[]>([]);
  const [pending,setPending]=useState(true);
  const [error,setError]=useState(false);
  const [query,setQuery]=useState('');
  const [grade,setGrade]=useState('');
  const slug=viewSlug();
  const selected=entries.find(x=>x.slug===slug);
  usePageTitle(selected?selected.name+' · Ferrate | Cima Becco':'Vie ferrate documentate | Cima Becco');
  useEffect(()=>{
    let active=true;
    void loadFerrataDossiers().then(rows=>{if(active)setEntries(rows);})
      .catch(()=>{if(active)setError(true);})
      .finally(()=>{if(active)setPending(false);});
    return ()=>{active=false;};
  },[]);
  const availableGrades=useMemo(()=>[...new Set(entries.map(e=>e.technicalDifficulty.originalValue))].sort((a,b)=>a.localeCompare(b)),[entries]);
  const matches=useMemo(()=>entries.filter(e=>
    (!grade||e.technicalDifficulty.originalValue===grade) &&
    (!query.trim()||[e.name,e.locationLabel,e.shortSummary,...e.aliases.map(a=>a.value)]
      .some(t=>t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))
  ),[entries,query,grade]);
  const points=useMemo(()=>matches.map(e=>({
    slug:e.slug,name:e.name,lat:e.geo.point.lat,lng:e.geo.point.lng,subtype:'ferrata_tour_reference_point',
  })),[matches]);
  if(slug&&selected)return <FerrataDetail entry={selected}/>;
  if(slug)return <div className="cb-explore-page"><SiteHeader sticky/><main className="cb-explore-detail-shell">
    <div className="cb-explore-no-data"><h1>{pending?'Caricamento ferrata…':'Scheda non disponibile'}</h1>
      <a href={import.meta.env.BASE_URL+'ferrate/'}>Consulta le ferrate documentate</a>
    </div></main><SiteFooter/></div>;
  return <div className="cb-explore-page cb-ferrata-list">
    <SiteHeader sticky/>
    <main className="cb-ferrata-catalogue">
      <div className="cb-ferrata-catalogue-head">
        <span className="cb-atlas-kind">ATLANTE · VIE FERRATE</span>
        <h1>FERRATE.</h1>
        <p>Solo schede con una fonte identificata, un grado nella scala originale e indicazioni specifiche di accesso e rientro. Le tracce OSM candidate rimangono separate e non creano itinerari certificati.</p>
      </div>
      <div className="cb-ferrata-filters">
        <label>Cerca ferrata <input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Nome, zona, rifugio…"/></label>
        <label>Grado nella scala della fonte
          <select value={grade} onChange={event=>setGrade(event.target.value)}>
            <option value="">Tutti i gradi</option>
            {availableGrades.map(value=><option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {error&&<p role="alert">L'archivio delle ferrate non è al momento disponibile. Nessuna scheda non verificata è stata sostituita con dati presunti.</p>}
      {pending?<p>Caricamento delle schede documentate…</p>:<p className="cb-location-muted-note">{matches.length} schede informative G2 · la scala tecnica resta quella della fonte, senza conversioni automatiche.</p>}
      <div className="cb-ferrata-catalogue-body">
        <ul className="cb-ferrata-results">{matches.map(item=><li key={item.id}>
          <a href={ferrataHref(item.slug)}>
            <span className="cb-ferrata-grade">{item.technicalDifficulty.originalValue}</span>
            <span><strong>{item.name}</strong><small>{item.locationLabel}</small>
              <span>{formatted(tourValue(item,'distanceKm'),1)} km di giro · +{formatted(tourValue(item,'gainM'))} m · {Math.floor(tourValue(item,'durationMin')/60)} h {String(tourValue(item,'durationMin')%60).padStart(2,'0')} min</span></span>
          </a>
        </li>)}</ul>
        <section className="cb-ferrata-map" aria-label="Mappa dei riferimenti della fonte">
          <MapContextLabel kicker="CARTOGRAFIA · PUNTI DI FONTE" title="Ferrate documentate"/>
          <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo" naturalPoints={points}
            onNaturalSelect={p=>window.location.assign(ferrataHref(p.slug))}
            height={430} caption="Punti cartografici delle schede ufficiali"/>
          <p className="cb-location-muted-note">I marker sono riferimenti geografici delle schede ufficiali, non ingressi né tracce da seguire.</p>
        </section>
      </div>
    </main>
    <SiteFooter/>
  </div>;
}
