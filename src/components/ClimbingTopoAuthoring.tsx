import {useEffect,useMemo,useState} from 'react';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {loadMyClimbingTopoDraft,saveMyClimbingTopoDraft} from '../lib/climbingUserActivity';
import {commonsPhotoSrc,type ApprovedTopoPhoto} from '../lib/climbingPhotoTopos';
import {ClimbingTopoDraftEditor} from './ClimbingTopoDraftEditor';

/** Reuses the existing OSM-format editor; keeps all edits owner-only G0 drafts. */
export function ClimbingTopoAuthoring({photo,routes,userId,onSignIn}:{
  photo:ApprovedTopoPhoto;routes:readonly CuratedClimbingRow[];
  userId:string|null;onSignIn:()=>void;
}){
  const [open,setOpen]=useState(false);
  const [routeId,setRouteId]=useState(photo.routes[0]?.curatedRouteId??'');
  const [initialPath,setInitialPath]=useState('');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const choices=useMemo(()=>{
    const matching=new Set(photo.routes.map(row=>row.curatedRouteId));
    const mapped=new Map(routes.map(row=>[row.id,row]));
    const sectors=new Set(photo.routes.map(row=>mapped.get(row.curatedRouteId)?.parentId).filter(Boolean));
    const chosen=routes.filter(row=>
      matching.has(row.id)||(row.parentId&&sectors.has(row.parentId)));
    return chosen.length?chosen:routes.filter(row=>matching.has(row.id));
  },[photo,routes]);
  useEffect(()=>{
    if(!choices.some(row=>row.id===routeId))setRouteId(choices[0]?.id??'');
  },[choices,routeId]);
  useEffect(()=>{
    if(!open||!userId||!routeId)return;
    let mounted=true;
    setLoading(true);setError(null);setInitialPath('');
    void loadMyClimbingTopoDraft(userId,routeId,photo.commonsFile)
      .then(data=>{if(mounted)setInitialPath(data?.path??'');})
      .catch(()=>{if(mounted)setError('La bozza precedente non è disponibile.');})
      .finally(()=>{if(mounted)setLoading(false);});
    return()=>{mounted=false;};
  },[open,userId,routeId,photo.commonsFile]);
  return <div className="cb-climb-authoring">
    <button type="button" className="cb-climb-authoring-toggle" aria-expanded={open}
      onClick={()=>{
        if(!userId){onSignIn();return;}
        setOpen(v=>!v);
      }}>{open?'Chiudi editor':'Disegna o correggi una linea'}</button>
    {!userId&&<small>Solo per utenti registrati · le proposte non vengono pubblicate automaticamente</small>}
    {open&&userId&&<div className="cb-climb-authoring-body">
      <label className="cb-climb-authoring-select">Via da annotare
        <select value={routeId} onChange={event=>setRouteId(event.target.value)}>
          {choices.map(row=><option key={row.id} value={row.id}>
            {row.name}{row.gradeReported?' · '+row.gradeReported:''}
          </option>)}
        </select>
      </label>
      {error&&<p role="status">{error}</p>}
      {loading?<p role="status">Recupero della tua bozza…</p>:
        routeId?<ClimbingTopoDraftEditor key={photo.commonsFile+'|'+routeId}
          commonsFile={photo.commonsFile}
          imageUrl={commonsPhotoSrc(photo.commonsFile)}
          osmRouteId={photo.routes.find(row=>row.curatedRouteId===routeId)?.osmRouteId??''}
          initialPath={initialPath}
          onDraft={draft=>saveMyClimbingTopoDraft(userId,routeId,photo.commonsFile,draft.path)}/>:
        <p>Non sono disponibili vie G1 da associare a questa fotografia.</p>}
    </div>}
  </div>;
}
