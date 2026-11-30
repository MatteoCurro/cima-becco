import {useEffect,useMemo,useState} from 'react';
import {approvedToposForRoutes,commonsPhotoSrc,type ApprovedTopoCatalog,
  type ApprovedTopoPhoto,type ApprovedTopoRoute} from '../lib/climbingPhotoTopos';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {ClimbingTopoAuthoring} from './ClimbingTopoAuthoring';
import './climbingPhotoTopos.css';

type Props={catalog:ApprovedTopoCatalog|null;routeIds:readonly string[];
  openRoute?:(id:string)=>void;focusedRouteId?:string|null;
  availableRoutes?:readonly CuratedClimbingRow[];
  userId?:string|null;onSignIn?:()=>void;};
const point=(x:number,y:number)=>({x:x*1000,y:y*1000});
const markerTitle:Record<string,string>={
  A:'Sosta segnata nella fonte',B:'Spit segnalato nella fonte',
  P:'Chiodo segnalato nella fonte',S:'Cordino segnalato nella fonte',
  U:'Linea incompleta nella fonte'
};
function PhotoTopo({photo,openRoute,focusedRouteId,availableRoutes,userId,onSignIn}:{
  photo:ApprovedTopoPhoto;openRoute?:(id:string)=>void;focusedRouteId?:string|null;
  availableRoutes?:readonly CuratedClimbingRow[];
  userId?:string|null;onSignIn?:()=>void;
}){
  const [selected,setSelected]=useState(photo.routes[0]?.curatedRouteId??'');
  const [broken,setBroken]=useState(false);
  const [imageReady,setImageReady]=useState(false);
  // PhotoTopo is keyed by commonsFile, so new files create fresh state.
  // Resetting imageReady in a post-mount effect races the cached image onLoad.
  // In particular, fast Commons images could become stuck on the loading screen.
  const active=photo.routes.find(r=>r.curatedRouteId===selected)??photo.routes[0];
  const visible=useMemo(()=>active?[active,...photo.routes.filter(r=>r!==active)]:photo.routes,
    [active,photo.routes]);
  useEffect(()=>{
    if(focusedRouteId&&photo.routes.some(r=>r.curatedRouteId===focusedRouteId))
      setSelected(focusedRouteId);
  },[focusedRouteId,photo.routes]);
  useEffect(()=>setSelected(photo.routes[0]?.curatedRouteId??''),
    [photo.commonsFile,photo.routes[0]?.curatedRouteId]);
  return <div className="cb-photo-topo">
    <div className={"cb-photo-topo-stage"+(!imageReady&&!broken?" is-loading":"")}>
      {broken?
        <p role="status">Fotografia attualmente non disponibile su Wikimedia Commons.</p>:
        <>
          <img loading="eager" decoding="async"
            src={commonsPhotoSrc(photo.commonsFile,960)}
            alt={'Foto topo: '+photo.commonsFile.replace(/_/g,' ')}
            onLoad={()=>setImageReady(true)}
            onError={()=>{setBroken(true);setImageReady(false);}}/>
          {!imageReady&&<p className="cb-photo-topo-loading" role="status">
            Caricamento della fotografia e dei tracciati…
          </p>}
          {imageReady&&<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"
            className="cb-photo-topo-overlay" aria-hidden="true">
            {visible.slice().reverse().map((r:ApprovedTopoRoute)=>{
              const chosen=r.curatedRouteId===active?.curatedRouteId;
              const coords=r.points.map(p=>point(p.x,p.y));
              return <g key={r.curatedRouteId} className={chosen?'is-chosen':''}>
                {coords.slice(1).map((b,i)=>{
                  const a=coords[i];
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke="#131a13" strokeWidth={chosen?9:7}
                    strokeLinecap="round" strokeDasharray={r.points[i].dottedNext?'11 11':undefined}
                    opacity={chosen?0.94:0.55}/>;
                })}
                {coords.slice(1).map((b,i)=>{
                  const a=coords[i];
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke={chosen?'#f7d563':'#f5eee3'} strokeWidth={chosen?5.5:3}
                    strokeLinecap="round" strokeDasharray={r.points[i].dottedNext?'11 11':undefined}
                    opacity={chosen?1:0.65}/>;
                })}
                {chosen&&r.points.map((p,i)=>p.marker?
                  <g key={i}>
                    <circle cx={coords[i].x} cy={coords[i].y} r={12}
                      fill="#173f34" stroke="#fff" strokeWidth={3}/>
                    <text x={coords[i].x} y={coords[i].y+5}
                      fill="#fff" textAnchor="middle" fontSize={14} fontWeight={700}>
                      {p.marker}
                    </text>
                  </g>:null)}
              </g>;
            })}
          </svg>}
        </>
      }
    </div>
    <div className="cb-photo-topo-controls">
      <div>
        <strong>Vie sulla fotografia</strong>
        <small>{photo.routes.length} {photo.routes.length===1?'via tracciata':'vie tracciate'} · Wikimedia Commons</small>
      </div>
      <div className="cb-photo-topo-routes" role="group" aria-label="Seleziona la via evidenziata">
        {photo.routes.map(route=><button type="button" key={route.curatedRouteId}
          aria-pressed={active?.curatedRouteId===route.curatedRouteId}
          onClick={()=>setSelected(route.curatedRouteId)}>
          {route.name||'Via senza nome'}{route.gradeReported?' · '+route.gradeReported:''}
        </button>)}
      </div>
      {active&&<div className="cb-photo-topo-selected">
        <span>{active.name||'Via documentata'} {active.gradeReported?' · '+active.gradeReported:''}</span>
        {openRoute&&<button type="button" onClick={()=>openRoute(active.curatedRouteId)}>Apri scheda via</button>}
      </div>}
      <p className="cb-photo-topo-attribution">
        Foto: <a href={photo.media.sourcePageUrl} target="_blank" rel="noopener noreferrer">{photo.media.author}</a>
        {' '}· <a href={photo.media.licenseUrl} target="_blank" rel="noopener noreferrer">{photo.media.license}</a>
        {' '}· Tracciati: <a href="https://www.openstreetmap.org/copyright"
          target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors (ODbL)</a>
      </p>
      <small>Linee e marcatori sono annotazioni fotografiche OSM, non rilievi GPS né verifiche della chiodatura.
        {active?.points.some(p=>p.marker)&&' A=sosta · B=spit · P=chiodo · S=cordino · U=incompleta.'}
        {' '}Crediti nella pagina Fonti e crediti.</small>
      {active?.points.some(p=>p.marker)&&<ul className="sr-only">
        {active.points.filter(p=>p.marker).map((p,i)=><li key={i}>{markerTitle[p.marker!]}</li>)}
      </ul>}
      {availableRoutes&&onSignIn&&<ClimbingTopoAuthoring photo={photo}
        routes={availableRoutes} userId={userId??null} onSignIn={onSignIn}/>}
    </div>
  </div>;
}
/** Show only G1 manually verified OSM<->curated route associations. */
export function ClimbingPhotoTopos({catalog,routeIds,openRoute,focusedRouteId,
  availableRoutes,userId,onSignIn}:Props){
  const photos=approvedToposForRoutes(catalog,routeIds);
  if(!photos.length)return null;
  return <section className="cb-photo-topo-section" aria-label="Foto topo delle vie">
    <h3>Le vie sulla roccia</h3>
    <p>Fotografie reali con i tracciati delle vie già documentati e verificati.</p>
    <div className="cb-photo-topo-gallery">
      {photos.map(p=><PhotoTopo key={p.commonsFile} photo={p} openRoute={openRoute}
        focusedRouteId={focusedRouteId} availableRoutes={availableRoutes}
        userId={userId} onSignIn={onSignIn}/>)}
    </div>
  </section>;
}
