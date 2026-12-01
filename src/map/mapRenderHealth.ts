import type { Map as MapLibreMap } from 'maplibre-gl';

export type MapRenderPhase='loading'|'ready'|'slow'|'degraded';

/**
 * Small, non-invasive visibility diagnostic for the ORIGINAL MapLibre
 * instance. 'idle' means all requested tiles have settled, not that remote
 * providers are healthy: the explicit degraded state only uses actual
 * topographic source errors, never a synthetic raster replacement.
 *
 * The dataset fields are intentionally source-free and token-free: Playwright
 * and manual QA can inspect rendering without exposing map credentials.
 */
export function observeMapRenderHealth(
  map:MapLibreMap,onPhase?:(phase:MapRenderPhase)=>void,
):()=>void {
  const root=map.getContainer();
  let phase:MapRenderPhase='loading';
  let topoFailures=0;
  let topoContent=0;
  let settled=false;
  root.dataset.cbv1RenderPhase='loading';
  root.dataset.cbv1TopoContent='0';
  root.dataset.cbv1TopoFailures='0';
  const update=(next:MapRenderPhase)=>{
    if(next===phase)return;
    phase=next;
    root.dataset.cbv1RenderPhase=next;
    onPhase?.(next);
  };
  const maybeIdle=()=>{
    if(!map.isStyleLoaded()||!map.areTilesLoaded())return;
    settled=true;
    const topoVisible=Boolean(map.getLayer('cb-topographic-base'))&&
      map.getLayoutProperty('cb-topographic-base','visibility')==='visible';
    update(topoVisible&&topoFailures>=3&&topoContent===0?'degraded':'ready');
  };
  const onSource=(event:{sourceId?:string;sourceDataType?:string})=>{
    if(event.sourceId!=='cb-topo-tiles'||event.sourceDataType!=='content')return;
    topoContent+=1;
    root.dataset.cbv1TopoContent=String(topoContent);
  };
  const onLoading=(event:{sourceId?:string})=>{
    if(event.sourceId!=='cb-topo-tiles'&&event.sourceId!=='cb-satellite-tiles')return;
    if(settled){settled=false;update('loading');}
  };
  const onError=(event:{sourceId?:string;error?:{message?:string}})=>{
    if(event.sourceId!=='cb-topo-tiles'&&
      !/openmaps\\.fr|opentopomap/i.test(String(event.error?.message||'')))return;
    topoFailures+=1;
    root.dataset.cbv1TopoFailures=String(topoFailures);
  };
  map.on('sourcedata',onSource);
  map.on('sourcedataloading',onLoading);
  map.on('error',onError);
  map.on('idle',maybeIdle);
  const slowTimer=setTimeout(()=>{
    if(phase==='loading')update('slow');
  },7500);
  return ()=>{
    clearTimeout(slowTimer);
    map.off('sourcedata',onSource);
    map.off('sourcedataloading',onLoading);
    map.off('error',onError);
    map.off('idle',maybeIdle);
    onPhase=undefined;
  };
}
