import { useEffect, useState, type ReactNode } from 'react';
import type { Route } from '../types';
import { formatEstimate, routeEstimateS } from '../lib/routeTime';
import type { RouteViewportResult } from '../lib/routeTiles';
import type { Bounds } from '../lib/venues';
import { routeDetailHref } from '../lib/navigation';
import { routePresentationCategory } from '../lib/routeClassification';
import { trailTitle, trailArea } from '../lib/routeEditorial';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { RouteThumb } from './RouteThumb';
import { AtlasIcon } from './AtlasIcon';
import { loadReviewedVieferrate, type ReviewedVieferrate } from '../lib/ferrataVieferrateReviewed';
import { ferrataHref } from '../lib/ferrataRelease';
import { cortinaSourceDocuments, cortinaSourceHref } from '../lib/ferrataCortinaSources';
import equippedTrails from '../data/equipped-trails-v1.json';

const equippedBySlug:Record<string,{name:string;sourceUrl:string}>=equippedTrails;
import { RouteBookmarkButton } from './RouteBookmarkButton';
import { downloadRoute } from './VenueCard';
import { loadRouteManifest } from '../lib/routeTiles';

/**
 * Adapter for the EXISTING route controller (MapApp) and its single MapView.
 * A curated GPX is not automatically an official CAI-certified trail. Neither
 * a name nor a line determines technical difficulty, access or present safety.
 */
export type RoutesIndexV1Props={
  routes:Route[];
  bounds:Bounds|null;
  ranking?:{title:string}|null;
  savedOnly?:boolean;
  selectedSlug:string|null;
  filters:ReactNode;
  map:ReactNode;
  mapStatus?:ReactNode;
  sidebarPanel?:ReactNode;
  headingActions?:ReactNode;
  areaPanel?:ReactNode;
  onSelect:(slug:string)=>void;
  onHover:(slug:string|null)=>void;
  onImport:()=>void;
  viewStatus:RouteViewportResult['status']|'loading'|'moved'|'map-unavailable';
  onSearchView:()=>void;
  mapDense:boolean;
  showingPreviousSearch:boolean;
  pending:boolean;
  expanded:boolean;
};

const publishedTrailBatches={
  memo:{file:'data/external-excursions-v1.json',label:'Escursioni da fonti aperte',slug:/^(?:memo-anpi-[1-9]\d*|rpe-piemonte-[a-z0-9]{2,13})$/},
  cai:{file:'data/cai-new-trails-v1.json',label:'Nuovi dal catasto CAI',slug:/^osm-hiking-[1-9]\d*$/},
  loops:{file:'data/proposed-loops-v1.json',label:'Anelli proposti',slug:/^anello-[a-z0-9]+(?:-[a-z0-9]+)*$/},
} as const;
function PublishedTrailBatch({kind}:{kind:keyof typeof publishedTrailBatches}) {
  const scope=publishedTrailBatches[kind];
  const [updates,setUpdates]=useState<{slug:string;name:string}[]>([]);
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(18);
  const isCai=kind==='cai';
  const normal=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('it-IT').trim();
  useEffect(()=>{
    const abort=new AbortController();
    void fetch(import.meta.env.BASE_URL+scope.file,{signal:abort.signal})
      .then(resp=>resp.ok?resp.json():[])
      .then((rows:unknown)=>{
        if(abort.signal.aborted||!Array.isArray(rows))return;
        const valid=rows.filter(row=>scope.slug.test(row?.slug??'')&&typeof row.name==='string');
        setUpdates(isCai?valid.reverse():valid);
      }).catch(()=>{});
    return ()=>abort.abort();
  },[scope,isCai]);
  const visible=isCai&&query ? updates.filter(r=>normal(r.name).includes(normal(query))) : updates;
  if(!updates.length)return null;
  return <details className="cbv1-route__scope">
    <summary>{scope.label} ({updates.length})</summary>
    {isCai&&<label>Cerca tra i nuovi sentieri CAI
      <input type="search" value={query} onChange={event=>{setQuery(event.target.value);setLimit(18);}}/>
    </label>}
    {isCai&&!visible.length&&<p>Nessun nuovo sentiero corrisponde alla ricerca.</p>}
    <ul>{(isCai?visible.slice(0,limit):visible).map(({slug,name})=><li key={slug}>
      <a href={routeDetailHref(slug,'curated')}>{name}</a>
    </li>)}</ul>
    {isCai&&limit<visible.length&&<button type="button" onClick={()=>setLimit(n=>n+18)}>Mostra altri sentieri CAI</button>}
  </details>;
}

function EquippedDossiers() {
  const [rows,setRows]=useState<ReviewedVieferrate[]>([]);
  const [open,setOpen]=useState(false);
  useEffect(()=>{let active=true;void loadReviewedVieferrate().then(all=>{if(active)setRows(all.filter(x=>x.kind==='equipped_trail'));}).catch(()=>{});return()=>{active=false;};},[]);
  const documents=cortinaSourceDocuments.filter(x=>x.tourKind==='equipped_trail_g0');
  if(!rows.length&&!documents.length)return null;
  return <details className="cbv1-route__scope" onToggle={event=>setOpen(event.currentTarget.open)}><summary>Sentieri attrezzati documentati ({rows.length+documents.length})</summary>
    {open&&rows.map(row=><IndexResultRow key={row.canonicalId} href={ferrataHref(row.slug)} title={row.name} eyebrow="SENTIERO ATTREZZATO" summary={row.editorial.summary} facts={<span><AtlasIcon name="anchor"/> Sentiero attrezzato</span>}/>)}
    {open&&documents.map(row=><IndexResultRow key={row.id} href={cortinaSourceHref(row.slug)} title={row.name} eyebrow="SENTIERO ATTREZZATO · DOCUMENTO" summary={row.sourceRegionalContext} facts={<span><AtlasIcon name="anchor"/> Posizione e tracciato non verificati</span>}/>)}
  </details>;
}

function NationalCaiDirectory() {
  const [count,setCount]=useState<number|null>(null);
  useEffect(()=>{
    let active=true;
    void loadRouteManifest().then(manifest=>{
      if(!active||!manifest?.lookup)return;
      const cai=Object.keys(manifest.lookup).filter(slug=>/^osm-hiking-[1-9]\d*$/.test(slug)).length;
      if(cai>0)setCount(cai);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  return <section aria-label="Catalogo nazionale dei sentieri CAI">
    {count!==null&&<p className="cbv1-cai-directory__count"><strong>{count.toLocaleString('it-IT')} sentieri CAI nel catalogo nazionale</strong>. La mappa mostra i risultati della zona consultata.</p>}
    <PublishedTrailBatch kind="cai"/>
  </section>;
}

export function RoutesIndexV1({
  routes,bounds,ranking=null,savedOnly=false,selectedSlug,
  filters,map,mapStatus,sidebarPanel,headingActions,areaPanel,onSelect,onHover,onImport,viewStatus,mapDense,showingPreviousSearch,onSearchView,pending,expanded,
}:RoutesIndexV1Props) {
  const [limit,setLimit]=useState(18);
  const rows=routes;
  const mapNotice = viewStatus==='map-unavailable' ? 'La ricerca sulla mappa non è disponibile in questo browser. Puoi usare il catalogo CAI e le raccolte dell’elenco.'
    : viewStatus==='zoom' || (mapDense&&!showingPreviousSearch) ? 'Ingrandisci la mappa per vedere i sentieri di questa zona.'
    : viewStatus==='moved' ? 'La mappa si è spostata. Premi «Ripeti la ricerca qui» per aggiornare i risultati.'
    : viewStatus==='loading' ? (showingPreviousSearch ? 'Cerco nella nuova zona. Intanto restano visibili i risultati precedenti.' : 'Aggiorno i sentieri di questa zona…')
    : viewStatus==='not-covered' ? 'La copertura della mappa per questa zona non è completa.'
    : viewStatus==='partial' || viewStatus==='unavailable' ? 'Alcuni dati della zona non sono disponibili. Riprova tra poco.' : null;
  useEffect(()=>setLimit(18),[bounds,ranking,savedOnly]);
  return <AtlasShell
    layout="index"
    expandStage={false}
    className={expanded?'cbv1-route-shell is-expanded':'cbv1-route-shell'}
    brand={<V1Brand/>}
    categories={<V1Categories active="routes"/>}
    floatingNavigation={<V1FloatingNavigation/>}
    railLabel="Indice dei sentieri e dei tracciati GPX documentati"
    stageLabel="Mappa MapLibre con le geometrie originali dei percorsi"
    railFooter={<p className="cbv1-rail__source">Tracce GPX e categorie riportate dalla fonte; non sono indicazioni di percorribilità attuale · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-route__map">
      <div className="map-wrap cbv1-route__map-wrap">
        {map}
        {mapStatus}
        {!areaPanel&&(viewStatus==='moved'||viewStatus==='partial'||viewStatus==='unavailable')&&<button type="button"
          className="cbv1-route__map-search btn btn-light" onClick={onSearchView}>Ripeti la ricerca qui</button>}
        {!areaPanel&&(viewStatus==='zoom'||(mapDense&&!showingPreviousSearch))&&<p className="cbv1-route__map-search cbv1-route__map-zoom" role="status">
          Ingrandisci la mappa per vedere i sentieri.</p>}
      </div>
    </div>}
  >
    {sidebarPanel}
    {headingActions}
    {!savedOnly&&!ranking&&<NationalCaiDirectory/>}
    {!savedOnly&&!ranking&&<EquippedDossiers/>}
    {areaPanel&&!savedOnly&&!ranking&&<PublishedTrailBatch kind="loops"/>}
    {areaPanel??<>
    {mapNotice&&<p role="status" className="cbv1-route__scope" data-route-view={viewStatus}>{mapNotice}</p>}
    <IndexTemplate
      filters={<>{!savedOnly&&!ranking&&<><PublishedTrailBatch kind="loops"/><PublishedTrailBatch kind="memo"/></>}{filters}</>}
      title="RETE SENTIERISTICA."
      description="Rete cartografica di sentieri e tracce georeferenziate, distinta dagli itinerari documentati. Distanza, dislivello e segnavia sono presentati con il loro livello di evidenza: una linea GPX non certifica la manutenzione o la difficoltà tecnica."
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / RETE ESCURSIONISTICA</span>}
      items={rows.slice(0,limit)}
      getKey={route=>route.source+':'+route.slug}
      emptyMessage={viewStatus==='map-unavailable' ? '' : mapNotice ? (viewStatus==='zoom' ? 'Scegli una zona più piccola.' : 'Nessun altro risultato da mostrare per ora.') : pending ? 'Caricamento dei percorsi documentati…' :
        savedOnly?'Nessun percorso salvato. Usa il segnalibro di una scheda per ritrovarla.':
        'Nessun percorso visibile corrisponde ai filtri in questa zona.'}
      resultLabel={()=>!rows.length&&(viewStatus==='zoom'||viewStatus==='loading'||viewStatus==='moved'||viewStatus==='map-unavailable') ? '' : `${rows.length.toLocaleString('it-IT')} ${rows.length===1?'percorso':'percorsi'}${ranking?' selezionati':savedOnly?' salvati':showingPreviousSearch?' dell’ultima ricerca':' nella zona cercata'}`}
      renderRow={route=>{
        const category=routePresentationCategory(route);
        const area=trailArea(route);
        const metrics: {label:string;value:string}[]=[];
        const hasDistance=Number.isFinite(route.distanceM)&&route.distanceM>0;
        if(hasDistance) metrics.push({ label:'Distanza',value:(route.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:1})+' km' });
        if(route.elevationAvailable!==false&&Number.isFinite(route.gainM)) metrics.push({
          label:route.elevationSource==='dem'||route.elevationSource==='terrain'?'Dislivello + stimato':'Dislivello +',
          value:Math.round(route.gainM).toLocaleString('it-IT')+' m',
        });
        if(hasDistance) metrics.push({ label:'Tempo indicativo',value:formatEstimate(routeEstimateS(route)).replace(/^~/,'') });
        if(route.caiDifficulty) metrics.push({ label:'Grado CAI',value:route.caiDifficulty });
        const signpost=route.trailRef||route.caiTrailNumber;
        if(signpost) metrics.push({ label:'Segnavia',value:signpost });
        if(route.loop) metrics.push({label:'Tipo di percorso',value:'Anello'});
        const equipped=equippedBySlug[route.slug];
        const isEquipped=route.source==='curated'&&equipped?.name===route.name&&equipped.sourceUrl===route.sourceUrl;
        const canLink=route.source==='curated';
        return <div className="cbv1-route__row">
          <IndexResultRow
            href={canLink?routeDetailHref(route.slug,route.source):undefined}
            onActivate={!canLink?()=>onSelect(route.slug):undefined}
            actionLabel={'Apri il percorso sulla mappa: '+trailTitle(route)}
            title={trailTitle(route)}
            eyebrow={category.label.toLocaleUpperCase('it-IT')+
              (category.evidence==='inferred'?' · CLASSIFICAZIONE DA VERIFICARE':'')+
              (route.source==='community'?' · COMMUNITY':route.source==='local'?' · SUL DISPOSITIVO':' · GPX')}
            summary={area}
            facts={isEquipped?<span><AtlasIcon name="anchor"/> Sentiero attrezzato</span>:undefined}
            metrics={metrics}
            media={route.coordinates.length>1?<RouteThumb route={route} animate={false} indexPreview/>:undefined}
            highlighted={route.slug===selectedSlug}
            onHighlight={active=>onHover(active?route.slug:null)}
          />
          <div className="cbv1-route__row-tools">
            <RouteBookmarkButton route={route} variant="index"/>
            {route.coordinates.length>1&&<button type="button" className="cbv1-route__download"
              aria-label={'Scarica GPX: '+trailTitle(route)} onClick={()=>downloadRoute(route)}>GPX</button>}
          </div>
        </div>;
      }}
    />
    {rows.length>limit&&<button className="cbv1-index__more" type="button"
      onClick={()=>setLimit(n=>n+18)}>Mostra altri percorsi ({rows.length-limit} rimanenti)</button>}
    {rows.length===0&&!pending&&!savedOnly&&<button type="button"
      className="cbv1-index__more" onClick={onImport}>Importa GPX</button>}
    </>}
    <p className="cbv1-explore__source">Le tracce degli utenti e i GPX pubblicati sono distinti dai censimenti fisici G0 OSM/SAT/PAT. Un way G0 non viene trasformato in itinerario o reso navigabile senza verifiche.</p>
  </AtlasShell>;
}

