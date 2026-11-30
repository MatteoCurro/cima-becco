import {useEffect,useMemo,useState} from 'react';
import {approvedToposForRoutes,commonsPhotoSrc,type ApprovedTopoCatalog,
  type ApprovedTopoPhoto,type ApprovedTopoRoute} from '../lib/climbingPhotoTopos';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {ClimbingTopoEditorV2} from './ClimbingTopoEditorV2';
import {coverSrc,type ApprovedClimbingCover} from '../lib/climbingCoverPhotos';
import './climbingPhotoTopos.css';

type Props={catalog:ApprovedTopoCatalog|null;routeIds:readonly string[];
  openRoute?:(id:string)=>void;focusedRouteId?:string|null;
  availableRoutes?:readonly CuratedClimbingRow[];
  userId?:string|null;onSignIn?:()=>void;extraCover?:ApprovedClimbingCover;};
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
  const [hovered,setHovered]=useState<string|null>(null);
  const [broken,setBroken]=useState(false);
  const [imageReady,setImageReady]=useState(false);
  const [editing,setEditing]=useState(false);
  const active=photo.routes.find(r=>r.curatedRouteId===selected)??photo.routes[0];
  const displayRoute=photo.routes.find(r=>r.curatedRouteId===hovered)??active;
  const visible=useMemo(()=>active?[active,...photo.routes.filter(r=>r!==active)]:photo.routes,
    [active,photo.routes]);
  // Allow an existing vetted route from the same sector to be annotated on the
  // CURRENT photo, but never create an unreviewed public route identity.
  const choices=useMemo(()=>{
    const rows=availableRoutes??[];
    const byId=new Map(rows.map(r=>[r.id,r]));
    const pictured=new Set(photo.routes.map(r=>r.curatedRouteId));
    const sectors=new Set(photo.routes.map(r=>byId.get(r.curatedRouteId)?.parentId).filter(Boolean));
    const candidates=rows.filter(r=>pictured.has(r.id)||(r.parentId&&sectors.has(r.parentId)));
    return candidates.length?candidates:rows.filter(r=>pictured.has(r.id));
  },[availableRoutes,photo.routes]);
  useEffect(()=>{
    if(focusedRouteId&&photo.routes.some(r=>r.curatedRouteId===focusedRouteId))
      setSelected(focusedRouteId);
  },[focusedRouteId,photo.routes]);
  useEffect(()=>setSelected(photo.routes[0]?.curatedRouteId??''),
    [photo.commonsFile,photo.routes[0]?.curatedRouteId]);
  const toggleEditing=()=>{
    if(!userId){onSignIn?.();return;}
    setHovered(null);setEditing(true);
  };
  const originX=displayRoute?.points[0]?.x??0.2;
  const originY=displayRoute?.points[0]?.y??0.2;
  const tooltipStyle={
    left:originX<0.55?Math.min(26,Math.max(2,originX*100))+'%':undefined,
    right:originX>=0.55?'8px':undefined,
    top:originY<0.23?'8px':Math.min(78,originY*100)+'%',
    transform:originY<0.23?'none':'translateY(-105%)',
  };
  if(editing&&userId)return <div className="cb-photo-topo">
    <ClimbingTopoEditorV2 photo={photo} routes={choices}
      userId={userId} onDone={()=>setEditing(false)}/>
  </div>;
  return <div className="cb-photo-topo">
    <div className={'cb-photo-topo-stage'+(!imageReady&&!broken?' is-loading':'')}>
      {broken?<p role="status">Fotografia attualmente non disponibile su Wikimedia Commons.</p>:<>
        <img loading="eager" decoding="async" src={commonsPhotoSrc(photo.commonsFile,960)}
          alt={'Foto topo: '+photo.commonsFile.replace(/_/g,' ')}
          onLoad={()=>setImageReady(true)}
          onError={()=>{setBroken(true);setImageReady(false);}}/>
        {!imageReady&&<p className="cb-photo-topo-loading" role="status">
          Caricamento della fotografia e dei tracciati…
        </p>}
        {imageReady&&<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"
          className="cb-photo-topo-overlay"
          role="group" aria-label="Seleziona una via cliccando sul tracciato">
          {visible.slice().reverse().map((r:ApprovedTopoRoute)=>{
            const chosen=r.curatedRouteId===displayRoute?.curatedRouteId;
            const coords=r.points.map(p=>point(p.x,p.y));
            return <g key={r.curatedRouteId} className={chosen?'is-chosen':''}>
              {coords.slice(1).map((b,i)=>{
                const a=coords[i];
                return <line key={'c'+i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke="#131a13" strokeWidth={chosen?9:7} strokeLinecap="round"
                  strokeDasharray={r.points[i].dottedNext?'11 11':undefined}
                  opacity={chosen?0.94:0.55}/>;
              })}
              {coords.slice(1).map((b,i)=>{
                const a=coords[i];
                return <line key={'l'+i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={chosen?'#f7d563':'#f5eee3'} strokeWidth={chosen?5.5:3}
                  strokeLinecap="round" strokeDasharray={r.points[i].dottedNext?'11 11':undefined}
                  opacity={chosen?1:0.65}/>;
              })}
              {chosen&&r.points.map((p,i)=>p.marker?
                <g key={'m'+i}>
                  <circle cx={coords[i].x} cy={coords[i].y} r={12}
                    fill="#173f34" stroke="#fff" strokeWidth={3}/>
                  <text x={coords[i].x} y={coords[i].y+5}
                    fill="#fff" textAnchor="middle" fontSize={14} fontWeight={700}>{p.marker}</text>
                </g>:null)}
              <polyline points={coords.map(p=>p.x+','+p.y).join(' ')}
                fill="none" stroke="transparent" strokeWidth={30}
                pointerEvents="stroke" role="button" tabIndex={0}
                aria-label={'Seleziona '+(r.name||'Via documentata')+(r.gradeReported?' '+r.gradeReported:'')}
                onClick={event=>{event.stopPropagation();setSelected(r.curatedRouteId);}}
                onMouseEnter={()=>setHovered(r.curatedRouteId)}
                onMouseLeave={()=>setHovered(null)}
                onFocus={()=>setHovered(r.curatedRouteId)}
                onBlur={()=>setHovered(null)}
                onKeyDown={event=>{
                  if(event.key==='Enter'||event.key===' '){
                    event.preventDefault();setSelected(r.curatedRouteId);
                  }
                }}>
                <title>{(r.name||'Via documentata')+(r.gradeReported?' · '+r.gradeReported:'')}</title>
              </polyline>
            </g>;
          })}
        </svg>}
        {imageReady&&displayRoute&&<div className="cb-photo-topo-tip"
          style={tooltipStyle}>
          <strong>{displayRoute.name||'Via documentata'}</strong>
          {displayRoute.gradeReported&&<span>{displayRoute.gradeReported}</span>}
          {openRoute&&<button type="button"
            onClick={()=>openRoute(displayRoute.curatedRouteId)}>Apri scheda</button>}
        </div>}
      </>}
    </div>
    <div className="cb-photo-topo-controls">
      <div className="cb-photo-topo-summary">
        <div><strong>{photo.routes.length} {photo.routes.length===1?'linea':'linee'} sulla parete</strong>
          <small>Seleziona una linea nella foto per nome, grado e dettagli.</small></div>
        {availableRoutes&&onSignIn&&<button type="button"
          className="cb-climb-authoring-toggle" aria-expanded={false}
          onClick={toggleEditing} disabled={broken}>
          Disegna una via o correggi le altre
        </button>}
      </div>
      {!userId&&availableRoutes&&onSignIn&&<small>Registrati o accedi per proporre una nuova linea sulla fotografia.</small>}
      <p className="cb-photo-topo-attribution">
        Foto: <a href={photo.media.sourcePageUrl} target="_blank" rel="noopener noreferrer">{photo.media.author}</a>
        {' '}· <a href={photo.media.licenseUrl} target="_blank" rel="noopener noreferrer">{photo.media.license}</a>
        {' '}· Tracciati: <a href="https://www.openstreetmap.org/copyright"
          target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors (ODbL)</a>
      </p>
      <small>Le linee e i marcatori OSM non sono un rilievo GPS né una verifica della chiodatura.
        {' '}Crediti completi nella pagina Fonti e crediti.</small>
      {active?.points.some(p=>p.marker)&&<ul className="sr-only">
        {active.points.filter(p=>p.marker).map((p,i)=><li key={i}>{markerTitle[p.marker!]}</li>)}
      </ul>}
    </div>
  </div>;
}
/** Show only G1 manually verified OSM<->curated route associations. */
export function ClimbingPhotoTopos({catalog,routeIds,openRoute,focusedRouteId,
  availableRoutes,userId,onSignIn,extraCover}:Props){
  const photos=approvedToposForRoutes(catalog,routeIds);
  const [chosenFile,setChosenFile]=useState<string|null>(null);
  const focusedPhoto=photos.find(p=>p.routes.some(r=>r.curatedRouteId===focusedRouteId));
  const activeFile=focusedPhoto?.commonsFile??(photos.some(p=>p.commonsFile===chosenFile)?chosenFile:photos[0]?.commonsFile);
  if(!photos.length)return null;
  return <section className="cb-photo-topo-section" aria-label="Foto topo delle vie">
    <h3>Le vie sulla roccia</h3>
    <p>Seleziona la fotografia del settore e tocca una linea per individuare la via.</p>
    {photos.length>1&&<nav className="cb-photo-topo-photo-picker" aria-label="Fotografie del settore">
      {photos.map((p,i)=><button type="button" key={p.commonsFile}
        onClick={()=>setChosenFile(p.commonsFile)}
        aria-pressed={p.commonsFile===activeFile}
        aria-label={'Mostra fotografia '+(i+1)+' con '+p.routes.length+' vie'}>
        <img src={commonsPhotoSrc(p.commonsFile,240)} loading="lazy"
          alt={'Anteprima '+p.commonsFile}/>
        <span>Foto {i+1} <small>{p.routes.length} {p.routes.length===1?'via':'vie'}</small></span>
      </button>)}
    </nav>}
    <div className="cb-photo-topo-gallery">
      {photos.map(p=><div key={p.commonsFile} hidden={p.commonsFile!==activeFile}>
        <PhotoTopo photo={p} openRoute={openRoute}
          focusedRouteId={focusedRouteId} availableRoutes={availableRoutes}
          userId={userId} onSignIn={onSignIn}/>
      </div>)}
      {extraCover&&!photos.some(p=>p.commonsFile===extraCover.commonsFile)&&
        <figure className="cb-photo-topo-extra">
          <img src={coverSrc(extraCover,1000)} loading="lazy"
            alt={extraCover.role==='local-rock-context'
              ?'Pareti nei dintorni: '+extraCover.depicted
              :'Fotografia aggiuntiva della falesia: '+extraCover.depicted}/>
          <figcaption>{extraCover.role==='local-rock-context'
            ?'Pareti vicine · immagine ambientale, non la falesia'
            :'Fotografia aggiuntiva della parete, senza linee verificate'}
            {' '}· <a href={extraCover.sourcePageUrl} target="_blank" rel="noopener noreferrer">
              {extraCover.author} · {extraCover.license}</a></figcaption>
        </figure>}
    </div>
  </section>;
}
