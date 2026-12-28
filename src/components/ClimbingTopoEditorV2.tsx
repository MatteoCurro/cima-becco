import { AtlasIcon } from './AtlasIcon';
import {useEffect,useMemo,useState,type KeyboardEvent} from 'react';
import {ClimbingTopoCanvas,type TopoCanvasMode,type TopoCanvasOverlay} from './ClimbingTopoCanvas';
import {commonsPhotoSrc,type ApprovedTopoPhoto,type TopoMarker} from '../lib/climbingPhotoTopos';
import {decodeTopoPath,encodeTopoPath} from '../lib/climbingTopoPath';
import {fromLegacyTopoPath,newTopoHistory,commitTopoHistory,
  undoTopoHistory,redoTopoHistory,editTopoPoint,insertTopoPoint,
  snapTopoPoint,legacyTopoPathFromV2,FULL_TOPO_CROP,type PhotoTopoHistory,
  type PhotoTopoDraftV2,type TopoSnapAnchor} from '../lib/climbingTopoV2';
import {listMyTopoPhotoDrafts,listMyTopoRevisions,
  saveMyClimbingTopoV2,type MyTopoRevision,type MyTopoDraftVersion} from '../lib/climbingUserActivity';
import type {CuratedClimbingRow} from '../lib/climbingCurated';

type DraftSession={history:PhotoTopoHistory;revision:number;reviewStatus:string;
  saved:string};
const blank=(
  routeId:string,commonsFile:string,assetVersion:string,
  approvedPath?:string,
)=>fromLegacyTopoPath({routeId,commonsFile,assetVersion,path:approvedPath});
const markers:Array<{value:TopoMarker;label:string}>=[
  {value:null,label:'Normale'},{value:'A',label:'Sosta (dichiarata)'},
  {value:'B',label:'Spit (dichiarato)'},{value:'P',label:'Chiodo'},
  {value:'S',label:'Cordino'},{value:'U',label:'Linea incompleta'},
];
const modes:Array<{value:TopoCanvasMode;label:string}>= [
  {value:'draw',label:'Disegna'}, {value:'move',label:'Sposta punti'},
  {value:'pan',label:'Muovi foto'},
];
export type TopoPersistence={load:()=>Promise<Map<string,MyTopoDraftVersion>>;save:(doc:PhotoTopoDraftV2,expected:number)=>Promise<number>;history:(route:string)=>Promise<MyTopoRevision[]>};
export function ClimbingTopoEditorV2({photo,routes,userId,onDone,imageUrl,persistence,initialRouteId,onAddAnother}:{
  photo:ApprovedTopoPhoto;routes:readonly CuratedClimbingRow[];
  userId:string;onDone:()=>void;imageUrl?:string;persistence?:TopoPersistence;initialRouteId?:string;onAddAnother?:()=>void;
}){
  const [routeId,setRouteId]=useState(initialRouteId??routes[0]?.id??'');
  const [sessions,setSessions]=useState<Record<string,DraftSession>>({});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [loadError,setLoadError]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [success,setSuccess]=useState<string|null>(null);
  const [mode,setMode]=useState<TopoCanvasMode>('draw');
  const [marker,setMarker]=useState<TopoMarker>(null);
  const [dotted,setDotted]=useState(false);
  const [smooth,setSmooth]=useState(true);
  const [insertAfter,setInsertAfter]=useState(false);
  const [selectedIndex,setSelectedIndex]=useState<number|null>(null);
  const [revisions,setRevisions]=useState<MyTopoRevision[]|null>(null);
  const [revisionsBusy,setRevisionsBusy]=useState(false);
  const assetVersion=photo.media.reviewedAt||'';
  // Reconstructed photo/route arrays are common when another UI panel hovers.
  // Read drafts again only for a DIFFERENT photo or G1 identity set.
  const routesKey=routes.map(r=>r.id).join('|');
  const photoPathsKey=JSON.stringify(photo.routes.map(r=>[r.curatedRouteId,r.points]));
  const picturePaths=useMemo(()=>new Map(photo.routes.map(r=>{
    try{return [r.curatedRouteId,encodeTopoPath(r.points)] as const;}
    catch{return [r.curatedRouteId,''] as const;}
  })),[photoPathsKey]);
  useEffect(()=>{
    let live=true;
    setLoading(true);setLoadError(null);setSessions({});setRevisions(null);
    void (persistence?persistence.load():listMyTopoPhotoDrafts(userId,photo.commonsFile,assetVersion))
      .then(saved=>{
        if(!live)return;
        const next:Record<string,DraftSession>={};
        for(const [index,route] of routes.entries()){
          const stored=saved.get(route.id);
          const document=stored?.document??blank(route.id,photo.commonsFile,
            assetVersion,picturePaths.get(route.id));
          const withOrder=stored?document:{...document,displayOrder:index};
          next[route.id]={history:newTopoHistory(withOrder),
            revision:stored?.revision??0,
            reviewStatus:stored?.reviewStatus??'pending_review',
            saved:JSON.stringify(withOrder)};
        }
        setSessions(next);
      })
      .catch(()=>{if(live)setLoadError('Impossibile recuperare le bozze private. Nessun dato viene sovrascritto.');})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[userId,photo.commonsFile,assetVersion,routesKey,photoPathsKey,persistence]);
  useEffect(()=>{
    if(!routes.some(r=>r.id===routeId))setRouteId(routes[0]?.id??'');
  },[routes,routeId]);
  const active=sessions[routeId];
  const document=active?.history.present;
  const points=document?.points??[];
  const dirty=Boolean(active&&JSON.stringify(document)!==active.saved);
  const locked=active?.reviewStatus!=='pending_review';
  const valid=useMemo(()=>{
    if(!document)return false;
    try{legacyTopoPathFromV2(document);return true;}catch{return false;}
  },[document]);
  const update=(change:(doc:PhotoTopoDraftV2)=>PhotoTopoDraftV2)=>{
    if(!active||locked||saving)return;
    try{
      // Validate before scheduling the React updater; uncaught errors inside
      // an updater otherwise crash the whole photograph/editor.
      const next=change(active.history.present);
      setSessions(old=>{
        const current=old[routeId];if(!current)return old;
        return {...old,[routeId]:{...current,
          history:commitTopoHistory(current.history,next)}};
      });
      setError(null);setSuccess(null);
    }catch{setError('Modifica non valida: controlla posizione e marker.');}
  };
  const historyMove=(kind:'undo'|'redo')=>{
    if(!active||saving||locked)return;
    setSessions(old=>{
      const current=old[routeId];if(!current)return old;
      return {...old,[routeId]:{...current,
        history:kind==='undo'?undoTopoHistory(current.history):redoTopoHistory(current.history)}};
    });
    setSelectedIndex(null);setSuccess(null);
  };
  const anchors=useMemo<TopoSnapAnchor[]>(()=>{
    const result:TopoSnapAnchor[]=[];
    photo.routes.forEach((route,ri)=>route.points.forEach((p,pi)=>{
      if(p.marker==='A')result.push({x:p.x,y:p.y,id:'approved:'+ri+':'+pi});
    }));
    Object.entries(sessions).forEach(([id,entry],ri)=>{
      if(id===routeId)return;
      entry.history.present.points.forEach((p,pi)=>{
        if(p.marker==='A')result.push({x:p.x,y:p.y,
          id:p.anchorId??('draft:'+ri+':'+pi)});
      });
    });
    return result;
  },[photo.routes,sessions,routeId]);
  const overlays=useMemo<TopoCanvasOverlay[]>(()=>{
    const original:TopoCanvasOverlay[]=photo.routes.map(r=>({
      routeId:'approved:'+r.curatedRouteId,
      name:(imageUrl&&!persistence?'Via della community · ':'Linea di fonte · ')+(r.name||r.curatedRouteId),points:r.points,
    }));
    const drafts=Object.entries(sessions)
      .filter(([id,s])=>id!==routeId&&s.history.present.points.length>1)
      .sort((a,b)=>a[1].history.present.displayOrder-b[1].history.present.displayOrder)
      .map(([id,s])=>({routeId:'draft:'+id,
        name:routes.find(r=>r.id===id)?.name||'Via in bozza',
        points:s.history.present.points}));
    return [...original,...drafts];
  },[photo.routes,sessions,routeId,routes]);
  const add=(position:{x:number;y:number})=>{
    if(!document||locked||saving)return;
    const segmentId='segment_'+(typeof crypto!=='undefined'&&'randomUUID' in crypto
      ?crypto.randomUUID().replace(/-/g,'')
      :Date.now().toString(36)+Math.random().toString(36).slice(2));
    const snapped=snapTopoPoint({...position,marker,dottedNext:dotted,curveNext:smooth,
      segmentId},anchors);
    const index=insertAfter&&selectedIndex!==null?selectedIndex+1:points.length;
    update(doc=>{
      const inserted=insertTopoPoint(doc,snapped,index);
      // curveNext belongs to the segment START. Enabling smooth curves
      // must also soften the segment ending at the newly inserted point.
      return smooth&&index>0?
        editTopoPoint(inserted,index-1,{curveNext:true}):inserted;
    });
    setSelectedIndex(index);
  };
  const move=(index:number,position:{x:number;y:number})=>{
    const point=points[index];if(!point)return;
    const updated=snapTopoPoint({...point,...position,anchorId:undefined},anchors);
    update(doc=>editTopoPoint(doc,index,updated));
  };
  const remove=(index:number)=>{
    if(index<0||index>=points.length)return;
    update(doc=>({...doc,points:doc.points.filter((_,i)=>i!==index)}));
    setSelectedIndex(null);
  };
  const save=async()=>{
    if(!document||!valid||locked||saving)return;
    setSaving(true);setError(null);setSuccess(null);
    try{
      const path=legacyTopoPathFromV2(document);
      const revision=await (persistence?persistence.save(document,active.revision):saveMyClimbingTopoV2(document,active.revision));
      setSessions(old=>{
        const value=old[routeId];if(!value)return old;
        return {...old,[routeId]:{...value,revision,saved:JSON.stringify(document)}};
      });
      setSuccess((imageUrl&&!persistence?'Linea pubblicata':'Bozza privata salvata')+' · revisione '+revision+
        ' · '+decodeTopoPath(path).length+' punti.'+(imageUrl&&!persistence?' Il contributo è pubblico.':' Nessuna pubblicazione automatica.'));
      setRevisions(null);
    }catch(e){setError(e instanceof Error?e.message:'Impossibile salvare la bozza.');}
    finally{setSaving(false);}
  };
  const loadRevisions=async()=>{
    if(!routeId)return;
    setRevisionsBusy(true);setError(null);
    try{setRevisions(await (persistence?persistence.history(routeId):listMyTopoRevisions(userId,routeId,photo.commonsFile)));}
    catch{setError('Non è stato possibile recuperare lo storico.');}
    finally{setRevisionsBusy(false);}
  };
  const restore=(item:MyTopoRevision)=>{
    if(item.document.routeId!==routeId||
      item.document.commonsFile!==photo.commonsFile)return;
    update(()=>item.document);setSelectedIndex(null);
    setSuccess('Revisione '+item.revision+' caricata. Salva per creare una nuova versione.');
  };
  const keys=(event:KeyboardEvent<HTMLDivElement>)=>{
    const el=event.target as HTMLElement;
    if(['INPUT','SELECT','TEXTAREA'].includes(el.tagName))return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){
      event.preventDefault();historyMove(event.shiftKey?'redo':'undo');
    }else if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){
      event.preventDefault();historyMove('redo');
    }
  };
  const unsavedCount=Object.values(sessions).filter(entry=>
    JSON.stringify(entry.history.present)!==entry.saved).length;
  const close=()=>{
    if(saving)return;
    if(unsavedCount&&typeof window!=='undefined'&&!window.confirm(
      'Ci sono '+unsavedCount+' vie con modifiche non salvate. Chiudere senza salvarle?'))return;
    onDone();
  };
  if(!routes.length)return <p>Nessuna via G1 verificata è associabile alla fotografia.</p>;
  return <section className={"cb-topo-v2-editor"+(imageUrl&&!persistence?" is-community":"")} aria-label="Editor topo fotografico v2"
    onKeyDown={keys}>
    <header className="cb-topo-v2-header">
      <div><strong>Disegna la via sulla foto</strong>
        <p>{imageUrl&&!persistence?'Tocca la foto dalla base alla cima, poi pubblica la linea. Puoi aggiungere più punti e spostarli.':'Le linee sono proposte private in coordinate fotografiche, non GPS.'}</p></div>
      <button type="button" onClick={close} disabled={saving}>Chiudi editor</button>
    </header>
    <div className="cb-topo-v2-route-picker">
      <label>Via da modificare
        <select value={routeId} onChange={event=>{
          setRouteId(event.target.value);setSelectedIndex(null);
          setRevisions(null);setSuccess(null);setError(null);
        }} disabled={loading||saving}>
          {routes.map(route=><option key={route.id} value={route.id}>
            {route.name}{route.gradeReported?' · '+route.gradeReported:''}
            {sessions[route.id]&&JSON.stringify(sessions[route.id].history.present)!==
              sessions[route.id].saved?' · non salvata':''}
          </option>)}
        </select>
      </label>
      <span>{photo.routes.length} linee documentate · {routes.length} vie selezionabili</span>
      <span>{active?.revision?'Revisione '+active.revision:'Nuova proposta'}</span>
    </div>
    {photo.routes.length>1&&<div className="cb-topo-v2-photo-routes"
      role="group" aria-label="Vie documentate sulla fotografia">
      <strong>{imageUrl&&!persistence?'VIE GIÀ DISEGNATE':'LINEE DI FONTE VISIBILI'}</strong>
      {photo.routes.map((row,index)=>routes.some(r=>r.id===row.curatedRouteId)&&
        <button type="button" key={row.curatedRouteId}
          aria-pressed={routeId===row.curatedRouteId}
          disabled={loading||saving}
          onClick={()=>{setRouteId(row.curatedRouteId);setSelectedIndex(null);
            setRevisions(null);setSuccess(null);setError(null);}}>
          <span className="cb-topo-v2-photo-route-dot"
            data-colour={index%5} aria-hidden="true"/>
          {row.name||routes.find(r=>r.id===row.curatedRouteId)?.name||'Via documentata'}
        </button>)}
    </div>}
    {loadError&&<p role="alert" className="cb-climb-editor-error">{loadError}</p>}
    {loading?<p role="status">Recupero delle tue bozze…</p>:
    document&&<><div className="cb-topo-v2-toolbar" role="group" aria-label="Strumenti della linea">
      <div className="cb-topo-v2-modes">
        {modes.map(m=><button type="button" key={m.value}
          aria-pressed={mode===m.value} onClick={()=>setMode(m.value)}
          disabled={saving||locked}>{m.label}</button>)}
      </div>
      <details className="cb-topo-v2-advanced"><summary>Strumenti avanzati</summary><label>Marker
        <select value={marker??''} onChange={e=>setMarker((e.target.value||null) as TopoMarker)}
          disabled={saving||locked}>
          {markers.map(m=><option value={m.value??''} key={m.value??''}>{m.label}</option>)}
        </select>
      </label>
      <label><input type="checkbox" checked={dotted} disabled={saving||locked}
        onChange={e=>setDotted(e.target.checked)}/> Tratteggio</label>
      <label><input type="checkbox" checked={smooth} disabled={saving||locked}
        onChange={e=>setSmooth(e.target.checked)}/> Curve morbide</label>
      <label><input type="checkbox" checked={insertAfter} disabled={saving||locked}
        onChange={e=>setInsertAfter(e.target.checked)}/> Dopo selezionato</label></details>
      <button type="button" disabled={!active.history.past.length||saving||locked}
        onClick={()=>historyMove('undo')}><AtlasIcon name="undo" size={16}/> Annulla</button>
      <button type="button" disabled={!active.history.future.length||saving||locked}
        onClick={()=>historyMove('redo')}><AtlasIcon name="redo" size={16}/> Ripristina</button>
    </div>
    <ClimbingTopoCanvas imageUrl={imageUrl??commonsPhotoSrc(photo.commonsFile,1440)}
      commonsFile={photo.commonsFile} points={points} overlays={overlays}
      crop={document.crop} mode={mode} selectedIndex={selectedIndex}
      disabled={saving||locked}
      onSelect={setSelectedIndex} onAdd={add} onMove={move} onRemove={remove}/>
    <div className="cb-topo-v2-points">
      <strong>{points.length} punti · {valid?'tracciato valido':'servono due punti distinti'}
        {dirty?' · modifiche non salvate':''}</strong>
      <label>Ordine nella foto
        <input type="number" min={0} max={999} value={document.displayOrder}
          disabled={saving||locked}
          onChange={event=>update(d=>({...d,displayOrder:Math.max(0,
            Math.min(999,Number(event.target.value)||0))}))}/>
      </label>
      <button type="button" disabled={saving||locked||points.length>=160}
        onClick={()=>add({x:.5,y:.5})}>+ Punto centrale</button>
      {selectedIndex!==null&&points[selectedIndex]&&<>
        <button type="button" disabled={saving||locked}
          onClick={()=>update(d=>editTopoPoint(d,selectedIndex,{
            marker,anchorId:undefined,curveNext:smooth,dottedNext:dotted,
          }))}>Applica marker/curva al punto {selectedIndex+1}</button>
        <button type="button" disabled={saving||locked}
          onClick={()=>remove(selectedIndex)}>Elimina punto {selectedIndex+1}</button>
      </>}
      <button type="button" disabled={saving||locked||!points.length}
        onClick={()=>update(d=>({...d,points:[]}))}>Azzera questa via</button>
    </div>
    {locked&&<p role="status" className="cb-climb-editor-error">
      Questa proposta è stata revisionata ({active.reviewStatus}).
      Non può essere sovrascritta dall'editor privato.</p>}
    <details className="cb-topo-v2-crop">
      <summary>Ritaglio della vista · coordinate sempre sulla foto originale</summary>
      <p>Il ritaglio modifica soltanto la visualizzazione del documento,
        non la posizione dei punti né la fotografia originale.</p>
      <div>
        {(['x','y','width','height'] as const).map(field=><label key={field}>
          {({x:'Sinistra',y:'Alto',width:'Larghezza',height:'Altezza'} as const)[field]} (%)
          <input type="number" min={0} max={100} step={1}
            disabled={saving||locked} value={Math.round(document.crop[field]*100)}
            onChange={event=>{
              const value=Math.max(0,Math.min(1,Number(event.target.value)/100));
              update(d=>{
                const crop={...d.crop};
                if(field==='x')crop.x=Math.min(value,1-crop.width);
                else if(field==='y')crop.y=Math.min(value,1-crop.height);
                else if(field==='width')crop.width=Math.min(
                  Math.max(.05,value),1-crop.x);
                else crop.height=Math.min(Math.max(.05,value),1-crop.y);
                return {...d,crop};
              });
            }}/>
        </label>)}
      </div>
      <button type="button" disabled={saving||locked}
        onClick={()=>update(d=>({...d,crop:{...FULL_TOPO_CROP}}))}>
        Ripristina foto intera</button>
    </details>
    <div className="cb-topo-v2-footer">
      <button type="button" className="cb-topo-v2-save"
        disabled={!valid||!dirty||saving||locked}
        aria-busy={saving} onClick={()=>{void save();}}>
        {saving?'Salvataggio…':imageUrl&&!persistence?'Pubblica linea':'Salva nuova revisione privata'}</button>
      {onAddAnother&&success&&!dirty&&<button type="button" onClick={onAddAnother}>＋ Aggiungi un’altra via</button>}
      <button type="button" disabled={saving||revisionsBusy}
        onClick={()=>{void loadRevisions();}}>
        {revisionsBusy?'Caricamento…':'Storico revisioni'}
      </button>
    </div>
    {revisions&&<div className="cb-topo-v2-revisions" aria-label="Revisioni private">
      <strong>Versioni precedenti · {persistence?'archivio editoriale candidato':'solo il tuo account'}</strong>
      {revisions.length?<ul>{revisions.map(item=><li key={item.revision}>
        <span>v{item.revision} · {new Date(item.createdAt).toLocaleString('it-IT')}</span>
        <button type="button" disabled={saving||locked}
          onClick={()=>restore(item)}>Carica versione</button>
      </li>)}</ul>:<p>Nessuna versione ancora registrata.</p>}
    </div>}
    {success&&<p className="cb-climb-editor-success" role="status">{success}</p>}
    {error&&<p className="cb-climb-editor-error" role="alert">{error}</p>}
    </>}
    <small>Provenienza della fotografia: {persistence?'Archivio privato Cima Becco':imageUrl?'Fotografia della community':'Wikimedia Commons'} · {photo.media.author} · {photo.media.license}
      {!persistence&&!imageUrl&&<> · <a href={photo.media.sourcePageUrl} target="_blank" rel="noopener noreferrer">scheda originale</a></>}. Una sosta disegnata o condivisa non certifica la sicurezza
        dell'ancoraggio. La revisione editoriale è indipendente dal salvataggio.</small>
  </section>;
}
