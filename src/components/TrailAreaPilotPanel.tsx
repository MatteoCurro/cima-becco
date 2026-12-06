import { useEffect, useState } from 'react';
import { routeLink } from '../lib/routes';
import type { TrailSearchSelection } from '../lib/trailAreaSearch';
import { pilotResultHref, trailStageHref, type searchTrailPilot, type TrailSearchPilotCandidate, type TrailStageStart } from '../lib/trailSearchPilot';
import { abruzzoPilotCells, searchAbruzzoNetwork, type RegionalNetworkResult } from '../lib/trailRegionNetworkPilot';
import { IndexTemplate, IndexResultRow } from '../cimabecco-v1';

type Props={center:TrailSearchSelection|null;result?:Awaited<ReturnType<typeof searchTrailPilot>>;error:boolean;
  preview?:string;onPreview:(candidate:TrailSearchPilotCandidate|null)=>void;onUseCenter?:()=>void;onRetry?:()=>void};
export function TrailAreaPilotPanel({center,result,error,preview,onPreview,onUseCenter,onRetry}:Props){
  const [discipline,setDiscipline]=useState<'all'|'trail'|'ferrata'>('all');
  const [mode,setMode]=useState<'passes'|'starts'|'network'>('passes');
  const [limit,setLimit]=useState(18);
  const wantsRegional=import.meta.env.VITE_TRAIL_REGION_NETWORK_PILOT==='true'&&
    mode==='network'&&discipline!=='ferrata'&&center!==null&&abruzzoPilotCells(center).length>0;
  const [regional,setRegional]=useState<{center:TrailSearchSelection;value?:RegionalNetworkResult;error?:true}>();
  useEffect(()=>{
    if(!wantsRegional||!center){setRegional(undefined);return}
    const controller=new AbortController();
    void searchAbruzzoNetwork(center,controller.signal).then(value=>{
      if(!controller.signal.aborted)setRegional({center,value});
    }).catch(()=>{
      if(!controller.signal.aborted)setRegional({center,error:true});
    });
    return()=>controller.abort();
  },[wantsRegional,center]);
  const regionalCurrent=wantsRegional&&regional?.center===center?regional:undefined;
  const regionalActive=Boolean(wantsRegional&&regionalCurrent?.value?.coverage!=='outside');
  const found=regionalActive?regionalCurrent?.value?.results??[]:(result?.results??[]).filter(r=>(discipline==='all'||r.discipline===discipline)&&Boolean(r.role)===(mode==='passes'));
  const starts=discipline==='ferrata'?[]:result?.starts??[];
  const filters=<div className="cbv1-route__filters">
    <button type="button" className="btn btn-light" disabled={!onUseCenter} onClick={onUseCenter}>Usa il centro della mappa</button>
    <label>Nell’area <select value={mode} onChange={event=>{
      setMode(event.target.value as typeof mode);setLimit(18);onPreview(null);
    }}><option value="passes">Passano qui</option><option value="starts">Partono qui</option><option value="network">Tratti di rete</option></select></label>
    <label>Tipo di traccia <select value={discipline} onChange={event=>{
      setDiscipline(event.target.value as typeof discipline);setLimit(18);onPreview(null);
    }}><option value="all">Tutte</option><option value="trail">Sentieri</option><option value="ferrata">Ferrate</option></select></label>
  </div>;
  const failed=Boolean(center&&(regionalActive?regionalCurrent?.error:error));
  const message=!center?'Scegli un punto sulla mappa, ad esempio Cortina o Colodri. Avvicina lo zoom per cercare in un’area più piccola.'
    :regionalActive?(regionalCurrent?.error?'Non siamo riusciti a caricare la rete cartografica dell’Abruzzo.'
      :!regionalCurrent?.value?'Ricerca nella rete cartografica…'
      :regionalCurrent.value.coverage==='partial'?'Copertura regionale parziale vicino al confine. Sono tratti cartografici, non itinerari verificati.'
      :!found.length?'Nessun tratto nel campione cartografico per questo cerchio.'
      :'Tratti cartografici dell’Abruzzo. Non sono itinerari verificati né partenze.')
    :error?'Non siamo riusciti a caricare i dati della zona.'
    :!result?'Ricerca nell’area selezionata…'
    :result.coverage==='zoom-in'?'Avvicina lo zoom per scegliere un’area più piccola.'
    :result.coverage==='outside-pilot'&&!starts.length?'Questa zona non è nel campione della ricerca.'
    :mode==='starts'?(starts.length?'Mostro partenze documentate di tappa. Non sono accessi da valle.':
      'Nessuna partenza documentata in questo campione. La copertura non è completa.')
    :result.coverage==='outside-pilot'?'Questa zona non è nel campione della ricerca.'
    :!found.length?'Nessuna traccia nel campione per questi filtri. La copertura non è completa.'
    :result.coverage==='partial-pilot'?'Una parte del cerchio è fuori dal campione.':mode==='network'?'Tratti della rete: non sono itinerari verificati.':'Allineamento cartografico: non include avvicinamento o rientro.';
  return <section aria-label="Ricerca territoriale">
    <p className="cbv1-route__map-status">Ricerca sperimentale: copre solo zone campione, non tutta Italia.</p>
    {failed&&<div role="alert">{message} {onRetry&&<button type="button" className="btn btn-light" onClick={onRetry}>Riprova in questa zona</button>}</div>}
    <IndexTemplate<TrailSearchPilotCandidate|TrailStageStart> title="CERCA IN UNA ZONA." description={failed?undefined:message}
      headingSlot={center?<span className="cbv1-index__eyebrow" data-testid="trail-search-radius" data-radius-metres={center.radiusM}>Raggio: {center.radiusM>=1000?(center.radiusM/1000).toLocaleString('it-IT',{maximumFractionDigits:2})+' km':Math.round(center.radiusM)+' m'}</span>:undefined}
      filters={filters}
      emptyMessage={failed?'Risultati non disponibili.':message} items={failed?[]:mode==='starts'?starts:found.slice(0,limit)}
      getKey={row=>'parts' in row?row.key:row.slug}
      resultLabel={()=>mode==='starts'?starts.length+' partenze documentate':found.length+(mode==='network'?' tratti della rete nell’area':' tracce che passano nell’area')}
      renderRow={row=>!('parts' in row)?<IndexResultRow title={row.label} eyebrow={row.code+' · PARTENZA DI TAPPA'}
        href={trailStageHref(row)}/>:<div>
        <IndexResultRow title={row.title} eyebrow={row.networkSource?'RETE ESCURSIONISTICA · OPENSTREETMAP':row.role?'FERRATA · ALLINEAMENTO GPX PAT':row.discipline==='ferrata'?'FERRATA · TRACCIA DA VERIFICARE':'RETE ESCURSIONISTICA'}
          actionLabel={'Mostra tratto: '+row.title} onActivate={()=>onPreview(row.key===preview?null:row)} highlighted={row.key===preview}/>
        {row.networkSource?null:row.role?<a className="btn btn-light" href={pilotResultHref(row)!}>Apri scheda ferrata</a>:
          /^[a-z0-9-]{1,160}$/.test(row.slug)&&<a className="btn btn-light" href={routeLink(row.slug,false)}>Apri traccia</a>}
      </div>}/>
    {regionalActive&&regionalCurrent?.value&&<small>Fonte: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> (ODbL)</small>}
    {mode!=='starts'&&found.length>limit&&<button className="cbv1-index__more" type="button" onClick={()=>setLimit(n=>n+18)}>Mostra altri risultati</button>}
  </section>;
}
