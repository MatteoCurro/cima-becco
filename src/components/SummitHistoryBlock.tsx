import {useEffect,useState} from 'react';
import {DetailMetrics} from './DetailPrimitives';
import {HistoryCards,HistoryTimeline,historyHref,type HistoryPhoto,type HistoryEvent} from './AlpinismRelations';
import {AtlasIcon} from './AtlasIcon';

type SummitHistory={publicationAllowed:false;atlasId:string;name:string;image?:HistoryPhoto|null;events:HistoryEvent[];routes:{id:string;name:string;image?:HistoryPhoto|null;metrics?:{label:string;value:string}[];catalogReady?:boolean}[];people:{id:string;name:string;image?:HistoryPhoto|null;eventIds:string[]}[]};
const ENABLED=import.meta.env.VITE_ALPINISM_PREVIEW==='true';
const ROOT=import.meta.env.BASE_URL+'data/alpinism-preview/summit-history/';
let index:Promise<{publicationAllowed:false;summits:Record<string,unknown>}>|undefined;
const cache=new Map<string,Promise<SummitHistory|null>>();
function get(slug:string){
  if(!ENABLED||!/^gn\d+-m?\d+xm?\d+$/.test(slug))return Promise.resolve(null);
  let p=cache.get(slug);
  if(!p){
    index??=fetch(ROOT+'index.json').then(r=>{if(!r.ok)throw Error('Missing index');return r.json();});
    p=index!.then(async ix=>{
      if(ix.publicationAllowed!==false||!ix.summits[slug])return null;
      const r=await fetch(ROOT+encodeURIComponent(slug)+'.json');
      if(!r.ok)return null;
      const d=await r.json() as SummitHistory;
      return d.publicationAllowed===false?d:null;
    }).catch(()=>{cache.delete(slug);index=undefined;return null;});
    cache.set(slug,p);
  }
  return p;
}
export function useSummitHistory(slug:string,enabled:boolean){
  const [state,setState]=useState<{slug:string;value:SummitHistory|null}|null>(null);
  useEffect(()=>{let active=true;if(enabled)void get(slug).then(value=>{if(active)setState({slug,value});});return()=>{active=false;};},[slug,enabled]);
  return enabled&&state?.slug===slug?state.value:null;
}
export function SummitHistoryBlock({history}:{history:SummitHistory}){
  return <section id="cb-summit-history" className="venue-detail-section cb-detail-group">
    <h2><AtlasIcon name="mountain" size={22}/> Storia alpinistica</h2>
    <p>Eventi e vie associati alla cima nelle fonti storiche. Attribuzioni e corrispondenze territoriali in revisione; non indicazioni di accesso.</p>
    <DetailMetrics items={[{label:'Eventi',value:history.events.length,icon:'target' as const},{label:'Vie',value:history.routes.length,icon:'route' as const},{label:'Alpinisti',value:history.people.length,icon:'mountain' as const}].filter(x=>x.value>0)}/>
    {!!history.events.length&&<><h3>Le ascensioni nelle fonti</h3><HistoryTimeline events={history.events}/></>}
    {!!history.people.length&&<><h3>Alpinisti</h3><HistoryCards items={history.people.map(p=>({id:p.id,name:p.name,href:historyHref('alpinisti',p.id),photo:p.image,icon:'mountain',facts:p.eventIds.length+' eventi associati'}))}/></>}
    {!!history.routes.length&&<><h3>Vie alpinistiche</h3><HistoryCards items={history.routes.map(r=>({id:r.id,name:r.name,href:historyHref('vie-alpinistiche',r.id),photo:r.image,icon:'route',facts:r.metrics?.slice(0,2).map(m=>m.label+' '+m.value).join(' · ')||'Via associata dalla fonte'}))}/></>}
  </section>;
}
