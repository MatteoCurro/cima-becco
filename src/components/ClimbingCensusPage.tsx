import {useEffect,useMemo,useState} from 'react';
import type {AlpinePlace} from '../lib/alpinePlaces';
import {loadClimbingSourceCensus,climbingSourceKindLabel,climbingSourceProviderLabel,
  type ClimbingSourceCensus,type ClimbingSourceKind,type ClimbingSourcePoint}
  from '../lib/climbingSourceCensus';
import {SiteHeader,SiteFooter} from './SiteChrome';
import {ExploreNavigation} from './ExploreNavigation';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {MapContextLabel} from './MapContextLabel';
import {usePageTitle} from '../lib/pageTitle';
import '../alpineExplore.css';
import './climbingCensus.css';

const EMPTY:ClimbingSourceCensus={generatedAt:null,recordCount:0,records:[]};
const NO_PLACES:AlpinePlace[]=[];
const LABELS:{id:'all'|ClimbingSourceKind;label:string}[]=[
  {id:'all',label:'Tutte'},
  {id:'crag',label:'Falesie'},
  {id:'area',label:'Aree'},
  {id:'sector',label:'Settori'},
  {id:'unclassified',label:'Da classificare'},
];
const fmt=(count:number)=>count.toLocaleString('it-IT');

export function ClimbingCensusPage(){
  const [dataset,setDataset]=useState<ClimbingSourceCensus>(EMPTY);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState<'all'|ClimbingSourceKind>('all');
  const [provider,setProvider]=useState<'all'|'osm'|'openbeta'>('all');
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [mobileTab,setMobileTab]=useState<'list'|'map'>('list');
  const [limit,setLimit]=useState(32);
  usePageTitle('Falesie e aree di arrampicata · Atlante · Cima Becco');
  useEffect(()=>{
    let active=true;
    void loadClimbingSourceCensus()
      .then(result=>{if(active)setDataset(result);})
      .catch(()=>{if(active)setError('Il censimento non è disponibile. I record sorgente non sono stati sostituiti con dati simulati.');})
      .finally(()=>{if(active)setLoaded(true);});
    return()=>{active=false;};
  },[]);
  const visible=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase('it-IT');
    return dataset.records.filter(r=>
      (kind==='all'||r.kind===kind)&&
      (provider==='all'||r.sourceProvider===provider)&&
      (!needle||r.name.toLocaleLowerCase('it-IT').includes(needle))
    ).sort((a,b)=>a.name.localeCompare(b.name,'it-IT')||a.id.localeCompare(b.id));
  },[dataset.records,query,kind,provider]);
  const mapPoints=useMemo<NaturalMapPoint[]>(()=>visible.map(r=>({
    slug:r.id,name:r.name,lat:r.lat,lng:r.lng,subtype:r.kind,
  })),[visible]);
  const selected=visible.find(r=>r.id===selectedId)||null;
  const selectedPoint=selected?{lat:selected.lat,lng:selected.lng,name:selected.name,icon:'△'}:null;
  useEffect(()=>{setLimit(32);setSelectedId(null);},[query,kind,provider]);
  const choose=(r:ClimbingSourcePoint)=>{setSelectedId(r.id);setMobileTab('map');};
  return <div className="cb-explore-page">
    <div className="cb-explore-screen">
      <SiteHeader sticky/>
      <ExploreNavigation active="falesie">
        {LABELS.map(f=><button type="button" key={f.id} className={kind===f.id?'cb-facet-active':''}
          aria-pressed={kind===f.id} onClick={()=>setKind(f.id)}>{f.label}</button>)}
        <label className="cb-browse-sort">Fonte
          <select aria-label="Fonte dati" value={provider} onChange={e=>setProvider(e.target.value as typeof provider)}>
            <option value="all">Tutte le fonti</option>
            <option value="osm">OpenStreetMap</option>
            <option value="openbeta">OpenBeta</option>
          </select>
        </label>
        <span className="cb-browse-count">{loaded?fmt(visible.length):'…'} in catalogo</span>
      </ExploreNavigation>
      <main className={'cb-explore-workspace cb-explore-mobile-'+mobileTab}>
        <section className="cb-explore-list" aria-label="Censimento aree di arrampicata">
          <div className="cb-explore-list-head">
            <label className="cb-explore-search"><span>Cerca per nome</span>
              <input type="search" placeholder="Cerca falesia o zona…" value={query}
                onChange={e=>setQuery(e.target.value)}/>
            </label>
          </div>
          <div className="cb-explore-result-header">
            <h1>FALESIE <span>· {loaded?fmt(visible.length):'…'} record di fonte</span></h1>
            <p>Mappa di censimento: coordinate e caratteristiche riportate dai provider, non schede tecniche verificate.</p>
          </div>
          <p className="cb-climbing-census-disclaimer">
            <strong>Censimento G0.</strong> Una localizzazione sulla mappa non dimostra accessibilità,
            condizioni della roccia o sicurezza delle vie. Record OpenStreetMap e OpenBeta
            possono descrivere lo stesso luogo: non sono sommati come siti fisici unici.
          </p>
          {loaded&&error&&<div className="cb-explore-empty" role="status">
            <strong>Catalogo non disponibile</strong><p>{error}</p>
          </div>}
          {loaded&&!error&&!visible.length&&<div className="cb-explore-empty">
            <strong>Nessun record trovato</strong>
            <p>Modifica i filtri oppure torna all’elenco completo.</p>
            <button type="button" onClick={()=>{setQuery('');setKind('all');setProvider('all');}}>Mostra tutti</button>
          </div>}
          <ul className="cb-explore-grid">
            {visible.slice(0,limit).map(r=><li key={r.id}
              className={'cb-explore-card cb-climbing-census-card'+(r.id===selectedId?' is-selected':'')}>
              <button type="button" className="cb-explore-card-select"
                onClick={()=>choose(r)} aria-label={'Localizza '+r.name+' sulla mappa'}>
                <span className="cb-explore-card-body">
                  <span className="cb-explore-card-kicker">{climbingSourceKindLabel(r.kind).toUpperCase()} · G0</span>
                  <strong className="cb-explore-card-name">{r.name}</strong>
                  <span className="cb-explore-card-meta">Fonte: {climbingSourceProviderLabel(r.sourceProvider)}</span>
                  <span className="cb-explore-card-facts">
                    {r.rockReported&&<span><strong>{r.rockReported}</strong><small>Roccia (fonte)</small></span>}
                    {r.routesCountReported!=null&&<span><strong>{fmt(r.routesCountReported)}</strong><small>Vie dichiarate</small></span>}
                    {r.exposureReported&&<span><strong>{r.exposureReported}</strong><small>Esposizione (fonte)</small></span>}
                  </span>
                  <span className="cb-climbing-census-locator">Posizione indicativa · non punto d’accesso</span>
                </span>
              </button>
              <a className="cb-explore-card-detail" href={r.sourceUrl} target="_blank" rel="noreferrer">
                Consulta il record originale <span aria-hidden="true">↗</span>
              </a>
            </li>)}
          </ul>
          {visible.length>limit&&<button className="cb-explore-more" type="button" onClick={()=>setLimit(n=>n+32)}>
            Mostra altri {Math.min(32,visible.length-limit)} record
          </button>}
          <p className="cb-explore-source">
            Informazioni di provenienza conservate per ciascun record. Crediti e licenze nella
            pagina centralizzata <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.
            Nessuna via, sosta, chiodatura o stato di apertura viene dedotto dal censimento.
          </p>
        </section>
        <section className="cb-explore-map-panel" aria-label="Mappa falesie e aree">
          <MapContextLabel kicker="ATLANTE · ARRAMPICATA" title="FALESIE." detail={fmt(visible.length)+' posizioni di fonte'}/>
          <AlpineAtlasMap places={NO_PLACES} kind="borgo" naturalPoints={mapPoints}
            onNaturalSelect={point=>{setSelectedId(point.slug);}}
            selectedPoint={selectedPoint} height="100%" caption="falesie e aree di arrampicata censite"/>
          {selected&&<aside className="cb-climbing-map-preview" aria-label={'Selezionato: '+selected.name}>
            <button className="cb-explore-preview-close" type="button" onClick={()=>setSelectedId(null)} aria-label="Chiudi anteprima">×</button>
            <strong>{selected.name}</strong>
            <span>{climbingSourceKindLabel(selected.kind)} · G0 · {climbingSourceProviderLabel(selected.sourceProvider)}</span>
            <a href={selected.sourceUrl} target="_blank" rel="noreferrer">Apri la fonte originale ↗</a>
          </aside>}
        </section>
        <div className="cb-explore-mobile-switch" role="group" aria-label="Visualizzazione">
          <button type="button" aria-pressed={mobileTab==='list'} onClick={()=>setMobileTab('list')}>Elenco</button>
          <button type="button" aria-pressed={mobileTab==='map'} onClick={()=>setMobileTab('map')}>Mappa</button>
        </div>
      </main>
    </div>
    <SiteFooter/>
  </div>;
}
