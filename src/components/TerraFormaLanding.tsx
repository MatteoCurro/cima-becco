/** CimaBecco V1 home. Legacy CSS selectors are kept only for visual parity
 * with the approved prototype; the feed, GPX and geographic identities are real.
 * Do not introduce a second map engine or make up geographic connections. */
import {useEffect,useMemo,useState} from 'react';
import {SiteHeader} from './SiteChrome';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {loadRouteBySlug} from '../lib/routeTiles';
import {hasMapboxTiles} from '../map/mountainBasemap';
import {DATA_BASE} from '../lib/venues';
import {validHomeEditorialFeed,homeTerritoryForDay,romeDay,
  type HomeEditorialFeed,type HomeEditorialPlace} from '../lib/homeEditorial';
import type {Route} from '../types';
// Shared V1 map popup CSS is loaded even when home has no AtlasShell instance.
import '../cimabecco-v1/cimabecco-v1.css';

const NO_PLACES:never[]=[];
const fmt=(n:number)=>n.toLocaleString('it-IT',{maximumFractionDigits:1});
const href=(raw:string)=>raw.startsWith('http')?raw:'/'+raw.replace(/^\//,'');
const kinds:{field:'town'|'refuge'|'bivacco'|'summit';label:string;glyph:string}[]=[
  {field:'town',label:'PAESE',glyph:'◇'},
  {field:'refuge',label:'RIFUGIO',glyph:'⌂'},
  {field:'bivacco',label:'BIVACCO',glyph:'▱'},
  {field:'summit',label:'CIMA',glyph:'△'},
];
type FocusItem={slug:string;name:string;label:string;glyph:string;
  href:string;meta:string;lat?:number;lng?:number;cover?:HomeEditorialPlace['cover']};
function itemsFor(feed:HomeEditorialFeed|null,now:Date):FocusItem[]{
 const territory=feed?homeTerritoryForDay(feed,now):null;
 if(!territory)return [];
 const items:FocusItem[]=[];
 items.push({
   slug:'route:'+territory.route.slug,name:territory.route.name,
   label:'SENTIERO',glyph:'⌁',href:href(territory.route.href),
   meta:fmt(territory.route.distanceKm)+' km'+(territory.route.gainM!=null?' · +'+fmt(territory.route.gainM)+' m':''),
 });
 for(const {field,label,glyph} of kinds){
   const place=territory[field];
   if(!place)continue;
   items.push({slug:field+':'+place.slug,name:place.name,label,glyph,
     href:href(place.href),meta:place.elevationM!=null
       ?fmt(place.elevationM)+' m · '+territory.location:territory.location,
     lat:place.lat,lng:place.lng,cover:place.cover});
 }
 return items;
}
export function TerraFormaLanding({routes}:{routes:Route[]}){
 const [feed,setFeed]=useState<HomeEditorialFeed|null>(null);
 const [loaded,setLoaded]=useState(false);
 const [focusRoute,setFocusRoute]=useState<Route|null>(null);
 const [pitch3d,setPitch3d]=useState(hasMapboxTiles);
 const [hovered,setHovered]=useState<string|null>(null);
 const [camera,setCamera]=useState<{lat:number;lng:number}|null>(null);
 const [weather,setWeather]=useState<{temp:number;label:string}|null>(null);
 const [weatherError,setWeatherError]=useState(false);
 const now=useMemo(()=>new Date(),[]);
 const date=romeDay(now);
 useEffect(()=>{
   let active=true;
   fetch(DATA_BASE+'/home-editorial-v1.json')
     .then(response=>response.ok?response.json() as Promise<unknown>:null)
     .then(raw=>{if(active)setFeed(validHomeEditorialFeed(raw)?raw:null);})
     .catch(()=>{if(active)setFeed(null);})
     .finally(()=>{if(active)setLoaded(true);});
   return()=>{active=false;};
 },[]);
 const territory=feed?homeTerritoryForDay(feed,now):null;
 const focusItems=useMemo(()=>itemsFor(feed,now),[feed,now]);
 const focusPoints=useMemo<NaturalMapPoint[]>(()=>focusItems.flatMap(item=>
   item.lat!=null&&item.lng!=null
     ?[{slug:item.slug,name:item.name,lat:item.lat,lng:item.lng,subtype:item.label.toLowerCase()}]
     :[]),[focusItems]);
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
 const focusRoutes=useMemo<Route[]>(()=>focusRoute && (focusRoute.coordinates?.length??0)>1?[focusRoute]:[],[focusRoute]);
 const portrait=focusItems.find(item=>item.cover?.url&&item.lat!=null&&item.lng!=null);
 const v1=typeof document!=='undefined'&&document.documentElement.classList.contains('cb-cimabecco-v1');
 const focusCenter=territory?.center?{lat:territory.center.lat,lng:territory.center.lng,
   name:territory.title,icon:'◌'}:null;
 const roundedCamera=camera?{lat:Math.round(camera.lat*20)/20,lng:Math.round(camera.lng*20)/20}:null;
 useEffect(()=>{
   if(!roundedCamera)return;
   let active=true;const controller=new AbortController();
   const timer=setTimeout(()=>{
     const url='https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({
       latitude:String(roundedCamera.lat),longitude:String(roundedCamera.lng),
       current:'temperature_2m,weather_code',timezone:'auto',
     });
     void fetch(url,{signal:controller.signal}).then(response=>response.ok?response.json():null)
       .then(raw=>{
         if(!active)return;
         const temp=Number(raw?.current?.temperature_2m),code=Number(raw?.current?.weather_code);
         if(!Number.isFinite(temp)){setWeatherError(true);return;}
         setWeatherError(false);
         setWeather({temp,label:code>=71?'Neve':code>=51?'Pioggia':code>=45?'Nebbia':code<=3?'Sereno / variabile':'Variabile'});
       }).catch(()=>{if(active)setWeatherError(true);});
   },1600);
   return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[roundedCamera?.lat,roundedCamera?.lng]);
 return <div id="workspace" className="cb-tf-home">
   <aside id="sidebar" aria-label="Territorio del giorno">
     <SiteHeader center={null}/>
     <nav className="sideNav" aria-label="Navigazione rapida">
       <a className="navBtn active" href="/">Il territorio di oggi</a>
       <a className="navBtn" href="/#rifugi">Atlante</a>
       <a className="navBtn" href="/#routes">Sentieri</a>
       <span className="navSpacer"/>
       <a className="navIcon" href="/fonti-e-crediti/" title="Fonti dell'Atlante">ⓘ</a>
     </nav>
     <div id="scrollPane" className="scrollPane" tabIndex={0}>
       <section className="panelView" aria-label="Focus editoriale quotidiano">
         <div className="eyebrow">{date.label.toLocaleUpperCase('it-IT')} · OGNI GIORNO, UNA ZONA DIVERSA</div>
         <h1 className="editorialHero">{territory?territory.title:<>La montagna,<em> in primo piano.</em></>}</h1>
         <p className="lead">{territory
           ?'Una traccia, un paese e i luoghi documentati del territorio di '+territory.location+'.'
           :'Un territorio alla volta. Un percorso, un rifugio, una cima e i loro legami verificati.'}</p>
         <div className="introNote"><span className="tiltTag">NON SPIANA</span>
           <span>{territory?'Il focus reale del giorno · relazioni editoriali verificate':
             loaded?'Focus momentaneamente non disponibile':'Caricamento delle relazioni editoriali…'}</span>
         </div>
         <div className="sectionHead"><span className="eyebrow">
           IN QUESTO TERRITORIO / {focusItems.length||'—'}</span>
           <span className="topFigure">01 —</span></div>
         <div className="featuredList">
           {focusItems.map(item=><a key={item.slug} className="featuredItem"
             href={item.href} onMouseEnter={()=>setHovered(item.slug)}
             onMouseLeave={()=>setHovered(null)}
             onFocus={()=>setHovered(item.slug)} onBlur={()=>setHovered(null)}>
             <span className="featuredGlyph">{item.glyph}</span>
             <span><strong className="featuredName">{item.name}</strong>
               <small className="featuredMeta">{item.label} · {item.meta}</small></span>
             <span className="featuredArrow">↗</span>
           </a>)}
           {loaded&&!focusItems.length&&<p className="homeFoot">
             La selezione editoriale è temporaneamente indisponibile. Gli indici del sito restano consultabili.</p>}
         </div>
         <p className="homeFoot"><strong>Il territorio non è una lista casuale.</strong>
           {' '}La mappa mostra solo i punti effettivamente collegati dal focus.
           I tracciati sono rappresentati soltanto quando il GPX originale è disponibile.</p>
         <div className="homeSecondary">
           <a className="editorialLink" href="/#rifugi">Esplora tutti gli indici <span>↗</span></a>
           <a className="editorialLink muted" href="/#routes">Scopri i sentieri <span>⌁</span></a>
         </div>
       </section>
     </div>
     <footer className="sideFooter"><span>Dati editoriali Cima Becco · fuso Europe/Rome</span>
       <a className="footerAction" href="/#import">＋ Importa GPX</a></footer>
   </aside>
   <main id="mapPane" aria-label="Territorio del giorno sulla mappa">
     <AlpineAtlasMap places={NO_PLACES} kind="borgo" presentation="home" naturalPoints={focusPoints}
       routes={focusRoutes} selectedPoint={v1?null:focusCenter}
       naturalPreviewHref={v1?(point=>focusItems.find(item=>item.slug===point.slug)?.href??null):undefined}
       routePreviewHref={v1?(route=>focusItems.find(item=>item.slug==='route:'+route.slug)?.href??null):undefined}
       fitNaturalPoints maxFitNaturalZoom={13} initialPointZoom={11.5}
       highlightedNaturalSlug={hovered}
       initialBasemap={v1&&!hasMapboxTiles?'topo':'satellite'}
       pitch={pitch3d?(v1?61:57):0} onCameraSettled={setCamera}
       onNaturalSelect={item=>{const target=focusItems.find(x=>x.slug===item.slug);
         // Classic retains direct navigation; V1 always requires factual preview first.
         if(!v1&&target)window.location.assign(target.href);}}
       height="100%" caption={territory?.title||'Atlante delle Dolomiti'}/>
     <div id="mapTopBar">
       <span className="mapEyebrow">TERRITORIO / {pitch3d?'3D':'2D'}</span>
       <div className="mapTopActions"><div className="pillSwitch" role="group" aria-label="Proiezione">
         <button type="button" className={pitch3d?'active':''} aria-pressed={pitch3d}
           disabled={!hasMapboxTiles} title={!hasMapboxTiles?'Configura il token pubblico Mapbox per il rilievo DEM 3D':'Attiva il terreno 3D'}
           onClick={()=>setPitch3d(true)}>3D</button>
         <button type="button" className={!pitch3d?'active':''} aria-pressed={!pitch3d}
           onClick={()=>setPitch3d(false)}>2D</button>
       </div></div>
     </div>
     {portrait?.cover&&<a href={portrait.href} className="focusPhotoCard"
       style={{backgroundImage:'url('+JSON.stringify(portrait.cover.url)+')'}}>
       <small>{portrait.label} · FOTO VERIFICATA</small>
       <strong>{portrait.name}</strong>
       <p>Apri la scheda del luogo ↗</p></a>}
     <div id="mapBottom"><span className="cameraHint">TRASCINA PER ESPLORARE · SCORRI PER AVVICINARE</span>
       <div id="weatherChip">
         <span className="weatherIcon">{weather?.label==='Neve'?'❄':weather?.label==='Pioggia'?'☂':'☀'}</span>
         <div className="weatherCopy"><span className="weatherLabel">METEO · CENTRO DELLA CAMERA</span>
           <strong id="weatherValue">{weather?Math.round(weather.temp)+'° · '+weather.label:
             weatherError?'Servizio non disponibile':'In aggiornamento'}</strong>
           <span className="weatherSub">{roundedCamera
             ?roundedCamera.lat.toFixed(2)+'° N, '+roundedCamera.lng.toFixed(2)+'° E'
             :'Il meteo segue il centro della mappa'}</span>
         </div>
       </div>
     </div>
     <div className="miniLegend"><span className="legendSymbol">◌</span> Posizioni documentate · nessun percorso inventato</div>
   </main>
 </div>;
}
