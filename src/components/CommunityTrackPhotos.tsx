import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {useAuthUser} from '../lib/auth';
import {prepareCommunityPhoto} from '../lib/communityPhotoPreparation';
import {blobToBase64} from '../lib/moderate';
import type {Route} from '../types';
type Photo={id:string;track_id:string;owner_id:string;storage_path:string;segment_index:number;point_index:number;caption:string;status:'pending'|'approved'|'rejected'};
export function CommunityTrackPhotos({trackId,ownerId,routes,onPoints,onPreview}:{trackId:string;ownerId:string;routes:Route[];onPoints:(points:{id:string;name:string;lat:number;lng:number}[])=>void;onPreview:(point:[number,number]|null)=>void}){
 const user=useAuthUser();const [photos,setPhotos]=useState<Photo[]>([]),[urls,setUrls]=useState<Record<string,string>>({}),[file,setFile]=useState<File|null>(null),[caption,setCaption]=useState(''),[segment,setSegment]=useState(0),[point,setPoint]=useState(0),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [rights,setRights]=useState(false);
 const owner=user?.id===ownerId;
 const load=useCallback(async()=>{const {data,error}=await supabase.from('cima_community_track_photos').select('id,track_id,owner_id,storage_path,segment_index,point_index,caption,status').eq('track_id',trackId).order('created_at',{ascending:true});if(!error)setPhotos((data??[]) as Photo[]);},[trackId]);
 useEffect(()=>{void load();},[load,user?.id]);
 useEffect(()=>{let active=true;const created:string[]=[];setUrls({});
  void Promise.all(photos.map(async p=>{try{const {data,error}=await supabase.storage.from('community-track-photos').download(p.storage_path);if(error||!data)return null;const url=URL.createObjectURL(data);created.push(url);return [p.id,url] as const;}catch{return null;}})).then(items=>{if(active)setUrls(Object.fromEntries(items.filter((x):x is readonly [string,string]=>!!x)));else created.forEach(URL.revokeObjectURL);});
  return()=>{active=false;created.forEach(URL.revokeObjectURL);};},[photos]);
 useEffect(()=>{onPoints(photos.flatMap(p=>{const pos=routes[p.segment_index]?.coordinates[p.point_index];return pos&&p.status==='approved'?[{id:p.id,name:p.caption||'Foto della community',lng:pos[0],lat:pos[1]}]:[];}));},[photos,routes,onPoints]);
 useEffect(()=>{const pos=owner&&file?routes[segment]?.coordinates[point]:null;onPreview(pos?[pos[0],pos[1]]:null);},[owner,file,routes,segment,point,onPreview]);
 const send=async()=>{if(!file||!owner||busy)return;setBusy(true);setNotice('');try{const blob=await prepareCommunityPhoto(file);const image=await blobToBase64(blob);
  const {data,error}=await supabase.functions.invoke('community-track-photo',{body:{track_id:trackId,segment,point,caption:caption.trim(),image,rights_confirmed:rights}});if(error)throw error;
  setFile(null);setCaption('');setRights(false);setNotice(data?.status==='approved'?'Foto aggiunta. È visibile agli altri se condividi la traccia e il profilo.':'Foto inviata in revisione.');await load();
 }catch{setNotice('Non è stato possibile inviare la foto. Riprova più tardi.');}finally{setBusy(false);}};
 const remove=async(p:Photo)=>{if(!owner||!window.confirm('Eliminare questa foto?'))return;setBusy(true);const obj=await supabase.storage.from('community-track-photos').remove([p.storage_path]);if(obj.error)setNotice('Foto non eliminata.');else{const row=await supabase.from('cima_community_track_photos').delete().eq('id',p.id);setNotice(row.error?'File rimosso; scheda da ripulire.':'Foto eliminata.');await load();}setBusy(false);};
 return <section>{owner&&<details><summary>Aggiungi una foto</summary><p>La foto viene ripulita dai metadati e pubblicata automaticamente se la traccia e il profilo sono pubblici. Scegli il punto della traccia; evita immagini di persone senza consenso.</p>
  <label>Foto<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
  {routes.length>1&&<label>Segmento<select value={segment} onChange={e=>{setSegment(Number(e.target.value));setPoint(0);}}>{routes.map((_,i)=><option key={i} value={i}>Segmento {i+1}</option>)}</select></label>}
  <label>Punto lungo la traccia<input type="range" min={0} max={Math.max(0,(routes[segment]?.coordinates.length??1)-1)} value={point} onChange={e=>setPoint(Number(e.target.value))}/><small>Punto {point+1} di {routes[segment]?.coordinates.length??0}</small></label>
  <label>Didascalia<input value={caption} maxLength={300} onChange={e=>setCaption(e.target.value)}/></label>
  <label><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/> Dichiaro di avere i diritti e il consenso necessari per pubblicare questa foto.</label>
  <button className="ac-btn primary" disabled={!file||!rights||busy} onClick={()=>void send()}>Invia foto</button></details>}
  {notice&&<p role="status">{notice}</p>}{!photos.length&&<p>Nessuna foto disponibile.</p>}
  <div className="cb-community-photos">{photos.map(p=><figure id={'foto-'+p.id} key={p.id}>{urls[p.id]&&<img src={urls[p.id]} alt={p.caption||'Foto del percorso'} loading="lazy"/>}<figcaption>{p.caption||'Foto del percorso'}{owner&&p.status!=='approved'?' · '+(p.status==='pending'?'in revisione':'non approvata'):''}</figcaption>{owner&&<button className="ac-btn soft" disabled={busy} onClick={()=>void remove(p)}>Elimina foto</button>}</figure>)}</div>
 </section>;
}
