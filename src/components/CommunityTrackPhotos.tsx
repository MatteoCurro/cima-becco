import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {useAuthUser} from '../lib/auth';
import {prepareCommunityPhoto} from '../lib/communityPhotoPreparation';
import {blobToBase64} from '../lib/moderate';
import type {Route} from '../types';
import {TrackPhotoLocationPicker} from './TrackPhotoLocationPicker';
type Photo={id:string;track_id:string;owner_id:string;storage_path:string;segment_index:number;point_index:number;caption:string;status:'pending'|'approved'|'rejected'};
export function CommunityTrackPhotos({trackId,ownerId,routes,onPoints,onPreview}:{trackId:string;ownerId:string;routes:Route[];onPoints:(points:{id:string;name:string;lat:number;lng:number}[])=>void;onPreview:(point:[number,number]|null)=>void}){
 const user=useAuthUser();const [photos,setPhotos]=useState<Photo[]>([]),[urls,setUrls]=useState<Record<string,string>>({}),[files,setFiles]=useState<File[]>([]),[fileKey,setFileKey]=useState(0),[caption,setCaption]=useState(''),[segment,setSegment]=useState(0),[point,setPoint]=useState(0),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[previewUrls,setPreviewUrls]=useState<string[]>([]),[positionConfirmed,setPositionConfirmed]=useState(false);
 const [rights,setRights]=useState(false);
 const owner=user?.id===ownerId;
 const load=useCallback(async()=>{const {data,error}=await supabase.from('cima_community_track_photos').select('id,track_id,owner_id,storage_path,segment_index,point_index,caption,status').eq('track_id',trackId).order('created_at',{ascending:true});if(!error)setPhotos((data??[]) as Photo[]);},[trackId]);
 useEffect(()=>{void load();},[load,user?.id]);
 useEffect(()=>{let active=true;const created:string[]=[];setUrls({});
  void Promise.all(photos.map(async p=>{try{const {data,error}=await supabase.storage.from('community-track-photos').download(p.storage_path);if(error||!data)return null;const url=URL.createObjectURL(data);created.push(url);return [p.id,url] as const;}catch{return null;}})).then(items=>{if(active)setUrls(Object.fromEntries(items.filter((x):x is readonly [string,string]=>!!x)));else created.forEach(URL.revokeObjectURL);});
  return()=>{active=false;created.forEach(URL.revokeObjectURL);};},[photos]);
 useEffect(()=>{onPoints(photos.flatMap(p=>{const pos=routes[p.segment_index]?.coordinates[p.point_index];return pos&&p.status==='approved'?[{id:p.id,name:p.caption||'Foto della community',lng:pos[0],lat:pos[1]}]:[];}));},[photos,routes,onPoints]);
 useEffect(()=>{const pos=owner&&files.length&&positionConfirmed?routes[segment]?.coordinates[point]:null;onPreview(pos?[pos[0],pos[1]]:null);},[owner,files,routes,segment,point,positionConfirmed,onPreview]);
 useEffect(()=>{const urls=files.map(file=>URL.createObjectURL(file));setPreviewUrls(urls);return()=>urls.forEach(URL.revokeObjectURL);},[files]);
 const send=async()=>{if(!files.length||!owner||!rights||!positionConfirmed||busy)return;setBusy(true);setNotice('');let done=0,pending=0;try{
  for(const file of files){setNotice('Caricamento foto '+(done+1)+' di '+files.length+'…');const blob=await prepareCommunityPhoto(file);const image=await blobToBase64(blob);
   const {data,error}=await supabase.functions.invoke('community-track-photo',{body:{track_id:trackId,segment,point,caption:caption.trim(),image,rights_confirmed:rights}});if(error)throw error;if(data?.status!=='approved')pending++;done++;}
  setFiles([]);setFileKey(k=>k+1);setCaption('');setRights(false);setPositionConfirmed(false);setNotice(done+' foto aggiunte.'+(pending?' Alcune sono in revisione.':' Sono visibili se traccia e profilo sono pubblici.'));
 }catch(e){setFiles(files.slice(done));setNotice((done?done+' foto caricate. ':'')+(e instanceof Error&&e.message?e.message:'Caricamento non riuscito.')+' Le foto rimanenti possono essere riprovate.');}finally{await load().catch(()=>undefined);setBusy(false);}};
 const remove=async(p:Photo)=>{if(!owner||!window.confirm('Eliminare questa foto?'))return;setBusy(true);const obj=await supabase.storage.from('community-track-photos').remove([p.storage_path]);if(obj.error)setNotice('Foto non eliminata.');else{const row=await supabase.from('cima_community_track_photos').delete().eq('id',p.id);setNotice(row.error?'File rimosso; scheda da ripulire.':'Foto eliminata.');await load();}setBusy(false);};
 return <section>{owner&&<details id="community-photo-upload"><summary className="cb-track-photo-trigger">＋ Aggiungi foto alla traccia</summary><p>La foto viene ripulita dai metadati e pubblicata automaticamente se la traccia e il profilo sono pubblici. Scegli il punto della traccia; evita immagini di persone senza consenso.</p>
  <label className="cb-track-photo-picker"><strong>{files.length?files.length+' foto selezionate':'Scegli fino a 5 foto'}</strong><span>JPEG, PNG o WebP · massimo 10 MB per foto</span><input key={fileKey} type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>{const selected=Array.from(e.target.files??[]);setFiles(selected.slice(0,5));setNotice(selected.length>5?'Puoi aggiungere fino a 5 foto alla volta.':'');}}/></label>{previewUrls.length>0&&<div className="cb-track-photo-previews" aria-label="Foto selezionate">{previewUrls.map((url,i)=><figure key={url}><img src={url} alt={'Anteprima foto '+(i+1)}/><button type="button" aria-label={'Rimuovi foto '+(i+1)} onClick={()=>{setFiles(current=>current.filter((_,index)=>index!==i));setFileKey(k=>k+1);}}>×</button></figure>)}</div>}
  {files.length>0&&<div className="cb-track-photo-fields"><TrackPhotoLocationPicker routes={routes} value={{segment,point}} confirmed={positionConfirmed} onChange={selection=>{setSegment(selection.segment);setPoint(selection.point);setPositionConfirmed(true);}}/>
  <label>Didascalia (facoltativa)<input value={caption} maxLength={300} onChange={e=>setCaption(e.target.value)}/></label>
  <label><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/> Dichiaro di avere i diritti e il consenso necessari per pubblicare questa foto.</label>
  <button className="ac-btn primary" disabled={!files.length||!rights||!positionConfirmed||busy} onClick={()=>void send()}>{busy?'Caricamento…':'Pubblica foto'}</button></div>}</details>}
  {notice&&<p role="status">{notice}</p>}{!photos.length&&<p>Nessuna foto disponibile.</p>}
  <div className="cb-community-photos">{photos.map(p=><figure id={'foto-'+p.id} key={p.id}>{urls[p.id]&&<img src={urls[p.id]} alt={p.caption||'Foto del percorso'} loading="lazy"/>}<figcaption>{p.caption||'Foto del percorso'}{owner&&p.status!=='approved'?' · '+(p.status==='pending'?'in revisione':'non approvata'):''}</figcaption>{owner&&<button className="ac-btn soft" disabled={busy} onClick={()=>void remove(p)}>Elimina foto</button>}</figure>)}</div>
 </section>;
}
