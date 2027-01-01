import {useEffect,useMemo,useState} from 'react';
import {approvedToposForRoutes,commonsPhotoSrc,type ApprovedTopoCatalog,
  type ApprovedTopoPhoto,type ApprovedTopoRoute} from '../lib/climbingPhotoTopos';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {ClimbingWallEditor} from './ClimbingWallEditor';
import {encodeTopoPath} from '../lib/climbingTopoPath';
import './climbingWall.css';
import {ClimbingTopoEditorV2} from './ClimbingTopoEditorV2';
import {coverSrc,type ApprovedClimbingCover} from '../lib/climbingCoverPhotos';
import './climbingPhotoTopos.css';

type Props={drawRequest?:number;onDrawStarted?:()=>void;catalog:ApprovedTopoCatalog|null;routeIds:readonly string[];
  openRoute?:(id:string)=>void;focusedRouteId?:string|null;
  availableRoutes?:readonly CuratedClimbingRow[];
  userId?:string|null;onSignIn?:()=>void;extraCover?:ApprovedClimbingCover;};
const point=(x:number,y:number)=>({x:x*1000,y:y*1000});
const markerTitle:Record<string,string>={
  A:'Sosta segnata nella fonte',B:'Spit segnalato nella fonte',
  P:'Chiodo segnalato nella fonte',S:'Cordino segnalato nella fonte',
  U:'Linea incompleta nella fonte'
};
function PhotoTopo({drawRequest,onDrawStarted,photo,openRoute,focusedRouteId,availableRoutes,userId,onSignIn}:{
  drawRequest?:number;onDrawStarted?:()=>void;photo:ApprovedTopoPhoto;openRoute?:(id:string)=>void;focusedRouteId?:string|null;
  availableRoutes?:readonly CuratedClimbingRow[];
  userId?:string|null;onSignIn?:()=>void;
}){
  const [selected,setSelected]=useState(photo.routes[0]?.curatedRouteId??'');
  const [hovered,setHovered]=useState<string|null>(null);
  const [broken,setBroken]=useState(false);
  const [imageReady,setImageReady]=useState(false);
  const [advanced,setAdvanced]=useState(false);
  const [resume,setResume]=useState(false);
  useEffect(()=>{if(drawRequest){setEditing(true);onDrawStarted?.();}},[drawRequest]);
  useEffect(()=>{if(resume&&userId){setEditing(true);setResume(false);}},[userId,resume]);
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
    return candidates.length?candidates:photo.routes.length?rows.filter(r=>pictured.has(r.id)):rows;
  },[availableRoutes,photo.routes]);
  // The dossier can contain only the current route. Verified lines on the
  // photograph still carry their own canonical route IDs.
  const editorRoutes=useMemo(()=>{
    const list=new Map(choices.map(r=>[r.id,{id:r.id,name:r.name,grade:r.gradeReported}]));
    photo.routes.forEach((r,index)=>{
      if(!list.has(r.curatedRouteId))list.set(r.curatedRouteId,{
        id:r.curatedRouteId,name:r.name||('Via '+(index+1)+' sulla foto'),grade:r.gradeReported,
      });
    });
    return [...list.values()].sort((a,b)=>a.name.localeCompare(b.name,'it',{numeric:true}));
  },[choices,photo.routes]);
  useEffect(()=>{
    if(focusedRouteId&&photo.routes.some(r=>r.curatedRouteId===focusedRouteId))
      setSelected(focusedRouteId);
  },[focusedRouteId,photo.routes]);
  useEffect(()=>setSelected(photo.routes[0]?.curatedRouteId??''),
    [photo.commonsFile,photo.routes[0]?.curatedRouteId]);
  const toggleEditing=()=>{
    if(!userId){setResume(true);onSignIn?.();return;}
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
  if(editing&&userId&&!advanced)return <ClimbingWallEditor source={photo}
    photo={{id:photo.commonsFile,caption:'Foto topo',site_id:'',owner_id:'',storage_path:'',status:'approved'}}
    url={commonsPhotoSrc(photo.commonsFile,1440)} userId={userId} routes={editorRoutes}
    lines={photo.routes.filter(r=>r.points.length>=2).map(r=>({photo_id:photo.commonsFile,route_id:r.curatedRouteId,path:encodeTopoPath(r.points)}))}
    parents={[]} parentId="" routeId={editorRoutes.find(r=>r.id===focusedRouteId)?.id??(editorRoutes.length===1?editorRoutes[0].id:undefined)} generic={false}
    upload={async()=>{}} onClose={()=>setEditing(false)} onSaved={()=>{}} pendingCount={0} onPhotosOnly={async()=>{}} caption="" setCaption={()=>{}} onDirty={()=>{}}/>;
  if(advanced&&userId)return <div className="cb-photo-topo">
    <ClimbingTopoEditorV2 photo={photo} routes={choices}
      userId={userId} initialRouteId={selected} onDone={()=>{setAdvanced(false);setEditing(false);}}/>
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
          <small>{photo.routes.length?'Seleziona una linea nella foto per nome, grado e dettagli.':'Nessuna linea verificata su questa foto. Puoi proporne una.'}</small></div>
        {availableRoutes&&onSignIn&&<button type="button"
          className="cb-climb-authoring-toggle" aria-expanded={false}
          onClick={toggleEditing} disabled={broken}>
          Disegna una via
        </button>}
      </div>
      {userId&&availableRoutes&&<details><summary>Strumenti avanzati</summary><button onClick={()=>setAdvanced(true)}>Apri editor con marker e revisioni</button></details>}
      {!userId&&availableRoutes&&onSignIn&&<small>Registrati o accedi per proporre una nuova linea sulla fotografia.</small>}
      <small>Topo illustrativo: posizione e chiodatura non rilevate.
        </small>
      {active?.points.some(p=>p.marker)&&<ul className="sr-only">
        {active.points.filter(p=>p.marker).map((p,i)=><li key={i}>{markerTitle[p.marker!]}</li>)}
      </ul>}
    </div>
  </div>;
}
/** Show only G1 manually verified OSM<->curated route associations. */
export function ClimbingPhotoTopos({drawRequest,onDrawStarted,catalog,routeIds,openRoute,focusedRouteId,
  availableRoutes,userId,onSignIn,extraCover}:Props){
  const verified=approvedToposForRoutes(catalog,routeIds);
  const photos=[...verified];
  if(extraCover?.role==='exact-site'&&!photos.some(photo=>photo.commonsFile===extraCover.commonsFile))photos.push({
    commonsFile:extraCover.commonsFile,media:{author:extraCover.author,license:extraCover.license,
      licenseUrl:extraCover.licenseUrl,sourcePageUrl:extraCover.sourcePageUrl,reviewedAt:'approved-cover-v1'},routes:[],
  });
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
      {photos.filter(p=>p.commonsFile===activeFile).map(p=><div key={p.commonsFile}>
        <PhotoTopo drawRequest={drawRequest} onDrawStarted={onDrawStarted} photo={p} openRoute={openRoute}
          focusedRouteId={focusedRouteId} availableRoutes={availableRoutes}
          userId={userId} onSignIn={onSignIn}/>
      </div>)}
      {extraCover&&extraCover.role==='local-rock-context'&&!photos.some(p=>p.commonsFile===extraCover.commonsFile)&&
        <figure className="cb-photo-topo-extra">
          <img src={coverSrc(extraCover,1000)} loading="lazy"
            alt={extraCover.role==='local-rock-context'
              ?'Pareti nei dintorni: '+extraCover.depicted
              :'Fotografia aggiuntiva della falesia: '+extraCover.depicted}/>
          <figcaption>{extraCover.role==='local-rock-context'
            ?'Pareti vicine · immagine ambientale, non la falesia'
            :'Fotografia aggiuntiva della parete, senza linee verificate'}</figcaption>
        </figure>}
    </div>
  </section>;
}
