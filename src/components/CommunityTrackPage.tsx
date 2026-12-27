import {useEffect,useMemo,useState} from 'react';
import {supabase} from '../lib/api';
import {activityName,communityTrackSegments,loadCommunityTrackXml,type CommunityTrack} from '../lib/communityTracks';
import type {Route} from '../types';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {DossierTemplate} from '../cimabecco-v1/DossierTemplate';
import {MapContextLabel} from './MapContextLabel';
import {useHash} from '../lib/accountRoute';
import {CommunityTrackPhotos} from './CommunityTrackPhotos';
import {publicProfileHref} from '../lib/accountNavigation';
import {simplifyToBudget} from '../lib/loadRoute';
export function CommunityTrackPage(){
 const id=useHash().slice('#attivita/'.length);
 const [item,setItem]=useState<CommunityTrack|null>(null),[routes,setRoutes]=useState<Route[]>([]),[message,setMessage]=useState('Caricamento…'),[xml,setXml]=useState('');
 const [photos,setPhotos]=useState<{id:string;name:string;lat:number;lng:number}[]>([]),[preview,setPreview]=useState<[number,number]|null>(null);
 const [author,setAuthor]=useState<string|null>(null);
 const [shareNotice,setShareNotice]=useState('');
 const mapRoutes=useMemo(()=>routes.map(route=>({...route,coordinates:simplifyToBudget(route.coordinates)})),[routes]);
 useEffect(()=>{let active=true;setItem(null);setRoutes([]);setPhotos([]);setPreview(null);setAuthor(null);setXml('');setMessage('Caricamento…');
  void (async()=>{const {data,error}=await supabase.from('cima_community_tracks').select('*').eq('id',id).maybeSingle();if(error||!data)throw Error('Traccia non disponibile o privata.');
   const row=data as CommunityTrack,source=await loadCommunityTrackXml(row.storage_path),segments=communityTrackSegments(source,row.title);
   if(!segments.length)throw Error('Nessuna geometria disponibile.');if(active){setItem(row);setRoutes(segments);setXml(source);setMessage('');}
   const profile=await supabase.from('cima_public_profiles').select('display_name').eq('user_id',row.owner_id).eq('is_public',true).maybeSingle();if(active&&!profile.error&&profile.data)setAuthor(profile.data.display_name);
  })().catch(e=>{if(active)setMessage(e instanceof Error?e.message:'Traccia non disponibile.');});return()=>{active=false;};},[id]);
 const download=()=>{const url=URL.createObjectURL(new Blob([xml],{type:'application/gpx+xml'}));const a=document.createElement('a');a.href=url;a.download='traccia-community.gpx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const sendToGarmin=async()=>{const file=new File([xml],(item?.title||'traccia').replace(/[^a-z0-9_-]+/gi,'-').slice(0,60)+'.gpx',{type:'application/gpx+xml'});try{if(navigator.canShare?.({files:[file]})&&navigator.share){await navigator.share({files:[file],title:item?.title});setShareNotice('Seleziona Garmin Connect nel menu di condivisione e salva il percorso.');}else{download();setShareNotice('GPX scaricato. Aprilo o importalo in Garmin Connect, poi scegli «Invia al dispositivo».');}}catch(e){if(e instanceof Error&&e.name==='AbortError')return;setShareNotice('Apri il GPX scaricato in Garmin Connect e scegli «Invia al dispositivo».');download();}};
 return <DossierPageShell category="itinerari" backHref="/#account" backLabel="Il mio Becco" stageLabel="Traccia community" railLabel="Attività community" stage={item?<div className="cbv1-detail-map"><MapContextLabel kicker="TRACCIA COMMUNITY" title={item.title}/><AlpineAtlasMap places={[]} kind="borgo" presentation="detail" initialBasemap="topo" routes={mapRoutes} naturalPoints={photos.map(p=>({slug:p.id,name:p.name,lat:p.lat,lng:p.lng,subtype:'photo'}))} onNaturalSelect={p=>document.getElementById('foto-'+p.slug)?.scrollIntoView({block:'center',behavior:'smooth'})} hoverPoint={preview} height="100%" caption={item.title}/></div>:<div className="cbv1-profile__stage">{message}</div>}>
  <DossierTemplate eyebrow="COMMUNITY / TRACCIA CONDIVISA" title={item?.title??'Attività'} summary={item?<>{activityName(item.activity)}{author&&publicProfileHref(author)&&<> · <a href={publicProfileHref(author)!}>@{author}</a></>}</>:message}
   actions={item&&xml?<div className="cb-profile-social-actions"><button className="ac-btn primary" onClick={download}>Scarica GPX originale</button><button className="ac-btn soft" onClick={()=>void sendToGarmin()}>Condividi con Garmin Connect</button>{shareNotice&&<p role="status">{shareNotice}</p>}</div>:undefined}
   sections={item?[{id:'racconto',title:'Il racconto',content:<p>{item.description||'Nessuna descrizione aggiunta.'}</p>},{id:'foto',title:'Foto lungo il percorso',content:<CommunityTrackPhotos trackId={item.id} ownerId={item.owner_id} routes={routes} onPoints={setPhotos} onPreview={setPreview}/>},{id:'riferimento',title:'Percorso e riferimenti',content:<><p>Traccia caricata da una persona della community; non è una relazione ufficiale dell’Atlante.</p>{item.atlas_slug&&<p><a href={'/#route/'+encodeURIComponent(item.atlas_slug)}>Sentiero collegato dall’autore</a></p>}</>}]:[]}/>
 </DossierPageShell>;
}
