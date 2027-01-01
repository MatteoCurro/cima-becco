import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from '../lib/api';
import {useAuthUser} from '../lib/auth';
import {prepareCommunityPhoto,validatePhotoFile} from '../lib/communityPhotoPreparation';
import {blobToBase64} from '../lib/moderate';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {publicProfileHref} from '../lib/accountNavigation';
import {submitClimbingContribution,type ClimbingState} from '../lib/climbingContributions';
import {decodeTopoPath} from '../lib/climbingTopoPath';
import {climbingGradeOptions} from '../lib/climbingGradeAdapter';
import {ClimbingWallEditor,type WallPhoto,type WallLine,type WallRoute} from './ClimbingWallEditor';
import './climbingPhotoTopos.css';
import './climbingWall.css';

export type WallIntent={action:'photo'|'draw';key:number};
type Place={id:string;name:string};
type Props={siteId:string;routes:readonly CuratedClimbingRow[];onSignIn:()=>void;generic?:boolean;
  parentId?:string;places?:readonly Place[];routeId?:string;intent?:WallIntent|null;
  existingPhotos?:readonly {url:string;label:string}[];onSourceDraw?:()=>void;onPublished?:()=>void};
const noPlaces:readonly Place[]=[];
const noRoutes:readonly CuratedClimbingRow[]=[];

function usePhotoUrl(photo?:WallPhoto){
  const [result,setResult]=useState({path:'',url:'',failed:false});
  const [attempt,setAttempt]=useState(0);
  const path=photo?.storage_path,local=photo?.url;
  useEffect(()=>{
    if(!path||local)return;
    let active=true,objectUrl='';
    void supabase.storage.from('community-climbing-photos').download(path).then(({data,error})=>{
      if(!active)return;
      if(error||!data){setResult({path,url:'',failed:true});return;}
      objectUrl=URL.createObjectURL(data);setResult({path,url:objectUrl,failed:false});
    }).catch(()=>{if(active)setResult({path,url:'',failed:true});});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[path,local,attempt]);
  return {url:local||(result.path===path?result.url:''),failed:!local&&result.path===path&&result.failed,
    retry:()=>{setResult({path:'',url:'',failed:false});setAttempt(i=>i+1);}};
}

function PhotoThumb({photo,index,selected,onClick}:{photo:WallPhoto;index:number;selected:boolean;onClick:()=>void}){
  const ref=useRef<HTMLButtonElement>(null),[near,setNear]=useState(false);
  useEffect(()=>{const el=ref.current;if(!el)return;
    if(typeof IntersectionObserver==='undefined'){setNear(true);return;}
    const io=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setNear(true);io.disconnect();}});
    io.observe(el);return()=>io.disconnect();
  },[]);
  const {url}=usePhotoUrl(near?photo:undefined);
  return <button ref={ref} aria-label={'Foto '+(index+1)} aria-pressed={selected} onClick={onClick}>
    {url?<img alt="" src={url}/>:index+1}</button>;
}

function WallLines({lines,routes,focus,onFocus}:{lines:WallLine[];routes:WallRoute[];focus:string;onFocus:(id:string)=>void}){
  return <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Vie sulla parete">
    {lines.map((l,i)=>{const pts=decodeTopoPath(l.path);if(!pts.length)return null;
      const active=focus===l.route_id,name=routes.find(r=>r.id===l.route_id)?.name??'Via '+(i+1);
      return <g key={l.route_id} role="button" aria-label={name} tabIndex={0} aria-pressed={active}
        onClick={()=>onFocus(l.route_id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onFocus(l.route_id);}}}>
        {pts.slice(1).map((p,j)=><g key={j}><line x1={pts[j].x*1000} y1={pts[j].y*1000} x2={p.x*1000} y2={p.y*1000} stroke="#18231c" strokeWidth={active?12:8}/>
          <line x1={pts[j].x*1000} y1={pts[j].y*1000} x2={p.x*1000} y2={p.y*1000} stroke={active?'#ff388c':'#fff'} strokeWidth={active?7:4} strokeDasharray={pts[j].dottedNext?'12 9':undefined}/></g>)}
        <polyline points={pts.map(p=>p.x*1000+','+p.y*1000).join(' ')} stroke="transparent" strokeWidth="32" fill="none" pointerEvents="stroke"/>
        <circle cx={pts[0].x*1000} cy={pts[0].y*1000} r="22" fill={active?'#b90856':'#183c2b'} stroke="white" strokeWidth="3"/>
        <text x={pts[0].x*1000} y={pts[0].y*1000+8} textAnchor="middle" fill="white" fontSize="24">{i+1}</text></g>;})}</svg>;
}

export function ClimbingCommunityGallery({siteId,routes=noRoutes,onSignIn,generic=false,parentId=siteId,places=noPlaces,routeId,intent,existingPhotos=[],onPublished,onSourceDraw}:Props){
  const user=useAuthUser(),uid=user?.id;
  const [photos,setPhotos]=useState<WallPhoto[]>([]),[lines,setLines]=useState<WallLine[]>([]);
  const [states,setStates]=useState<ClimbingState[]>([]),[localRoutes,setLocalRoutes]=useState<WallRoute[]>([]);
  const [authors,setAuthors]=useState<Record<string,string>>({});
  const [staged,setStaged]=useState<WallPhoto[]>([]),[photoId,setPhotoId]=useState(''),[focus,setFocus]=useState(routeId??'');
  const [editor,setEditor]=useState<'new'|'edit'|null>(null),[edit,setEdit]=useState<WallLine>();
  const [picking,setPicking]=useState(false),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
  const [pending,setPending]=useState<'photo'|'draw'|'edit'|null>(null);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[ready,setReady]=useState(false),[reload,setReload]=useState(0);
  const [form,setForm]=useState<'caption'|'route'|null>(null),[name,setName]=useState(''),[grade,setGrade]=useState('');
  const input=useRef<HTMLInputElement>(null),section=useRef<HTMLElement>(null),picker=useRef<HTMLDialogElement>(null);
  const localUrls=useRef(new Set<string>()),uploaded=useRef(new Set<string>()),lastIntent=useRef<WallIntent|null>(null);
  const editingBusy=useRef(false);
  const [failedLoad,setFailedLoad]=useState(false);
  useEffect(()=>{const urls=localUrls.current;return()=>{urls.forEach(u=>URL.revokeObjectURL(u));};},[]);
  const parentsKey=JSON.stringify([...new Set([parentId,...places.map(p=>p.id)])]);
  const routesKey=JSON.stringify(routes.map(r=>r.id));
  useEffect(()=>{
    let active=true;setReady(false);setFailedLoad(false);setError('');
    void (async()=>{
      let q=supabase.from('cima_climbing_photos').select('id,site_id,sector_id,owner_id,storage_path,caption,status').eq('site_id',siteId);
      q=uid?q.or('status.eq.approved,owner_id.eq.'+uid):q.eq('status','approved');
      const [pics,catalog]=await Promise.all([q.order('created_at',{ascending:false}).limit(100),
        generic?Promise.resolve({data:[],error:null}):supabase.rpc('cima_wall_catalog',{p_parents:JSON.parse(parentsKey),p_routes:JSON.parse(routesKey)})]);
      if(pics.error||catalog.error)throw Error();
      const list=(pics.data??[]) as WallPhoto[],ids=list.map(p=>p.id);
      const [publicLines,myLines,profiles]=await Promise.all([
        ids.length&&!generic?supabase.from('cima_climbing_topo_published').select('photo_id,route_id,path').in('photo_id',ids).order('route_id'):Promise.resolve({data:[],error:null}),
        ids.length&&!generic&&uid?supabase.rpc('cima_my_wall_lines',{p_photos:ids}):Promise.resolve({data:[],error:null}),
        ids.length?supabase.from('cima_public_profiles').select('user_id,display_name').in('user_id',[...new Set(list.map(p=>p.owner_id))]).eq('is_public',true):Promise.resolve({data:[]})]);
      if(publicLines.error||myLines.error)throw Error();
      if(!active)return;
      const own=new Set((myLines.data??[]).map((l:WallLine)=>l.photo_id+'|'+l.route_id));
      setPhotos(list);setStates(catalog.data??[]);setAuthors(Object.fromEntries((profiles.data??[]).map(a=>[a.user_id,a.display_name])));
      setLines((publicLines.data??[]).map(l=>({...l,mine:own.has(l.photo_id+'|'+l.route_id)})));setReady(true);
    })().catch(()=>{if(active){setFailedLoad(true);setError('Impossibile aprire la galleria.');}});
    return()=>{active=false;};
  },[siteId,parentsKey,routesKey,uid,generic,reload]);

  const allRoutes=useMemo(()=>{
    const map=new Map<string,WallRoute>(routes.map(r=>[r.id,{id:r.id,name:r.name,grade:r.gradeReported,scale:r.gradeSystemReported,parent:r.parentId}]));
    for(const s of states.filter(s=>s.entity_kind==='route')){
      const id=s.entity_id.startsWith('community:')?'cragguide:'+s.entity_id:s.entity_id,old=map.get(id);
      map.set(id,{id,name:String(s.facts.name??old?.name??'Via'),grade:String(s.facts.gradeReported??old?.grade??''),scale:String(s.facts.gradeSystemReported??old?.scale??''),parent:String(s.facts.parentId??old?.parent??parentId),version:s.version});
    }
    for(const r of localRoutes)map.set(r.id,r);return [...map.values()];
  },[routes,states,localRoutes,parentId]);
  const parents=[...new Map([...places,{id:parentId,name:places.find(p=>p.id===parentId)?.name??(parentId===siteId?'Falesia':'Settore attuale')},...states.filter(s=>s.entity_kind==='sector'||s.entity_kind==='subsector').map(s=>({id:s.entity_id,name:String(s.facts.name??'Settore')}))].map(p=>[p.id,p])).values()];
  const visiblePhotos=photos.filter(p=>!p.sector_id||parentId===siteId||p.sector_id===parentId);
  const photo=staged.find(p=>p.id===photoId)??visiblePhotos.find(p=>p.id===photoId)??(routeId?visiblePhotos.find(p=>lines.some(l=>l.photo_id===p.id&&l.route_id===routeId)):undefined)??visiblePhotos[0];
  const photoLines=lines.filter(l=>l.photo_id===photo?.id);
  const focused=photoLines.find(l=>l.route_id===focus);
  const route=allRoutes.find(r=>r.id===focus);
  const {url,failed,retry}=usePhotoUrl(photo);
  const open=(what:'photo'|'draw'|'edit')=>{
    setError('');setNotice('');setForm(null);
    if(!uid){setPending(what);onSignIn();return;}
    if(what==='draw'&&!photo&&onSourceDraw){onSourceDraw();return;}
    if(what==='photo'||!photo){setPicking(true);return;}
    const target=what==='edit'?focused:routeId?photoLines.find(l=>l.route_id===routeId):undefined;
    if(target&&!target.mine){setError('Questa via è già disegnata su questa foto. Puoi scegliere un’altra foto.');section.current?.scrollIntoView({block:'center'});return;}
    setEdit(target);setEditor(target?'edit':'new');
  };
  useEffect(()=>{if(intent&&intent!==lastIntent.current&&ready){lastIntent.current=intent;open(intent.action);}},[intent,ready]);
  useEffect(()=>{if(uid&&pending&&ready){setPending(null);open(pending);}},[uid,pending,ready]);
  useEffect(()=>{if(picking){picker.current?.showModal();}},[picking]);
  const choose=(files:File[])=>{
    if(!files.length)return;
    try{if(files.length>5)throw Error('Scegli al massimo cinque foto.');files.forEach(validatePhotoFile);
      const pending=files.map(file=>{const id=crypto.randomUUID(),url=URL.createObjectURL(file);localUrls.current.add(url);
        return {id,owner_id:uid!,site_id:siteId,sector_id:parentId===siteId?null:parentId,storage_path:uid+'/'+id+'.jpg',caption:'',status:'pending',file,url};});
      setStaged(pending);setPhotoId(pending[0].id);setPicking(false);setEdit(undefined);setEditor('new');setError('');setFocus('');
    }catch(e){setError((e as Error).message);}
  };
  const upload=async(p:WallPhoto)=>{
    if(!p.file||uploaded.current.has(p.id))return;
    const jpeg=await prepareCommunityPhoto(p.file);
    const {data,error}=await supabase.functions.invoke('community-climbing-photo',{body:{photo_id:p.id,site_id:siteId,sector_id:p.sector_id,caption:p.caption,rights_confirmed:true,image:await blobToBase64(jpeg)}});
    if(error||data?.id!==p.id||data.status!=='approved')throw Error('Caricamento non riuscito. La foto è ancora qui: riprova.');
    uploaded.current.add(p.id);const saved={...p,file:undefined,status:'approved'};
    setPhotos(old=>[saved,...old.filter(x=>x.id!==p.id)]);
  };
  const close=()=>{if(staged.length>1&&staged.some(p=>!uploaded.current.has(p.id))&&!window.confirm('Uscire senza pubblicare le altre foto selezionate?'))return;setEditor(null);setEdit(undefined);setStaged([]);setDirty(false);};
  const uploadAll=async()=>{for(const p of staged)await upload(p);setNotice(staged.length===1?'Foto pubblicata.':'Foto pubblicate.');close();onPublished?.();};
  const saved=(line:WallLine,r:WallRoute)=>{
    setLines(old=>[...old.filter(l=>!(l.photo_id===line.photo_id&&l.route_id===line.route_id)),line].sort((a,b)=>a.route_id.localeCompare(b.route_id)));
    setLocalRoutes(old=>[...old.filter(item=>item.id!==r.id),r]);setFocus(r.id);onPublished?.();
  };
  const switchPhoto=(p:WallPhoto)=>{if(editingBusy.current)return;if(dirty&&!window.confirm('Cambiare foto e scartare il disegno in corso?'))return;setPhotoId(p.id);setEdit(undefined);setFocus(routeId??'');setForm(null);setError('');};
  const manage=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();setForm(null);}catch(e){setError(e instanceof Error?e.message:'Modifica non riuscita. Riprova.');}finally{setBusy(false);}};
  const saveMeta=async()=>{
    if(!route||!focused?.mine)return;
    const changed:Record<string,string>={};
    if(name.trim()!==route.name)changed.name=name.trim();
    if(grade!==(route.grade??'')){changed.gradeReported=grade;changed.gradeSystemReported=route.scale||'Francese';}
    if(Object.keys(changed).length){await submitClimbingContribution({entityId:route.id.replace(/^cragguide:(?=community:)/,''),kind:'route',action:'edit',patch:changed,sourceUrl:null,note:'',version:route.version??0});
      setLocalRoutes(old=>[...old.filter(r=>r.id!==route.id),{...route,name:name.trim(),grade,version:(route.version??0)+1}]);onPublished?.();}
    setNotice('Via aggiornata.');
  };
  const editCaption=async()=>{if(!photo)return;const {error}=await supabase.rpc('cima_wall_caption',{p_photo:photo.id,p_caption:name});
    if(error)throw Error('Didascalia non salvata.');setPhotos(old=>old.map(p=>p.id===photo.id?{...p,caption:name}:p));setNotice('Didascalia salvata.');};
  const remove=async()=>{if(!photo||!window.confirm('Eliminare questa foto e le sue linee pubblicate?'))return;
    const file=await supabase.storage.from('community-climbing-photos').remove([photo.storage_path]);if(file.error)throw Error('Eliminazione non riuscita.');
    const {error}=await supabase.from('cima_climbing_photos').delete().eq('id',photo.id).eq('owner_id',uid);
    if(error)throw Error('Impossibile completare l’eliminazione. Riprova.');setPhotos(old=>old.filter(p=>p.id!==photo.id));setNotice('Foto eliminata.');};
  const reportDraft=useCallback((dirty:boolean,saving=false)=>{setDirty(dirty);editingBusy.current=saving;},[]);
  return <section className="cb-wall" id="cb-climb-community-photos" ref={section}>
    <header><h2>{generic?'Foto della community':'Foto e vie'}</h2><button onClick={()=>open('photo')}>{visiblePhotos.length?'Aggiungi foto':'Aggiungi la prima foto'}</button></header>
    {error&&!picking&&<p role="alert">{error} {failedLoad&&<button onClick={()=>setReload(n=>n+1)}>Riprova</button>}</p>}
    {notice&&<p role="status">{notice}</p>}
    {photo&&!editor&&<><div className="cb-wall-image">{url?<><img src={url} alt={photo.caption||'Fotografia della parete'}/>{!!photoLines.length&&<WallLines lines={photoLines} routes={allRoutes} focus={focus} onFocus={id=>{setFocus(id);setForm(null);}}/>}</>:
      failed?<button onClick={retry}>Ricarica foto</button>:<span role="status">Apertura foto…</span>}</div>
      {photo.caption&&<p>{photo.caption}</p>}{authors[photo.owner_id]&&publicProfileHref(authors[photo.owner_id])&&<small>Foto di <a href={publicProfileHref(authors[photo.owner_id])!}>@{authors[photo.owner_id]}</a></small>}
      {photo.status!=='approved'&&<small>{photo.status==='pending'?'In revisione':'Non approvata'}</small>}
      {!!photoLines.length&&<div className="cb-wall-list">{photoLines.map((l,i)=>{const r=allRoutes.find(r=>r.id===l.route_id);return <button key={l.route_id} aria-pressed={focus===l.route_id} onClick={()=>{setFocus(l.route_id);setForm(null);}}><b>{i+1}</b>{r?.name??'Via della community'} <small>{r?.grade}</small></button>;})}</div>}
      <div className="cb-wall-actions">{!generic&&photo.status==='approved'&&<button className="primary" disabled={!ready} onClick={()=>open('draw')}>Disegna via</button>}
        {focused?.mine&&<><button onClick={()=>open('edit')}>Modifica tracciato</button>{route&&<button onClick={()=>{setName(route.name);setGrade(route.grade??'');setForm('route');}}>Nome e grado</button>}</>}
        {uid===photo.owner_id&&<details><summary>Gestisci foto</summary><button onClick={()=>{setName(photo.caption);setForm('caption');}}>Modifica didascalia</button><button onClick={()=>void manage(remove)}>Elimina foto</button></details>}</div>
      {form&&<form onSubmit={e=>{e.preventDefault();void manage(form==='route'?saveMeta:editCaption);}}><label>{form==='route'?'Nome della via':'Didascalia'}<input autoFocus value={name} minLength={form==='route'?3:0} maxLength={form==='route'?150:300} onChange={e=>setName(e.target.value)}/></label>
        {form==='route'&&<label>Grado {route?.scale||'francese'}{!route?.scale||/franc/i.test(route.scale)?<select value={grade} onChange={e=>setGrade(e.target.value)}><option value="">Non specificato</option>{[...new Set([...(grade?[grade]:[]),...climbingGradeOptions('french')])].map(g=><option key={g}>{g}</option>)}</select>:<input value={grade} maxLength={30} onChange={e=>setGrade(e.target.value)}/>}</label>}
        <button type="button" disabled={busy} onClick={()=>setForm(null)}>Annulla</button><button disabled={busy}>Salva</button></form>}
    </>}
    {visiblePhotos.length>1&&!editor&&<nav className="cb-wall-film" aria-label="Foto della parete">{visiblePhotos.map((p,i)=><PhotoThumb key={p.id} photo={p} index={i} selected={p.id===photo?.id} onClick={()=>switchPhoto(p)}/>)}</nav>}
    {ready&&!photo&&!generic&&<p>Aggiungi una foto della parete per disegnare la prima linea.</p>}
    {!!existingPhotos.length&&<details className="cb-wall-sources"><summary>Foto di riferimento ({existingPhotos.length})</summary><div>{existingPhotos.map(p=><figure key={p.url}><img loading="lazy" src={p.url} alt={p.label}/><figcaption>{p.label}</figcaption></figure>)}</div></details>}
    {picking&&<dialog className="cb-wall-picker" ref={picker} onCancel={()=>setPicking(false)}><h2>Aggiungi foto</h2><p>Fino a 5 foto, 10 MB ciascuna.</p>
      <label>Scegli dalla galleria<input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>{choose(Array.from(e.target.files??[]));e.target.value='';}}/></label>
      <label>Scatta una foto<input type="file" accept="image/*" capture="environment" onChange={e=>choose(Array.from(e.target.files??[]))}/></label>
      {error&&<p role="alert">{error}</p>}<button onClick={()=>setPicking(false)}>Chiudi</button></dialog>}
    {editor&&photo&&uid&&(url?<ClimbingWallEditor key={photo.id} photo={photo} url={url} userId={uid} routes={allRoutes} lines={photoLines} parents={parents} parentId={parentId} routeId={edit?.route_id??routeId} edit={edit} generic={generic}
      upload={()=>upload(photo)} onClose={close} onSaved={saved} pendingCount={staged.filter(p=>!uploaded.current.has(p.id)).length} onPhotosOnly={uploadAll} caption={photo.caption}
      setCaption={caption=>setStaged(old=>old.map(p=>p.id===photo.id?{...p,caption}:p))} onDirty={reportDraft}
      morePhotos={staged.length>1&&<nav className="cb-wall-film" aria-label="Foto selezionate">{staged.map((p,i)=><button key={p.id} disabled={busy} aria-pressed={p.id===photo.id} aria-label={'Foto '+(i+1)} onClick={()=>switchPhoto(p)}><img alt="" src={p.url}/></button>)}</nav>}/>:
      <p role="status">{failed?'Impossibile aprire la foto.':'Apertura foto…'} {failed&&<button onClick={retry}>Riprova</button>} <button onClick={close}>Chiudi</button></p>)}
  </section>;
}
