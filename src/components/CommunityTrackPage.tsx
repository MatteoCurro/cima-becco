import {useEffect,useMemo,useState} from 'react';
import {supabase} from '../lib/api';
import {activityName,communityTrackSegments,displayCommunityTitle,loadCommunityTrackXml,type CommunityTrack} from '../lib/communityTracks';
import type {Route} from '../types';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {DossierTemplate} from '../cimabecco-v1/DossierTemplate';
import {MapContextLabel} from './MapContextLabel';
import {useHash} from '../lib/accountRoute';
import {CommunityTrackPhotos} from './CommunityTrackPhotos';
import {publicProfileHref} from '../lib/accountNavigation';
import {simplifyToBudget} from '../lib/loadRoute';
import {DetailMetrics,type DetailMetric} from './DetailPrimitives';
import {ElevationProfile} from './ElevationProfile';
import {computeGain,totalDistanceM} from '../lib/elevation';
import {useAuthUser} from '../lib/auth';
export function CommunityTrackPage(){
 const id=useHash().slice('#attivita/'.length);
 const [item,setItem]=useState<CommunityTrack|null>(null),[routes,setRoutes]=useState<Route[]>([]),[message,setMessage]=useState('Caricamento…'),[xml,setXml]=useState('');
 const [photos,setPhotos]=useState<{id:string;name:string;lat:number;lng:number}[]>([]),[preview,setPreview]=useState<[number,number]|null>(null);
 const [author,setAuthor]=useState<string|null>(null);
 const [shareNotice,setShareNotice]=useState('');
 const user=useAuthUser();const [editing,setEditing]=useState(false),[editTitle,setEditTitle]=useState(''),[editDescription,setEditDescription]=useState(''),[editStatus,setEditStatus]=useState(''),[saving,setSaving]=useState(false);
 const mapRoutes=useMemo(()=>routes.map(route=>({...route,coordinates:simplifyToBudget(route.coordinates)})),[routes]);
 const metrics=useMemo<DetailMetric[]>(()=>{if(!routes.length)return [];const metres=(n:number)=>Math.round(n).toLocaleString('it-IT')+' m';const distance=routes.reduce((sum,r)=>sum+totalDistanceM(r.coordinates),0);const result:DetailMetric[]=[{label:'Distanza',value:(distance/1000).toLocaleString('it-IT',{maximumFractionDigits:2})+' km',icon:'route'}];
  if(routes.every(r=>r.elevationAvailable)){const heights=routes.map(r=>computeGain(r.coordinates));result.push({label:'Dislivello + stimato',value:metres(heights.reduce((s,h)=>s+h.gainM,0)),icon:'elevation-up'},{label:'Dislivello − stimato',value:metres(heights.reduce((s,h)=>s+h.lossM,0)),icon:'elevation-down'});}
  return result;},[routes]);
 const profileRoutes=useMemo(()=>routes.filter(r=>r.elevationAvailable).map(r=>{const points=r.coordinates;const stride=Math.max(1,Math.ceil(points.length/4000));return {...r,coordinates:points.filter((_,i)=>i%stride===0||i===points.length-1)};}),[routes]);
 useEffect(()=>{let active=true;setItem(null);setRoutes([]);setPhotos([]);setPreview(null);setAuthor(null);setXml('');setEditing(false);setEditStatus('');setShareNotice('');setMessage('Caricamento…');
  void (async()=>{const {data,error}=await supabase.from('cima_community_tracks').select('*').eq('id',id).maybeSingle();if(error||!data)throw Error('Traccia non disponibile o privata.');
   const row=data as CommunityTrack,source=await loadCommunityTrackXml(row.storage_path),segments=communityTrackSegments(source,row.title);
   if(!segments.length)throw Error('Nessuna geometria disponibile.');if(active){setItem(row);setRoutes(segments);setXml(source);setMessage('');}
   const profile=await supabase.from('cima_public_profiles').select('display_name').eq('user_id',row.owner_id).eq('is_public',true).maybeSingle();if(active&&!profile.error&&profile.data)setAuthor(profile.data.display_name);
  })().catch(e=>{if(active)setMessage(e instanceof Error?e.message:'Traccia non disponibile.');});return()=>{active=false;};},[id]);
 const download=()=>{const url=URL.createObjectURL(new Blob([xml],{type:'application/gpx+xml'}));const a=document.createElement('a');a.href=url;a.download='traccia-community.gpx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const sendToGarmin=async()=>{const file=new File([xml],(item?.title||'traccia').replace(/[^a-z0-9_-]+/gi,'-').slice(0,60)+'.gpx',{type:'application/gpx+xml'});try{if(navigator.canShare?.({files:[file]})&&navigator.share){await navigator.share({files:[file],title:item?.title});setShareNotice('Seleziona Garmin Connect nel menu di condivisione e salva il percorso.');}else{download();setShareNotice('GPX scaricato. Aprilo o importalo in Garmin Connect, poi scegli «Invia al dispositivo».');}}catch(e){if(e instanceof Error&&e.name==='AbortError')return;setShareNotice('Apri il GPX scaricato in Garmin Connect e scegli «Invia al dispositivo».');download();}};
 const saveEdit=async()=>{if(!item||!editTitle.trim()||saving)return;setSaving(true);setEditStatus('');try{const {data,error}=await supabase.from('cima_community_tracks').update({title:editTitle.trim(),description:editDescription.trim()}).eq('id',item.id).select('id').maybeSingle();if(error||!data)throw Error();setItem({...item,title:editTitle.trim(),description:editDescription.trim()});setEditing(false);setEditStatus('Modifiche salvate.');}catch{setEditStatus('Modifiche non salvate. Riprova.');}finally{setSaving(false);}};
 return <DossierPageShell category="itinerari" backHref="/#account" backLabel="Il mio Becco" stageLabel="Traccia community" railLabel="Attività community" stage={item?<div className="cbv1-detail-map"><MapContextLabel kicker="TRACCIA COMMUNITY" title={displayCommunityTitle(item.title)}/><AlpineAtlasMap places={[]} kind="borgo" presentation="detail" initialBasemap="topo" routes={mapRoutes} naturalPoints={photos.map(p=>({slug:p.id,name:p.name,lat:p.lat,lng:p.lng,subtype:'photo'}))} onNaturalSelect={p=>document.getElementById('foto-'+p.slug)?.scrollIntoView({block:'center',behavior:'smooth'})} hoverPoint={preview} height="100%" caption={displayCommunityTitle(item.title)}/></div>:<div className="cbv1-profile__stage">{message}</div>}>
  <DossierTemplate eyebrow="COMMUNITY / TRACCIA CONDIVISA" title={item?displayCommunityTitle(item.title):'Attività'} summary={item?<>{activityName(item.activity)}{author&&publicProfileHref(author)&&<> · <a href={publicProfileHref(author)!}>@{author}</a></>}</>:message}
   metrics={<DetailMetrics items={metrics} label="Metriche calcolate dal GPX"/>}
   actions={item&&xml?<div className="cb-profile-social-actions"><button className="ac-btn primary" onClick={download}>Scarica GPX originale</button><button className="ac-btn soft" onClick={()=>void sendToGarmin()}>Condividi con Garmin Connect</button>{user?.id===item.owner_id&&<button className="ac-btn soft" onClick={()=>{setEditTitle(item.title);setEditDescription(item.description);setEditing(!editing);}}>Modifica titolo e racconto</button>}{shareNotice&&<p role="status">{shareNotice}</p>}{editStatus&&<p role="status">{editStatus}</p>}</div>:undefined}
   sections={item?[...(editing?[{id:'modifica',title:'Modifica la traccia',content:<div className="cb-track-manager"><label>Titolo<input value={editTitle} maxLength={150} onChange={e=>setEditTitle(e.target.value)}/></label><label>Racconto<textarea value={editDescription} maxLength={5000} onChange={e=>setEditDescription(e.target.value)}/></label><div className="cb-profile-social-actions"><button className="ac-btn primary" disabled={!editTitle.trim()||saving} onClick={()=>void saveEdit()}>Salva modifiche</button><button className="ac-btn soft" disabled={saving} onClick={()=>setEditing(false)}>Annulla</button></div></div>}]:[]),...(profileRoutes.length?[{id:'altimetria',title:'Profilo altimetrico',content:<>{routes.length>1&&<p>Segmenti separati: nessun collegamento artificiale tra le parti.</p>}{profileRoutes.map((track,i)=><section key={track.slug}>{profileRoutes.length>1&&<h3>Segmento {i+1}</h3>}<ElevationProfile points={track.coordinates} onHoverIndex={index=>{const p=index===null?null:track.coordinates[index];setPreview(p?[p[0],p[1]]:null);}}/></section>)}<p>Quote riportate nel GPX; dislivello stimato dai punti registrati.</p></>}]:[{id:'altimetria',title:'Profilo altimetrico',content:<p>Quote non disponibili nel GPX.</p>}]),{id:'racconto',title:'Il racconto',content:<p>{item.description||'Nessuna descrizione aggiunta.'}</p>},{id:'foto',title:'Foto lungo il percorso',content:<CommunityTrackPhotos trackId={item.id} ownerId={item.owner_id} routes={routes} onPoints={setPhotos} onPreview={setPreview}/>},{id:'riferimento',title:'Percorso e riferimenti',content:<><p>Traccia caricata da una persona della community; non è una relazione ufficiale dell’Atlante.</p>{item.atlas_slug&&<p><a href={'/#route/'+encodeURIComponent(item.atlas_slug)}>Possibile sentiero collegato</a></p>}</>}]:[]}/>
 </DossierPageShell>;
}
