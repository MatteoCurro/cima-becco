import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ClimbingTopoCanvas} from './ClimbingTopoCanvas';
import {decodeTopoPath,encodeTopoPath} from '../lib/climbingTopoPath';
import {FULL_TOPO_CROP,fromLegacyTopoPath,type TopoPointV2} from '../lib/climbingTopoV2';
import {listMyTopoPhotoDrafts,saveMyClimbingTopoV2,type MyTopoDraftVersion} from '../lib/climbingUserActivity';
import {climbingGradeOptions} from '../lib/climbingGradeAdapter';
import type {ApprovedTopoPhoto} from '../lib/climbingPhotoTopos';
import {supabase} from '../lib/api';

export type WallRoute={id:string;name:string;grade?:string|null;scale?:string|null;parent?:string|null;version?:number};
export type WallLine={photo_id:string;route_id:string;path:string;mine?:boolean};
export type WallPhoto={id:string;site_id:string;sector_id?:string|null;owner_id:string;storage_path:string;caption:string;status:string;file?:File;url?:string};
type Props={
  source?:ApprovedTopoPhoto;photo:WallPhoto;url:string;userId:string;routes:WallRoute[];lines:WallLine[];
  parents:{id:string;name:string}[];parentId:string;routeId?:string;edit?:WallLine;generic:boolean;
  upload:()=>Promise<void>;onClose:()=>void;onSaved:(line:WallLine,route:WallRoute)=>void;
  pendingCount:number;onPhotosOnly:()=>Promise<void>;caption:string;setCaption:(s:string)=>void;
  morePhotos?:React.ReactNode;onDirty:(dirty:boolean,saving?:boolean)=>void;
};

export function ClimbingWallEditor(props:Props){
  const {photo,url,userId,routes,lines,edit,generic}=props;
  const dialog=useRef<HTMLDialogElement>(null);
  const [phase,setPhase]=useState<'draw'|'identify'|'done'>('draw');
  const [points,setPoints]=useState<TopoPointV2[]>(()=>edit?decodeTopoPath(edit.path):[]);
  const [baseline,setBaseline]=useState(points);
  const [draft,setDraft]=useState<MyTopoDraftVersion|null>(null);
  const [ready,setReady]=useState(!edit&&!props.source),[retry,setRetry]=useState(0);
  const [selected,setSelected]=useState<number|null>(null);
  const [query,setQuery]=useState(''),[choice,setChoice]=useState(props.routeId??'');
  const [grade,setGrade]=useState(''),[parent,setParent]=useState(photo.sector_id??props.parentId);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [fixed,setFixed]=useState(!!props.routeId);
  const [published,setPublished]=useState(false);
  const [editing,setEditing]=useState(edit);
  const sourceDrafts=useRef(new Map<string,MyTopoDraftVersion>());
  const request=useRef({key:'',id:crypto.randomUUID()});
  const saving=useRef(false);
  const candidates=routes.filter(r=>(parent===photo.site_id||r.parent===parent||r.id===choice)
    && (props.source||!lines.some(l=>l.route_id===r.id&&l.route_id!==editing?.route_id)));
  const matches=candidates.filter(r=>r.name.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it')));
  const chosen=routes.find(r=>r.id===choice);
  const noSourceRoutes=Boolean(props.source)&&!routes.length;
  const dirty=JSON.stringify(points)!==JSON.stringify(baseline);
  useEffect(()=>{props.onDirty(dirty,busy);return()=>props.onDirty(false);},[props.onDirty,dirty,busy]);
  useEffect(()=>{
    const d=dialog.current;if(!d)return;
    d.showModal();const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
    return()=>{d.close();document.body.style.overflow=overflow;};
  },[]);
  useEffect(()=>{
    if(!edit&&!props.source)return;
    let active=true;setReady(false);setError('');
    void listMyTopoPhotoDrafts(userId,props.source?.commonsFile??'community-'+photo.id+'.jpg',props.source?.media.reviewedAt??'community-photo-v1').then(rows=>{
      if(!active)return;
      sourceDrafts.current=rows;
      if(!edit){setReady(true);return;}
      const row=rows.get(edit.route_id);
      if(!row||row.reviewStatus!=='pending_review')throw Error('Questa revisione non è modificabile.');
      setDraft(row);setPoints(row.document.points);setBaseline(row.document.points);
      setChoice(edit.route_id);setReady(true);
    }).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[edit,photo.id,userId,retry,props.source?.commonsFile]);
  const close=()=>{if(!saving.current&&(!dirty||window.confirm('Uscire e scartare le modifiche alla linea?')))props.onClose();};
  const action=async(fn:()=>Promise<void>)=>{
    if(saving.current)return;saving.current=true;setBusy(true);setError('');
    try{await fn();}catch(e){setError(e instanceof Error?e.message:'Operazione non riuscita. Riprova.');}
    finally{saving.current=false;setBusy(false);}
  };
  const publish=()=>action(async()=>{
    const path=encodeTopoPath(points);
    if(!choice&&query.trim().length<3)throw Error('Scrivi almeno tre caratteri per il nome della via.');
    const doc={...(draft?.document??fromLegacyTopoPath({routeId:choice||'cragguide:nuova',commonsFile:'community-'+photo.id+'.jpg',assetVersion:'community-photo-v1'})),points};
    if(props.source){
      if(!chosen)throw Error('Seleziona una via del settore.');
      const current=sourceDrafts.current.get(chosen.id);
      if(current&&!window.confirm('Salvare il disegno come nuova revisione della tua proposta?'))return;
      const document={...(current?.document??doc),routeId:chosen.id,commonsFile:props.source.commonsFile,assetVersion:props.source.media.reviewedAt??'',points};
      const revision=await saveMyClimbingTopoV2(document,current?.revision??0);
      sourceDrafts.current.set(chosen.id,{revision,document,reviewStatus:'pending_review'});
      setBaseline(points);setPhase('done');setNotice(chosen.name+' — proposta privata salvata');return;
    }
    const payload={p_photo:photo.id,p_parent:parent,p_route:choice||null,p_name:choice?null:query.trim(),p_grade:choice?null:grade,p_path:path,p_document:doc,p_revision:draft?.revision??0};
    const key=JSON.stringify(payload);
    if(key!==request.current.key)request.current={key,id:crypto.randomUUID()};
    await props.upload();
    const {data,error:err}=await supabase.rpc('cima_wall_save',{...payload,p_request:request.current.id});
    if(err)throw Error(/already exists/.test(err.message)?'Questa via esiste già. Selezionala dall’elenco.':
      /conflict|reviewed|Another user/.test(err.message)?'La linea è già stata modificata. Riaprila dalla foto per leggere la versione aggiornata.':'Pubblicazione non riuscita. Il disegno è ancora qui: riprova.');
    const route=chosen??{id:data.route_id,name:query.trim(),grade,parent,version:1,scale:'Francese'};
    props.onSaved({photo_id:photo.id,route_id:data.route_id,path,mine:true},route);
    setPublished(true);setBaseline(points);setPhase('done');setNotice(route.name+(route.grade?' · '+route.grade:'')+' — linea pubblicata');
  });
  const another=()=>{
    setFixed(false);setEditing(undefined);setDraft(null);setBaseline([]);setPoints([]);setSelected(null);setChoice('');setQuery('');setGrade('');
    setPhase('draw');setNotice('');setError('');
  };
  const imageOnly=generic||phase==='draw'&&!points.length&&!editing;
  return createPortal(<dialog ref={dialog} className="cb-wall-dialog" aria-label="Foto e vie" onCancel={e=>{e.preventDefault();close();}}>
    <header><div><small>{generic?'FOTO COMMUNITY':'FOTO E VIE'}</small><strong>{generic?'Pubblica foto':phase==='identify'?'Quale via hai disegnato?':phase==='done'?(props.source?'Proposta salvata':'Via pubblicata'):editing?'Modifica tracciato':'Disegna sulla parete'}</strong></div>
      <button type="button" aria-label="Chiudi editor" disabled={busy} onClick={close}>Chiudi</button></header>
    {props.morePhotos}
    {generic?<div className="cb-wall-preview"><img src={url} alt="Anteprima foto"/></div>:
      <ClimbingTopoCanvas wall commonsFile={photo.caption||'Foto della parete'} imageUrl={url} points={points}
        crop={FULL_TOPO_CROP} mode="draw" selectedIndex={selected} onSelect={setSelected} disabled={busy||!ready||noSourceRoutes||phase!=='draw'}
        overlays={lines.filter(l=>l.route_id!==editing?.route_id&&!(phase==='done'&&l.path===encodeTopoPath(points))).map(l=>({routeId:l.route_id,name:routes.find(r=>r.id===l.route_id)?.name??'Via',points:decodeTopoPath(l.path)}))}
        onAdd={p=>{if(points.length>=160){setError('Hai raggiunto 160 punti.');return;}setPoints([...points,{...p,marker:null,dottedNext:false}]);setSelected(points.length);}}
        onMove={(i,p)=>setPoints(points.map((old,j)=>j===i?{...old,...p}:old))}
        onRemove={i=>{setPoints(points.filter((_,j)=>j!==i));setSelected(null);}}/>}
    <footer>
      {error&&<p role="alert">{error} {!ready&&<button onClick={()=>setRetry(r=>r+1)}>Riprova</button>}</p>}
      {props.source&&<small>Foto di {props.source.media.author} · Le linee su questa foto si salvano come proposte private.</small>}
      {phase==='done'?<><p role="status">{notice}</p><div className="cb-wall-actions"><button onClick={close}>Fatto</button><button className="primary" onClick={()=>{another();if(props.source&&routes.length===1)setChoice(routes[0].id);}}>Disegna un’altra via</button></div></>:
      phase==='identify'?<>
        {props.parents.length>1&&!editing&&!photo.sector_id&&!fixed&&<label>Settore<select value={parent} onChange={e=>{setParent(e.target.value);setChoice('');}}>{props.parents.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        {props.source?<label>Via da associare
          <select value={chosen?.id??''} onChange={event=>setChoice(event.target.value)} disabled={busy}>
            <option value="" disabled>Scegli una via ({routes.length})</option>
            {routes.map(r=><option key={r.id} value={r.id}>{r.name}{r.grade?' · '+r.grade:''}</option>)}
          </select>
        </label>:chosen?<div className="cb-wall-chosen"><strong>{chosen.name}{chosen.grade?' · '+chosen.grade:''}</strong>{!editing&&!fixed&&<button onClick={()=>setChoice('')}>Cambia via</button>}</div>:
        <><label>Nome della via<input autoFocus maxLength={150} value={query} placeholder="Cerca o scrivi un nuovo nome" onChange={e=>setQuery(e.target.value)}/></label>
        <div className="cb-wall-matches">{matches.slice(0,8).map(r=><button key={r.id} onClick={()=>setChoice(r.id)}>{r.name} <small>{r.grade}</small></button>)}</div>
        {!props.source&&query.trim().length>=3&&!matches.some(r=>r.name.toLowerCase()===query.trim().toLowerCase())&&<label>Grado francese di «{query.trim()}»<select value={grade} onChange={e=>setGrade(e.target.value)}><option value="">Non lo so ancora</option>{climbingGradeOptions('french').map(g=><option key={g}>{g}</option>)}</select></label>}</>}
        <div className="cb-wall-actions"><button disabled={busy} onClick={()=>setPhase('draw')}>Torna al disegno</button>
        <button className="primary" disabled={busy||(props.source?!chosen:!choice&&(query.trim().length<3||matches.some(r=>r.name.toLowerCase()===query.trim().toLowerCase())))} onClick={()=>void publish()}>{busy?'Pubblicazione…':props.source?'Salva proposta privata':editing?'Salva tracciato':choice?'Pubblica linea':'Crea via e pubblica'}</button></div>
      </>:<>
        {!generic&&<p aria-live="polite">{noSourceRoutes?'Questa foto non ha vie associabili. Per creare una nuova via, usa Aggiungi foto nella scheda della falesia.':!ready?'Apertura revisione…':!points.length?'Tocca dove parte la via.':points.length===1?'Ora tocca il punto successivo.':'Trascina un punto per correggerlo. Due dita per muovere e ingrandire.'}</p>}
        {!generic&&selected!==null&&points[selected]&&<details className="cb-wall-point"><summary>Opzioni punto {selected+1}</summary>
          <label>Simbolo<select value={points[selected].marker??''} onChange={e=>setPoints(points.map((p,i)=>i===selected?{...p,anchorId:undefined,marker:(e.target.value||null) as TopoPointV2['marker']}:p))}>
            <option value="">Punto normale</option><option value="A">Sosta</option><option value="B">Spit</option><option value="P">Chiodo</option><option value="S">Cordino</option><option value="U">Linea incompleta</option></select></label>
          {selected<points.length-1&&<button aria-pressed={points[selected].dottedNext} onClick={()=>setPoints(points.map((p,i)=>i===selected?{...p,dottedNext:!p.dottedNext}:p))}>Tratteggia il tratto successivo</button>}
          <button onClick={()=>{setPoints(points.filter((_,i)=>i!==selected));setSelected(null);}}>Elimina punto</button></details>}
        {photo.file&&!published&&<details><summary>Didascalia facoltativa</summary><input aria-label="Didascalia" maxLength={300} value={props.caption} onChange={e=>props.setCaption(e.target.value)}/></details>}
        {photo.file&&!published&&<small>Pubblicando confermi di poter condividere la foto.</small>}
        <div className="cb-wall-actions">
        {imageOnly&&photo.file&&!published&&<button className="primary" disabled={busy} onClick={()=>void action(props.onPhotosOnly)}>{busy?'Pubblicazione…':props.pendingCount>1?'Pubblica '+props.pendingCount+' foto':'Pubblica foto'}</button>}
        {!generic&&points.length>0&&<><button disabled={busy||!ready} onClick={()=>{setPoints(points.slice(0,-1));setSelected(null);}}>Annulla ultimo punto</button>
        <button className="primary" disabled={busy||!ready||points.length<2||!!editing&&!dirty} onClick={()=>{setError('');setPhase('identify');}}>Fine linea</button></>}
        </div></>}
    </footer>
  </dialog>,document.body);
}
