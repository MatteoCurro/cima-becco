import {useEffect,useState} from 'react';
import {canonicalEntityHref,canonicalKindLabel,currentFavoritePath,readFavoriteAtPath,readCanonicalFavoriteDetails,setCanonicalFavoriteShared,type CanonicalFavorite} from '../lib/canonicalFavorites';
import {setSavedEntity,useSavedAccountId,useSavedEntities} from '../lib/saved';
import {HeartIcon} from './icons';

export function CanonicalFavoriteButton(){
 const path=currentFavoritePath(),user=useSavedAccountId(),saved=useSavedEntities();
 const [item,setItem]=useState<{path:string;row:CanonicalFavorite}>();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!path||!user)return;
  const c=new AbortController();
  void readFavoriteAtPath(path,c.signal).then(row=>{if(!c.signal.aborted&&row)setItem({path,row});}).catch(()=>{});
  return()=>c.abort();
 },[path,user]);
 if(!path||!user||item?.path!==path)return null;
 const row=item.row,active=saved.has(row.entity_id);
 return <div className="cb-editorial-workspace__bar">
  <button className="btn btn-light" type="button" aria-pressed={active} disabled={busy}
   onClick={()=>{setBusy(true);setError('');void setSavedEntity(row.entity_id,!active).catch(()=>setError('Salvataggio non riuscito.')).finally(()=>setBusy(false));}}>
   <HeartIcon size={16} filled={active}/> {active?'Rimuovi dai preferiti':'Salva nei preferiti'}
  </button>
  {error&&<p role="alert">{error}</p>}
 </div>;
}
export function CanonicalSavedList(){
 const user=useSavedAccountId(),ids=useSavedEntities();
 return user?<FavoriteList key={user} user={user} ids={ids}/>:<p role="status">Attendi il caricamento dei preferiti.</p>;
}
function FavoriteList({user,ids}:{user:string;ids:Set<string>}){
 const [rows,setRows]=useState<Awaited<ReturnType<typeof readCanonicalFavoriteDetails>>|null>(null);
 const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  const c=new AbortController();setRows(null);setError('');
  void readCanonicalFavoriteDetails(user,[...ids],c.signal).then(data=>{if(!c.signal.aborted)setRows(data);}).catch(()=>{if(!c.signal.aborted)setError('Preferiti non disponibili.');});
  return()=>c.abort();
 },[user,ids]);
 const change=async(id:string,shared?:boolean)=>{
  if(busy)return;setBusy(id);setError('');
  try{
   if(shared===undefined)await setSavedEntity(id,false);
   else{await setCanonicalFavoriteShared(user,id,shared);setRows(old=>old?.map(row=>row.id===id?{...row,shared}:row)??null);}
  }catch{setError('Operazione non confermata.');}
  finally{setBusy(null);}
 };
 return <>
  <p>I nuovi preferiti sono privati di default. Puoi scegliere singolarmente cosa mostrare sul profilo pubblico.</p>
  {error&&<p role="alert">{error}</p>}
  {rows===null?!error&&<p role="status">Caricamento…</p>:!rows.length?<p>Nessun altro preferito.</p>:<ul className="ac-rows">{rows.filter(row=>ids.has(row.id)).map(row=><li className="ac-row" key={row.id}>
   <span className="ac-row-text">{row.entity?<><a href={canonicalEntityHref(row.entity)}><strong>{row.entity.display_name}</strong></a><small>{canonicalKindLabel(row.entity.kind)}</small></>:<strong>Scheda non disponibile</strong>}</span>
   <label><input type="checkbox" checked={row.shared} disabled={busy!==null||!row.entity} onChange={event=>void change(row.id,event.target.checked)}/> Condividi sul profilo</label>
   <button className="ac-btn soft sm" type="button" disabled={busy!==null} onClick={()=>void change(row.id)}>Rimuovi</button>
  </li>)}</ul>}
 </>;
}
