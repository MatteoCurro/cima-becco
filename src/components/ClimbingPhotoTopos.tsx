import {useEffect,useMemo,useState,type MouseEvent} from 'react';
import {approvedToposForRoutes,commonsPhotoSrc,type ApprovedTopoCatalog,
  type ApprovedTopoPhoto,type ApprovedTopoRoute,type TopoMarker,type TopoPoint} from '../lib/climbingPhotoTopos';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {decodeTopoPath,encodeTopoPath} from '../lib/climbingTopoPath';
import {loadMyClimbingTopoDraft,saveMyClimbingTopoDraft} from '../lib/climbingUserActivity';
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
  const [draftRouteId,setDraftRouteId]=useState(photo.routes[0]?.curatedRouteId??'');
  const [draftPoints,setDraftPoints]=useState<TopoPoint[]>([]);
  const [marker,setMarker]=useState<TopoMarker>(null);
  const [dotted,setDotted]=useState(false);
  const [loadingDraft,setLoadingDraft]=useState(false);
  const [savingDraft,setSavingDraft]=useState(false);
  const [draftSaved,setDraftSaved]=useState(false);
  const [draftError,setDraftError]=useState<string|null>(null);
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
  const draftPath=useMemo(()=>{
    if(draftPoints.length<2)return '';
    try{return encodeTopoPath(draftPoints);}catch{return '';}
  },[draftPoints]);
  useEffect(()=>{
    if(focusedRouteId&&photo.routes.some(r=>r.curatedRouteId===focusedRouteId))
      setSelected(focusedRouteId);
  },[focusedRouteId,photo.routes]);
  useEffect(()=>setSelected(photo.routes[0]?.curatedRouteId??''),
    [photo.commonsFile,photo.routes[0]?.curatedRouteId]);
  useEffect(()=>{
    if(!choices.some(r=>r.id===draftRouteId))setDraftRouteId(choices[0]?.id??'');
  },[choices,draftRouteId]);
  useEffect(()=>{
    if(!editing||!userId||!draftRouteId)return;
    let live=true;
    setLoadingDraft(true);setDraftError(null);setDraftSaved(false);setDraftPoints([]);
    void loadMyClimbingTopoDraft(userId,draftRouteId,photo.commonsFile)
      .then(saved=>{if(live)setDraftPoints(decodeTopoPath(saved?.path??''));})
      .catch(()=>{if(live)setDraftError('La bozza precedente non è disponibile.');})
      .finally(()=>{if(live)setLoadingDraft(false);});
    return()=>{live=false;};
  },[editing,userId,draftRouteId,photo.commonsFile]);
  const addPoint=(event:MouseEvent<SVGSVGElement>)=>{
    if(!editing||loadingDraft||draftPoints.length>=160)return;
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const x=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
    const y=Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height));
    setDraftSaved(false);
    setDraftPoints(current=>[...current,{x,y,marker,dottedNext:dotted}]);
  };
  const toggleEditing=()=>{
    if(!userId){onSignIn?.();return;}
    if(!editing)setDraftRouteId(active?.curatedRouteId??choices[0]?.id??'');
    setHovered(null);setEditing(!editing);
  };
  const saveDraft=()=>{
    if(!userId||!draftRouteId||!draftPath)return;
    setSavingDraft(true);setDraftSaved(false);setDraftError(null);
    void saveMyClimbingTopoDraft(userId,draftRouteId,photo.commonsFile,draftPath)
      .then(()=>setDraftSaved(true))
      .catch(()=>setDraftError('Non è stato possibile salvare la bozza. Riprova.'))
      .finally(()=>setSavingDraft(false));
  };
  const originX=displayRoute?.points[0]?.x??0.2;
  const originY=displayRoute?.points[0]?.y??0.2;
  const tooltipStyle={
    left:originX<0.55?Math.min(26,Math.max(2,originX*100))+'%':undefined,
    right:originX>=0.55?'8px':undefined,
    top:originY<0.23?'8px':Math.min(78,originY*100)+'%',
    transform:originY<0.23?'none':'translateY(-105%)',
  };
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
          className={'cb-photo-topo-overlay'+(editing?' is-editing':'')}
          role="group" aria-label={editing?'Clicca sulla fotografia per aggiungere i punti della linea':'Seleziona una via cliccando sul tracciato'}
          onClick={editing?addPoint:undefined}>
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
              {!editing&&<polyline points={coords.map(p=>p.x+','+p.y).join(' ')}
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
              </polyline>}
            </g>;
          })}
          {editing&&<>
            <rect width={1000} height={1000} fill="transparent" pointerEvents="all"/>
            {draftPoints.slice(1).map((b,i)=>{
              const a=draftPoints[i];
              return <line key={'draft-line-'+i} x1={a.x*1000} y1={a.y*1000}
                x2={b.x*1000} y2={b.y*1000} stroke="#ee7359"
                strokeWidth={6} strokeLinecap="round" strokeDasharray={a.dottedNext?'12 12':undefined}
                pointerEvents="none"/>;
            })}
            {draftPoints.map((p,i)=><circle key={'draft-point-'+i} cx={p.x*1000} cy={p.y*1000}
              r={9} fill="#ee7359" stroke="#fff" strokeWidth={3} pointerEvents="none"/>)}
          </>}
        </svg>}
        {imageReady&&!editing&&displayRoute&&<div className="cb-photo-topo-tip"
          style={tooltipStyle}>
          <strong>{displayRoute.name||'Via documentata'}</strong>
          {displayRoute.gradeReported&&<span>{displayRoute.gradeReported}</span>}
          {openRoute&&<button type="button"
            onClick={()=>openRoute(displayRoute.curatedRouteId)}>Apri scheda</button>}
        </div>}
        {editing&&<span className="cb-photo-topo-edit-pill">Disegno in corso · {draftPoints.length} punti</span>}
      </>}
    </div>
    <div className="cb-photo-topo-controls">
      <div className="cb-photo-topo-summary">
        <div><strong>{photo.routes.length} {photo.routes.length===1?'linea':'linee'} sulla parete</strong>
          <small>Seleziona una linea nella foto per nome, grado e dettagli.</small></div>
        {availableRoutes&&onSignIn&&<button type="button"
          className="cb-climb-authoring-toggle" aria-expanded={editing}
          onClick={toggleEditing} disabled={broken}>
          {editing?'Termina disegno':'Disegna una via'}
        </button>}
      </div>
      {editing&&userId&&<div className="cb-photo-topo-inline-editor"
        aria-label="Aggiungi una linea sulla fotografia esistente">
        <p>Disegna direttamente sulla foto, accanto alle linee già presenti. Solo una bozza privata: nessuna pubblicazione automatica.</p>
        <label className="cb-climb-authoring-select">Via G1 da annotare
          <select value={draftRouteId} disabled={loadingDraft||savingDraft}
            onChange={event=>setDraftRouteId(event.target.value)}>
            {choices.map(row=><option value={row.id} key={row.id}>
              {row.name}{row.gradeReported?' · '+row.gradeReported:''}
            </option>)}
          </select>
        </label>
        <div className="cb-photo-topo-editor-toolbar">
          <label>Tipo punto
            <select value={marker??''} onChange={e=>setMarker((e.target.value||null) as TopoMarker)}>
              <option value="">Normale</option><option value="B">Spit</option>
              <option value="A">Sosta</option><option value="P">Chiodo</option>
              <option value="S">Cordino</option><option value="U">Incompleta</option>
            </select>
          </label>
          <label><input type="checkbox" checked={dotted}
            onChange={e=>setDotted(e.target.checked)}/> Segmento tratteggiato</label>
          <button type="button" disabled={loadingDraft||!draftPoints.length||savingDraft}
            onClick={()=>{setDraftSaved(false);setDraftPoints(old=>old.slice(0,-1));}}>Annulla punto</button>
          <button type="button" disabled={loadingDraft||!draftPoints.length||savingDraft}
            onClick={()=>{setDraftSaved(false);setDraftPoints([]);}}>Ricomincia</button>
        </div>
        {loadingDraft&&<p role="status">Recupero della tua bozza…</p>}
        {!loadingDraft&&<div className="cb-photo-topo-editor-actions">
          <small>{draftPoints.length} punti · {draftPath?'Bozza pronta':'Servono almeno due punti'}</small>
          <button type="button" disabled={!draftPath||savingDraft} aria-busy={savingDraft}
            onClick={saveDraft}>{savingDraft?'Salvataggio…':'Salva bozza privata'}</button>
        </div>}
        {draftSaved&&<p role="status" className="cb-climb-editor-success">Bozza salvata e in attesa di revisione.</p>}
        {draftError&&<p role="alert" className="cb-climb-editor-error">{draftError}</p>}
      </div>}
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
