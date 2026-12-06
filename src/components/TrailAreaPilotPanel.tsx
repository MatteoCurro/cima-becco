import { useState } from 'react';
import { routeLink } from '../lib/routes';
import type { TrailSearchSelection } from '../lib/trailAreaSearch';
import type { searchTrailPilot, TrailSearchPilotCandidate } from '../lib/trailSearchPilot';
import { IndexTemplate, IndexResultRow } from '../cimabecco-v1';

type Props={center:TrailSearchSelection|null;result?:Awaited<ReturnType<typeof searchTrailPilot>>;error:boolean;
  preview?:string;onPreview:(candidate:TrailSearchPilotCandidate|null)=>void;onUseCenter?:()=>void};
export function TrailAreaPilotPanel({center,result,error,preview,onPreview,onUseCenter}:Props){
  const [discipline,setDiscipline]=useState<'all'|'trail'|'ferrata'>('all');
  const [limit,setLimit]=useState(18);
  const found=(result?.results??[]).filter(r=>discipline==='all'||r.discipline===discipline);
  const message=!center?'Scegli un punto sulla mappa. Avvicina lo zoom per cercare in un’area più piccola.'
    :error?'Non è stato possibile cercare in questa zona. Seleziona di nuovo il punto.'
    :!result?'Ricerca nell’area selezionata…'
    :result.coverage==='zoom-in'?'Avvicina lo zoom per scegliere un’area più piccola.'
    :result.coverage==='outside-pilot'?'Questa zona non è nel campione della ricerca.'
    :!found.length?'Nessuna traccia nel campione per questi filtri. La copertura non è completa.'
    :result.coverage==='partial-pilot'?'Una parte del cerchio è fuori dal campione.':'Risultati limitati alle geometrie del campione.';
  return <section aria-label="Ricerca territoriale">
    <IndexTemplate title="CERCA IN UNA ZONA." description={message}
      headingSlot={center?<span className="cbv1-index__eyebrow" data-testid="trail-search-radius" data-radius-metres={center.radiusM}>Raggio: {center.radiusM>=1000?(center.radiusM/1000).toLocaleString('it-IT',{maximumFractionDigits:2})+' km':Math.round(center.radiusM)+' m'}</span>:undefined}
      filters={<div className="cbv1-route__filters">
        <button type="button" className="btn btn-light" disabled={!onUseCenter} onClick={onUseCenter}>Usa il centro della mappa</button>
        <label>Tipo di traccia <select value={discipline} onChange={event=>{
          setDiscipline(event.target.value as typeof discipline);setLimit(18);onPreview(null);
        }}><option value="all">Tutte</option><option value="trail">Sentieri</option><option value="ferrata">Ferrate</option></select></label>
      </div>}
      emptyMessage={message} items={found.slice(0,limit)} getKey={row=>row.key}
      resultLabel={()=>found.length+' tracce che passano nell’area'}
      renderRow={row=><div>
        <IndexResultRow title={row.title} eyebrow={row.discipline==='ferrata'?'FERRATA · TRACCIA DA VERIFICARE':'RETE ESCURSIONISTICA'}
          actionLabel={'Mostra tratto: '+row.title} onActivate={()=>onPreview(row.key===preview?null:row)} highlighted={row.key===preview}/>
        {/^[a-z0-9-]{1,160}$/.test(row.slug)&&<a className="btn btn-light" href={routeLink(row.slug,false)}>Apri traccia</a>}
      </div>}/>
    {found.length>limit&&<button className="cbv1-index__more" type="button" onClick={()=>setLimit(n=>n+18)}>Mostra altri risultati</button>}
  </section>;
}
