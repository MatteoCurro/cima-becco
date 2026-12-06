import { AtlasIcon } from './AtlasIcon';
/** Daily territorial editorial on the canonical shell. Real geographic data only. */
import {useEffect,useMemo,useState} from 'react';
import {AtlasShell, V1Brand, V1FloatingNavigation} from '../cimabecco-v1';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {loadRouteBySlug} from '../lib/routeTiles';
import {FaIcon, type FaIconName} from './FaIcon';
import {hasMapboxTiles,type MountainBasemap} from '../map/mountainBasemap';
import {parseHomeMapWeather,type HomeMapWeather} from '../lib/homeMapWeather';
import {DATA_BASE} from '../lib/venues';
import {validHomeEditorialFeed,homeTerritoryForDay,romeDay,
  type HomeEditorialFeed,type HomeEditorialPlace} from '../lib/homeEditorial';
import type {Route} from '../types';
import type {FocusPilotAtlasScene} from '../map/focusPilotAtlasScene';
import type {FocusPixelRect} from '../map/homeFocusViewport';
// Shared V1 map popup CSS is loaded even when home has no AtlasShell instance.
import '../cimabecco-v1/theme/theme.scss';

const NO_PLACES:never[]=[];
const WEATHER_CACHE_MS=9*60_000;
const weatherCache=new Map<string,{data:HomeMapWeather;stored:number}>();
const fmt=(n:number)=>n.toLocaleString('it-IT',{maximumFractionDigits:1});
const href=(raw:string)=>raw.startsWith('http')?raw:'/'+raw.replace(/^\//,'');
const kinds:{field:'town'|'refuge'|'bivacco'|'summit';label:string;icon:FaIconName}[]=[
  {field:'town',label:'PAESE',icon:'location-dot'},
  {field:'refuge',label:'RIFUGIO',icon:'house'},
  {field:'bivacco',label:'BIVACCO',icon:'tent'},
  {field:'summit',label:'CIMA',icon:'mountain'},
];
type FocusItem={slug:string;name:string;label:string;icon:FaIconName;
  href:string;meta:string;lat?:number;lng?:number;cover?:HomeEditorialPlace['cover']};
function itemsFor(feed:HomeEditorialFeed|null,now:Date):FocusItem[]{
 const territory=feed?homeTerritoryForDay(feed,now):null;
 if(!territory)return [];
 const items:FocusItem[]=[];
 items.push({
   slug:'route:'+territory.route.slug,name:territory.route.name,
   label:'SENTIERO',icon:'route',href:href(territory.route.href),
   meta:fmt(territory.route.distanceKm)+' km'+(territory.route.gainM!=null?' · +'+fmt(territory.route.gainM)+' m':''),
 });
 for(const {field,label,icon} of kinds){
   const place=territory[field];
   if(!place)continue;
   items.push({slug:field+':'+place.slug,name:place.name,label,icon,
     href:href(place.href),meta:place.elevationM!=null
       ?fmt(place.elevationM)+' m · '+territory.location:territory.location,
     lat:place.lat,lng:place.lng,cover:place.cover});
 }
 return items;
}
const PILOT_ICONS:Readonly<Record<string,FaIconName>>={
 rifugio:'house',bivacco:'tent',cima:'mountain',paese:'location-dot',falesia:'mountain',palestra:'location-dot',
};
function pilotItems(scene:FocusPilotAtlasScene):FocusItem[]{
 const places=scene.points.flatMap(point=>{
   const href=scene.pointLinks.get(point.slug);
   if(!href)return [];
   return [{...point,href,label:point.subtype.toLocaleUpperCase('it-IT'),
     icon:PILOT_ICONS[point.subtype]??'location-dot',meta:''}];
 });
 return [...places,...scene.routes.flatMap(route=>{
   const href=scene.routeLinks.get(route.slug);
   if(!href)return [];
   return [{slug:'route:'+route.slug,name:route.name,label:'SENTIERO',icon:'route' as const,href,
     meta:Number.isFinite(route.distanceM)&&route.distanceM>0?fmt(route.distanceM/1000)+' km':''}];
 })];
}
function pilotSafeArea(r:FocusPixelRect):FocusPixelRect{
 return {left:r.left+16,top:r.top+16,right:r.right-16,bottom:r.bottom-16};
}
/** A resolved pilot scene is passed explicitly by a rehearsal. No date or fetch
 * is configured here; normal mounts keep the published V1 feed and appearance. */
export function HomeV1({routes,pilotScene=null}:{routes:Route[];pilotScene?:FocusPilotAtlasScene|null}){
 const [feed,setFeed]=useState<HomeEditorialFeed|null>(null);
 const [loaded,setLoaded]=useState(false);
 const [focusRoute,setFocusRoute]=useState<Route|null>(null);
 const [pitch3d,setPitch3d]=useState(true);
 const [basemap,setBasemap]=useState<MountainBasemap>(hasMapboxTiles?'satellite':'topo');
 const [terrainAvailable,setTerrainAvailable]=useState(true);
 const [hovered,setHovered]=useState<string|null>(null);
 const [camera,setCamera]=useState<{lat:number;lng:number}|null>(null);
 const [weatherState,setWeatherState]=useState<{key:string;data:HomeMapWeather|null;error?:boolean}|null>(null);
 const [lastGoodAtmosphere,setLastGoodAtmosphere]=useState<HomeMapWeather|null>(null);
 const now=useMemo(()=>new Date(),[pilotScene?.id]);
 const date=romeDay(now);
 const hasPilot=pilotScene!==null;
 useEffect(()=>{
   if(hasPilot)return;
   let active=true;
   fetch(DATA_BASE+'/home-editorial-v1.json')
     .then(response=>response.ok?response.json() as Promise<unknown>:null)
     .then(raw=>{if(active)setFeed(validHomeEditorialFeed(raw)?raw:null);})
     .catch(()=>{if(active)setFeed(null);})
     .finally(()=>{if(active)setLoaded(true);});
   return()=>{active=false;};
 },[hasPilot]);
 const territory=!hasPilot&&feed?homeTerritoryForDay(feed,now):null;
 const focusItems=useMemo(()=>pilotScene?pilotItems(pilotScene):itemsFor(feed,now),[pilotScene,feed,now]);
 const focusPoints=useMemo<NaturalMapPoint[]>(()=>pilotScene?.points??focusItems.flatMap(item=>
   item.lat!=null&&item.lng!=null
     ?[{slug:item.slug,name:item.name,lat:item.lat,lng:item.lng,subtype:item.label.toLowerCase()}]
     :[]),[pilotScene,focusItems]);
 const selectedRoute=routes.find(route=>route.slug===territory?.route.slug);
 useEffect(()=>{
   let active=true;
   setFocusRoute(selectedRoute??null);
   if(!territory?.route.slug||selectedRoute)return;
   void loadRouteBySlug(territory.route.slug)
     .then(route=>{if(active)setFocusRoute(route??null);})
     .catch(()=>{if(active)setFocusRoute(null);});
   return()=>{active=false;};
 },[territory?.route.slug,selectedRoute]);
 const focusRoutes=useMemo<Route[]>(()=>pilotScene?.routes??(focusRoute && (focusRoute.coordinates?.length??0)>1?[focusRoute]:[]),[pilotScene,focusRoute]);
 const portrait=focusItems.find(item=>item.cover?.url&&item.lat!=null&&item.lng!=null);
 // Match AlpineAtlasMap's simplified raster center when WebGL is unavailable.
 const fallbackRoutePoint=focusRoutes.find(route=>route.coordinates.length)?.coordinates[0];
 const weatherCenter=terrainAvailable?camera:focusPoints[0]??(fallbackRoutePoint
   ?{lat:fallbackRoutePoint[1],lng:fallbackRoutePoint[0]}:{lat:46.62,lng:12.05});
 const cameraLat=weatherCenter?Math.round(weatherCenter.lat*20)/20:null;
 const cameraLng=weatherCenter?Math.round(weatherCenter.lng*20)/20:null;
 const weatherKey=cameraLat!==null&&cameraLng!==null?cameraLat.toFixed(2)+':'+cameraLng.toFixed(2):null;
 const activeObservation=weatherState?.key===weatherKey?weatherState:null;
 const weather=activeObservation?.data;
 useEffect(()=>{
   if(!weatherKey||cameraLat===null||cameraLng===null)return;
   let stopped=false,controller:AbortController|null=null;
   let timer:number;
   let deadline:number|undefined;
   let failures=0;
   const refresh=async()=>{
     const hit=weatherCache.get(weatherKey);
     const age=hit?Date.now()-hit.stored:Infinity;
     if(hit&&age<WEATHER_CACHE_MS){
       setWeatherState({key:weatherKey,data:hit.data});
       setLastGoodAtmosphere(hit.data);
       timer=window.setTimeout(refresh,WEATHER_CACHE_MS-age);
       return;
     }
     setWeatherState({key:weatherKey,data:null});
     controller=new AbortController();
     const request=controller;
     deadline=window.setTimeout(()=>request.abort(),failures?4500:4000);
     const url='https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({
       latitude:String(cameraLat),longitude:String(cameraLng),
       current:'temperature_2m,weather_code,precipitation,snowfall,is_day',
       daily:'sunrise,sunset',forecast_days:'1',timezone:'auto',
     });
     try{
       const response=await fetch(url,{signal:controller.signal});
       if(!response.ok)throw new Error('Dati meteo non raggiungibili');
       const data=parseHomeMapWeather(await response.json());
       if(!data)throw new Error('Condizioni attuali non disponibili');
       if(stopped)return;
       if(weatherCache.size>=24&&!weatherCache.has(weatherKey)){
         const oldest=weatherCache.keys().next().value;
         if(oldest!==undefined)weatherCache.delete(oldest);
       }
       weatherCache.set(weatherKey,{data,stored:Date.now()});
       failures=0;
       setWeatherState({key:weatherKey,data});
       setLastGoodAtmosphere(data);
     }catch{
       if(stopped)return;
       if(++failures<2){
         timer=window.setTimeout(refresh,1800);
         return;
       }
       setWeatherState({key:weatherKey,data:null,error:true});
       setLastGoodAtmosphere(null);
     }finally{clearTimeout(deadline);}
     timer=window.setTimeout(refresh,failures?60_000:WEATHER_CACHE_MS);
   };
   timer=window.setTimeout(refresh,1600);
   return()=>{stopped=true;clearTimeout(timer);clearTimeout(deadline);controller?.abort();};
 },[cameraLat,cameraLng,weatherKey]);
 const categories=<nav className="sideNav cb-row cb-align-center" aria-label="Navigazione rapida">
       <a className="navBtn active" href="/">Il territorio di oggi</a>
       <a className="navBtn" href="/#rifugi">Atlante</a>
       <a className="navBtn" href="/#routes">Sentieri</a>
       <span className="navSpacer"/>
       <a className="navIcon" href="/catalogo/" title="Catalogo completo" aria-label="Catalogo completo"><FaIcon name="book-open" size={17}/></a>
       <a className="navIcon" href="/fonti-e-crediti/" title="Fonti dell'Atlante" aria-label="Fonti dell'Atlante"><AtlasIcon name="info" size={17}/></a>
     </nav>;
 const editorial=<section className="panelView" aria-label="Focus editoriale quotidiano">
         <div className="eyebrow">{date.label.toLocaleUpperCase('it-IT')} · OGNI GIORNO, UNA ZONA DIVERSA</div>
         <h1 className="editorialHero">{pilotScene?.title??territory?.title??<>La montagna,<em> in primo piano.</em></>}</h1>
         <p className="lead">{hasPilot?'Una selezione di luoghi e itinerari documentati.':territory
           ?'Una traccia, un paese e i luoghi documentati del territorio di '+territory.location+'.'
           :'Un territorio alla volta. Un percorso, un rifugio, una cima e i loro legami verificati.'}</p>
         <div className="introNote cb-row cb-align-center cb-gap-3 cb-wrap"><span className="tiltTag">NON SPIANA</span>
           <span>{hasPilot?'Focus in prova · relazioni editoriali verificate':territory?'Il focus reale del giorno · relazioni editoriali verificate':
             loaded?'Focus momentaneamente non disponibile':'Caricamento delle relazioni editoriali…'}</span>
         </div>
         <div className="sectionHead cb-row cb-align-center cb-justify-between cb-gap-2"><span className="eyebrow">
           IN QUESTO TERRITORIO / {focusItems.length||'—'}</span>
           <span className="topFigure">01 —</span></div>
         <div className="featuredList">
           {focusItems.map(item=><a key={item.slug} className="featuredItem"
             href={item.href} onMouseEnter={()=>setHovered(item.slug)}
             onMouseLeave={()=>setHovered(null)}
             onFocus={()=>setHovered(item.slug)} onBlur={()=>setHovered(null)}>
             <FaIcon name={item.icon} size={19} className="featuredGlyph"/>
             <span className="featuredCopy"><strong className="featuredName">{item.name}</strong>
               <small className="featuredMeta">{item.label}{item.meta?' · '+item.meta:''}</small></span>
             <FaIcon name="arrow-right" size={17} className="featuredArrow"/>
           </a>)}
           {loaded&&!focusItems.length&&<p className="homeFoot">
             La selezione editoriale è temporaneamente indisponibile. Gli indici del sito restano consultabili.</p>}
         </div>
         <p className="homeFoot"><strong>Il territorio non è una lista casuale.</strong>
           {' '}La mappa mostra solo i punti effettivamente collegati dal focus.
           I tracciati sono rappresentati soltanto quando il GPX originale è disponibile.</p>
         <div className="homeSecondary">
           <a className="editorialLink cb-row cb-align-center cb-justify-between cb-gap-3" href="/#rifugi">Esplora tutti gli indici <FaIcon name="arrow-right" size={17}/></a>
           <a className="editorialLink muted cb-row cb-align-center cb-justify-between cb-gap-3" href="/#routes">Scopri i sentieri <FaIcon name="arrow-right" size={17}/></a>
         </div>
       </section>;
 const footer=<div className="sideFooter cb-row cb-align-center cb-justify-between"><span>Dati editoriali Cima Becco · fuso Europe/Rome</span>
       <a className="footerAction" href="/#import"><AtlasIcon name="plus" size={13}/> Importa GPX</a></div>;
 const stage=<div className={'cbv1-home-map'+(hasPilot?' cbv1-home-map--focus-weather-band':'')} aria-label="Territorio del giorno sulla mappa">
     <AlpineAtlasMap places={NO_PLACES} kind="borgo" presentation="home" naturalPoints={focusPoints}
       routes={focusRoutes} selectedPoint={null}
       focusCameraProfile={pilotScene?.request} focusPixelSafeArea={hasPilot?pilotSafeArea:undefined}
       naturalPreviewHref={point=>focusItems.find(item=>item.slug===point.slug)?.href??null}
       routePreviewHref={route=>focusItems.find(item=>item.slug==='route:'+route.slug)?.href??null}
       fitNaturalPoints maxFitNaturalZoom={13} initialPointZoom={11.5}
       highlightedNaturalSlug={hovered}
       initialBasemap={hasMapboxTiles?'satellite':'topo'} controlledHomeBasemap={basemap}
       onHomeBasemapChange={setBasemap} onHomeProjectionChange={setPitch3d}
       homeAtmosphere={lastGoodAtmosphere}
       pitch={pitch3d&&terrainAvailable?61:0} onCameraSettled={setCamera}
       onWebglUnavailable={()=>setTerrainAvailable(false)}
       height="100%" caption={pilotScene?.title??territory?.title??'Atlante delle Dolomiti'}/>
     {portrait?.cover&&<a href={portrait.href} className="focusPhotoCard"
       style={{backgroundImage:'url('+JSON.stringify(portrait.cover.url)+')'}}>
       <small>{portrait.label} · FOTO VERIFICATA</small>
       <strong>{portrait.name}</strong>
       <p>Apri la scheda del luogo <FaIcon name="arrow-right" size={14}/></p></a>}
     <div id="mapBottom">
       <div id="weatherChip" title="Condizioni attuali stimate da Open-Meteo al centro della mappa, non una previsione sul percorso.">
         <span className="weatherIcon"><AtlasIcon name={weather?.mode==='snow'?'snow':weather?.mode==='rain'?'rain':weather?'sun':'info'} size={24}/></span>
         <div className="weatherCopy"><span className="weatherLabel">METEO · CENTRO DELLA CAMERA</span>
           <strong id="weatherValue" aria-live="polite">{weather?Math.round(weather.temp)+'° · '+weather.label:
             activeObservation?.error?'Servizio non disponibile':'In aggiornamento'}</strong>
           <span className="weatherSub">
             {cameraLat!==null&&cameraLng!==null
               ?cameraLat.toFixed(2)+'° N, '+cameraLng.toFixed(2)+'° E'
               :'Il meteo segue il centro della mappa'}
             {weather?.localTime&&<span className="weatherLocalTime">{weather.localTime} locale</span>}
           </span>
         </div>
       </div>
     </div>
   </div>;
 return <AtlasShell layout="index" className="cbv1-home" brand={<V1Brand/>}
   categories={categories} floatingNavigation={<V1FloatingNavigation/>}
   stage={stage} stageLabel="Territorio del giorno sulla mappa" railLabel="Territorio del giorno"
   railFooter={footer}>{editorial}</AtlasShell>;
}

