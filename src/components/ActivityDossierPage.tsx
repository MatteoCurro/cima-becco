import {useExactEditorialDescription, ExactEditorialDescription} from './ExactEditorialDescription';
import {AtlasEditorialIntro} from './AtlasEditorialPublished';
import {SolarExposure} from './SolarExposure';
import {useEffect,useState} from 'react';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {DossierTemplate,type DossierSection,type DossierLink} from '../cimabecco-v1/DossierTemplate';
import {DetailFacts,DetailMetrics,type DetailMetric} from './DetailPrimitives';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {ElevationProfile} from './ElevationProfile';
import {MapContextLabel} from './MapContextLabel';
import {AtlasIcon} from './AtlasIcon';
import {activityDossierTarget,directoryHref,fetchActivityIndex,fetchRouteDossier,isRouteEntry,loadActivityTrack,type PersonIndexEntry,type RouteDossier} from '../lib/activityIndex';
import {ACTIVITY_DIRECTORIES,type ActivityDirectoryKind} from '../lib/exploreNavigation';
import {usePageTitle} from '../lib/pageTitle';
import type {Route} from '../types';
import type {AlpinePlace} from '../lib/alpinePlaces';

const NO_PLACES:AlpinePlace[]=[];
const NO_TRACKS:Route[]=[];
const metres=(n:number)=>Math.round(n).toLocaleString('it-IT')+' m';
const sectionTitle=(kind:ActivityDirectoryKind)=>ACTIVITY_DIRECTORIES.find(c=>c.id===kind)!.label;

function PersonDossier({person}:{person:PersonIndexEntry}){
 usePageTitle(person.name);
 const sections:DossierSection[]=[];
 if(person.bio)sections.push({id:'biografia',title:'Biografia',content:<p>{person.bio.text}</p>});
 const labels={born_in:'Paese natale documentato',resided_in:'Residenza storica documentata',worked_in:'Luogo di attività documentato'};
 const links:DossierLink[]=(person.relations??[]).map(r=>({
  id:r.type+':'+r.target.id,label:r.target.name,href:directoryHref(r.target.href),description:labels[r.type],
 }));
 const linkedNames=new Set((person.relations??[]).map(r=>r.target.name));
 const otherPlaces=person.places.filter(name=>!linkedNames.has(name));
 if(otherPlaces.length)sections.push({id:'luoghi',title:links.length?'Altri luoghi citati':'Luoghi documentati',
  content:<ul>{otherPlaces.map(place=><li key={place}>{place}</li>)}</ul>});
 return <DossierPageShell category="alpinisti" backHref={directoryHref('/alpinisti/')} backLabel="Tutti gli alpinisti" stageLabel="Ritratto e identità documentata" scrollStage={false}
  stage={<div className="cbv1-profile__stage">{person.portrait&&<img className="cbv1-profile__cover" src={person.portrait.url} alt={'Ritratto di '+person.name}/>}<span className="cbv1-profile__stage-kicker">ATLANTE / PERSONE</span><strong>{person.name}</strong><p>{person.roles.join(' · ')}</p></div>}>
  <DossierTemplate eyebrow="ALPINISTI" title={person.name} summary={<AtlasEditorialIntro category="person" fallback={person.editorialDescription||person.description}/>}
   metrics={<DetailFacts rows={[{label:'Ruoli',value:person.roles.join(' · ')}]}/>}
   sections={sections} related={links}/>
 </DossierPageShell>;
}

function RouteDossierContents({entry,kind}:{entry:RouteDossier;kind:ActivityDirectoryKind}){
 usePageTitle(entry.name);
 const approved=useExactEditorialDescription(kind==='itinerari'?'itinerary':kind==='sci-alpinismo'?'ski':'alpine',entry.path);
 const [tracks,setTracks]=useState<Route[]>(NO_TRACKS);
 const [status,setStatus]=useState<'loading'|'ready'|'missing'>('loading');
 const [cursor,setCursor]=useState<[number,number]|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void loadActivityTrack(entry,controller.signal).then(result=>{
   if(!controller.signal.aborted){setTracks(result);setStatus(result.length?'ready':'missing');}
  }).catch(()=>{if(!controller.signal.aborted)setStatus('missing');});
  return()=>controller.abort();
 },[entry]);
 const metrics:DetailMetric[]=[];
 if(typeof entry.distance==='number')metrics.push({label:'Distanza',value:(entry.distance/1000).toLocaleString('it-IT',{maximumFractionDigits:2})+' km',icon:'route'});
 if(typeof entry.gain==='number')metrics.push({label:'Dislivello +',value:metres(entry.gain),icon:'elevation-up'});
 if(typeof entry.loss==='number')metrics.push({label:'Dislivello −',value:metres(entry.loss),icon:'elevation-down'});
 const primary=entry.technical.find(x=>x.label===(kind==='itinerari'?'Scala escursionistica':kind==='sci-alpinismo'?'Difficoltà sciistica':'Difficoltà alpinistica'));
 if(primary)metrics.push({label:primary.label,value:primary.value,icon:'mountain'});
 const technical=entry.technical.filter(x=>x!==primary);
 const sections:DossierSection[]=[];
 if(technical.length)sections.push({id:'dati-tecnici',title:'Dati tecnici',content:<DetailFacts rows={technical}/>});
 if(entry.sourceFacts.length)sections.push({id:'dati-riportati',title:'Dati dichiarati',content:<DetailFacts rows={entry.sourceFacts}/>});
 if(tracks.length)sections.unshift({id:'sole-ombra',title:'Sole e ombra',content:<>{tracks.map((track,i)=><SolarExposure key={track.slug} points={track.coordinates} context={tracks.length>1?'Segmento '+(i+1)+' della traccia.':undefined}/>)}</>});
 const profile=tracks.filter(t=>t.elevationAvailable);
 if(profile.length)sections.unshift({id:'altimetria',title:'Profilo altimetrico',content:<>{tracks.length>1&&<p>Segmenti separati: nessun collegamento artificiale tra le parti.</p>}{tracks.map((track,i)=>track.elevationAvailable?<section key={track.slug}>{tracks.length>1&&<h3>Segmento {i+1}</h3>}<ElevationProfile points={track.coordinates} onHoverIndex={index=>{const p=index===null?null:track.coordinates[index];setCursor(p?[p[0],p[1]]:null);}}/></section>:null)}</>});
 if(status==='loading'||status==='missing')sections.push({id:'tracciato',title:'Tracciato GPX',content:<p>{status==='loading'?'Caricamento della traccia…':'Anteprima cartografica non disponibile.'}</p>});
 return <DossierPageShell category={kind} editorialDescriptionInBody={Boolean(approved)} backHref={directoryHref('/'+kind+'/')} backLabel={'Tutti i percorsi · '+sectionTitle(kind)} stageLabel="Traccia cartografica" railLabel="Dossier del percorso"
  stage={<div className="cbv1-detail-map"><MapContextLabel kicker="MAPPA DEL PERCORSO" title={entry.name}/>
   <AlpineAtlasMap places={NO_PLACES} kind="borgo" presentation="detail" pitch={0} initialBasemap="topo"
    routes={tracks} height="100%" caption={entry.name} hoverPoint={cursor}
    selectedPoint={status==='ready'?null:{lat:entry.coordinate[1],lng:entry.coordinate[0],name:'Inizio traccia'}}/>
  </div>}>
  <DossierTemplate eyebrow={sectionTitle(kind).toLocaleUpperCase('it-IT')} title={entry.name} summary={approved?<ExactEditorialDescription data={approved}/>:undefined}
   metrics={<DetailMetrics items={metrics} label="Metriche geometriche"/>}
   actions={entry.gpxPath&&<a className="cbv1-action-primary" href={directoryHref('/'+entry.gpxPath)} download><AtlasIcon name="route"/> Scarica GPX</a>}
   sections={sections}/>
 </DossierPageShell>;
}

type Target=NonNullable<ReturnType<typeof activityDossierTarget>>;
function ActivityDossierLoader({target}:{target:Target}){
 const {kind,path,personId}=target;
 const [result,setResult]=useState<RouteDossier|PersonIndexEntry|null>(null);
 const [status,setStatus]=useState<'loading'|'ready'|'missing'|'error'>('loading');
 useEffect(()=>{
  const controller=new AbortController();
  const promise=kind==='alpinisti'?fetchActivityIndex(kind,controller.signal).then(rows=>rows.find((r):r is PersonIndexEntry=>!isRouteEntry(r)&&r.id===personId)??null):fetchRouteDossier(kind,path,controller.signal);
  void promise.then(row=>{if(!controller.signal.aborted){setResult(row);setStatus(row?'ready':'missing');}}).catch(()=>{if(!controller.signal.aborted)setStatus('error');});
  return()=>controller.abort();
 },[kind,path,personId]);
 if(result)return isRouteEntry(result)?<RouteDossierContents key={result.id} entry={result as RouteDossier} kind={kind}/>:<PersonDossier key={result.id} person={result}/>;
 const message=status==='loading'?'Caricamento della scheda…':status==='error'?'Scheda temporaneamente non disponibile.':'Scheda non disponibile.';
 return <DossierPageShell category={kind} backHref={directoryHref('/'+kind+'/')} backLabel={sectionTitle(kind)} stage={<div className="cbv1-profile__stage"><strong>{sectionTitle(kind)}</strong></div>}><p role="status">{message}</p></DossierPageShell>;
}
export function ActivityDossierPage(){
 const [target,setTarget]=useState(()=>activityDossierTarget(window.location.pathname,window.location.hash,import.meta.env.BASE_URL));
 useEffect(()=>{const update=()=>setTarget(activityDossierTarget(window.location.pathname,window.location.hash,import.meta.env.BASE_URL));window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
 if(!target)return null;
 return <ActivityDossierLoader key={target.path+':'+(target.personId??'')} target={target}/>;
}
