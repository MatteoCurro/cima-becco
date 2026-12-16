import { useEffect, useMemo, useState } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { AlpineAtlasMap, type NaturalMapPoint } from './AlpineAtlasMap';
import { RouteThumb } from './RouteThumb';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type { Route } from '../types';
import { ACTIVITY_DIRECTORIES, type ActivityDirectoryKind } from '../lib/exploreNavigation';
import { activityThumbnail, directoryHref, fetchActivityIndex, isRouteEntry, loadActivityTrack, type ActivityIndexEntry, type RouteIndexEntry, type PersonIndexEntry } from '../lib/activityIndex';

const NO_PLACES:AlpinePlace[]=[];
const NO_TRACKS:Route[]=[];
const normalize=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('it-IT').trim();
const descriptions:Record<ActivityDirectoryKind,string>={
 itinerari:'Escursioni documentate con traccia GPX, distinte dalla rete dei singoli sentieri.',
 'sci-alpinismo':'Percorsi di scialpinismo con geometria originale e difficoltà riportata dalla fonte.',
 'vie-alpinistiche':'Vie alpinistiche con geometria originale e dati tecnici di fonte.',
 alpinisti:'Alpinisti, guide alpine, arrampicatori e scialpinisti con identità e ruoli documentati.',
};
type Sort='name'|'distance'|'gain';
const numeric=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
function metricRows(row:RouteIndexEntry){
 const metrics:{label:string;value:string}[]=[];
 if(numeric(row.distance)&&row.distance>0)metrics.push({label:'Distanza',value:(row.distance/1000).toLocaleString('it-IT',{maximumFractionDigits:1})+' km'});
 if(numeric(row.gain))metrics.push({label:'Dislivello +',value:Math.round(row.gain).toLocaleString('it-IT')+' m'});
 if(row.difficulty)metrics.push({label:'Difficoltà di fonte',value:row.difficulty});
 return metrics;
}
function PersonEvidence({person}:{person:PersonIndexEntry}){
 return <div className="cbv1-trek__stage-picker">
  {person.bio&&<><h3>Biografia documentata</h3><p>{person.bio.text}</p>
   <p>{person.bio.originalLanguage?'Lingua originale: '+person.bio.originalLanguage+' · ':''}{person.bio.author} · {person.bio.licence} · <a href={person.bio.sourceUrl}>Fonte</a></p></>}
  {person.portrait&&<p>Foto: {person.portrait.author} · <a href={person.portrait.licenceUrl}>{person.portrait.licence}</a> · <a href={person.portrait.sourceUrl}>Fonte</a></p>}
  {person.places.length>0&&<p>Luoghi documentati: {person.places.join(', ')}</p>}
  {person.wikidataUrl&&<p><a href={person.wikidataUrl}>Identità Wikidata</a></p>}
  {person.wikipediaUrl&&<p><a href={person.wikipediaUrl}>Biografia di fonte</a></p>}
  {!person.bio&&<p>Testo biografico non ancora validato.</p>}
 </div>;
}
/** Only the data adapter is new: the shell, filters, rows, map, thumbnails,
 * navigation and pagination remain the existing CimaBecco V1 components. */
export function ActivityIndexPage({kind}:{kind:ActivityDirectoryKind}){
 const title=ACTIVITY_DIRECTORIES.find(c=>c.id===kind)!.label;
 const people=kind==='alpinisti';
 const [all,setAll]=useState<ActivityIndexEntry[]>([]);
 const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 const [query,setQuery]=useState('');
 const [source,setSource]=useState('');
 const [sort,setSort]=useState<Sort>('name');
 const [limit,setLimit]=useState(24);
 const [selectedId,setSelectedId]=useState<string|null>(()=>people?window.location.hash.match(/^#wikidata-(q[1-9]\d*)$/i)?.[1]?.toUpperCase()??null:null);
 const [hovered,setHovered]=useState<string|null>(null);
 const [tracks,setTracks]=useState<Route[]>(NO_TRACKS);
 const [trackOwner,setTrackOwner]=useState<string|null>(null);
 const [trackStatus,setTrackStatus]=useState<'idle'|'loading'|'ready'|'missing'>('idle');
 useEffect(()=>{
  const controller=new AbortController();
  setStatus('loading');
  void fetchActivityIndex(kind,controller.signal).then(result=>{
   if(!controller.signal.aborted){setAll(result);setStatus('ready');if(people){const id=window.location.hash.match(/^#wikidata-(q[1-9]\d*)$/i)?.[1]?.toUpperCase();const found=result.findIndex(x=>x.id===id);if(found>=24)setLimit(found+1);}}
  }).catch(()=>{if(!controller.signal.aborted)setStatus('error');});
  return ()=>controller.abort();
 },[kind,people]);
 const selected=all.find(x=>x.id===selectedId);
 const selectedRoute=selected&&isRouteEntry(selected)?selected:null;
 useEffect(()=>{
  const controller=new AbortController();
  setTracks(NO_TRACKS);setTrackOwner(selectedRoute?.id??null);setTrackStatus(selectedRoute?'loading':'idle');
  if(selectedRoute)void loadActivityTrack(selectedRoute,controller.signal).then(rows=>{
   if(!controller.signal.aborted){setTracks(rows);setTrackStatus(rows.length?'ready':'missing');}
  }).catch(()=>{if(!controller.signal.aborted)setTrackStatus('missing');});
  return ()=>controller.abort();
 },[selectedRoute]);
 const categories=useMemo(()=>[...new Set(all.flatMap(x=>isRouteEntry(x)?[x.source]:x.roles))].sort((a,b)=>a.localeCompare(b,'it')),[all]);
 const filtered=useMemo(()=>{
  const q=normalize(query);
  return all.filter(x=>{
   const tokens=isRouteEntry(x)?[x.name,x.source,x.start,x.difficulty]:[x.name,...x.roles,...x.places,x.description];
   return (!source||(isRouteEntry(x)?x.source===source:x.roles.includes(source)))&&(!q||normalize(tokens.filter(Boolean).join(' ')).includes(q));
  }).sort((a,b)=>{
   if(sort!=='name'&&isRouteEntry(a)&&isRouteEntry(b)){
    const av=numeric(a[sort])?a[sort]!:Infinity,bv=numeric(b[sort])?b[sort]!:Infinity;
    if(av!==bv)return av-bv;
   }
   return a.name.localeCompare(b.name,'it');
  });
 },[all,query,source,sort]);
 const pins=useMemo<NaturalMapPoint[]>(()=>filtered.filter(isRouteEntry).map(row=>({slug:row.id,name:row.name,lng:row.coordinate[0],lat:row.coordinate[1],subtype:'route',gradeReported:row.difficulty})),[filtered]);
 function resetFilters(fn:()=>void){fn();setLimit(24);setSelectedId(null);setHovered(null);}
 const selectedPerson=selected&&!isRouteEntry(selected)?selected:null;
 const effectiveTrackStatus=selectedRoute&&trackOwner!==selectedRoute.id?'loading':trackStatus;
 const activeTrack=effectiveTrackStatus==='ready'?tracks:NO_TRACKS;
 const mapPins=selectedRoute&&activeTrack.length?[]:pins;
 const filters=<div className="cbv1-filters">
  <label>CERCA {people?'ALPINISTA':'PERCORSO'}<input type="search" value={query} onChange={e=>resetFilters(()=>setQuery(e.target.value))} placeholder={people?'Nome o luogo documentato':'Nome, luogo o difficoltà'}/></label>
  {categories.length>0&&<label>{people?'RUOLO':'FONTE'}<select value={source} onChange={e=>resetFilters(()=>setSource(e.target.value))}><option value="">Tutti</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select></label>}
  {!people&&<label>ORDINA<select value={sort} onChange={e=>resetFilters(()=>setSort(e.target.value as Sort))}><option value="name">Nome A–Z</option><option value="distance">Distanza crescente</option><option value="gain">Dislivello crescente</option></select></label>}
 </div>;
 return <AtlasShell layout="index" brand={<V1Brand/>} categories={<V1Categories active={kind}/>}
  floatingNavigation={<V1FloatingNavigation/>} railLabel={'Indice e filtri: '+title} stageLabel={people?'Repertorio biografico':'Mappa topografica dei percorsi documentati'}
  railFooter={<p className="cbv1-rail__source">Fonti documentate · <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a></p>}
  stage={people?<div className="cbv1-cai__stage">
   <span className="cbv1-cai__stage-eyebrow">ATLANTE / PERSONE</span><strong>{selectedPerson?.name??'ALPINISTI.'}</strong>
   <p>{selectedPerson?selectedPerson.roles.join(' · '):all.length.toLocaleString('it-IT')+' identità con ruoli documentati.'}</p>
   <small>{selectedPerson?'Le informazioni e i riferimenti di fonte sono nella scheda selezionata.':'Seleziona una persona per consultarne i dati. Nessuna posizione geografica è attribuita senza prova.'}</small>
  </div>:<div className="cbv1-explore__map">
   <AlpineAtlasMap places={NO_PLACES} kind="borgo" naturalPoints={mapPins} routes={activeTrack} height="100%"
    presentation="index" initialBasemap="topo" pitch={0} highlightedNaturalSlug={hovered} onNaturalHover={setHovered}
    onNaturalSelect={p=>setSelectedId(p.slug)} caption={selectedRoute?.name??title}/>
   {selectedRoute&&<aside className="cbv1-explore__preview" aria-label={'Selezionato: '+selectedRoute.name}>
    <button type="button" className="cbv1-explore__preview-close" aria-label="Chiudi anteprima" onClick={()=>setSelectedId(null)}>×</button>
    <span className="cbv1-explore__preview-eyebrow">{effectiveTrackStatus==='loading'?'CARICAMENTO GPX':effectiveTrackStatus==='ready'?'TRACCIA DOCUMENTATA':'ANTEPRIMA GPX NON DISPONIBILE'}</span>
    <strong>{selectedRoute.name}</strong><a href={directoryHref(selectedRoute.path)}>Apri scheda completa</a>
   </aside>}
  </div>}>
  <IndexTemplate title={title.toLocaleUpperCase('it-IT')+'.'} description={descriptions[kind]} filters={filters}
   headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / {people?'PERSONE':'PERCORSI'}</span>}
   items={filtered.slice(0,limit)} getKey={row=>row.id}
   emptyMessage={status==='loading'?'Caricamento delle schede…':status==='error'?'Indice non disponibile. Ricarica la pagina.':'Nessuna scheda corrisponde alla ricerca.'}
   resultLabel={count=>status==='ready'?count.toLocaleString('it-IT')+' di '+filtered.length.toLocaleString('it-IT')+' risultati':status==='loading'?'Caricamento…':''}
   renderRow={row=>{
    if(isRouteEntry(row)){
     const thumb=activityThumbnail(row);
     return <div className="cbv1-trek__row">
      <IndexResultRow href={directoryHref(row.path)} title={row.name} eyebrow={row.source.toLocaleUpperCase('it-IT')+' · GPX'}
       metrics={metricRows(row)} summary={row.start?'Partenza documentata: '+row.start:undefined}
       media={thumb?<RouteThumb route={thumb} schematicOnly animate={false} indexPreview/>:undefined} missingMediaLabel="Traccia GPX disponibile"
       highlighted={hovered===row.id||selectedId===row.id} onHighlight={a=>setHovered(a?row.id:null)}/>
      <button className="cbv1-trek__preview" type="button" onClick={()=>setSelectedId(row.id)} aria-label={'Mostra sulla mappa: '+row.name}>Mostra GPX sulla mappa</button>
     </div>;
    }
    return <div id={'wikidata-'+row.id.toLowerCase()}>
     <IndexResultRow title={row.name} eyebrow={row.roles.join(' · ').toLocaleUpperCase('it-IT')} summary={row.description}
      facts={row.places.length?'Luoghi documentati: '+row.places.join(', '):undefined}
      media={row.portrait?<img src={row.portrait.url} alt={row.name} loading="lazy" decoding="async"/>:undefined}
      mediaCaption={row.portrait?[row.portrait.author,row.portrait.licence].join(' · '):undefined}
      onActivate={()=>setSelectedId(selectedId===row.id?null:row.id)} actionLabel={'Informazioni su '+row.name} highlighted={selectedId===row.id}/>
     {selectedId===row.id&&<PersonEvidence person={row}/>}
    </div>;
   }}/>
  {filtered.length>limit&&<button className="cbv1-index__more" type="button" onClick={()=>setLimit(n=>n+24)}>Mostra altri risultati ({filtered.length-limit} rimanenti)</button>}
  {!people&&<p className="cbv1-explore__source">I punti rappresentano l’inizio della geometria di fonte, non attestano un accesso legale o la percorribilità attuale. Le difficoltà sono nelle scale originali.</p>}
 </AtlasShell>;
}
