import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/api';
import {communityTrackSegments,loadCommunityTrackXml,activityName,displayCommunityTitle} from '../lib/communityTracks';
import {computeGain,totalDistanceM} from '../lib/elevation';
import type {Route} from '../types';
import {IndexResultRow} from '../cimabecco-v1';
import {ProfileTrackPhoto} from './ProfileTrackPhoto';
import {RouteThumb} from './RouteThumb';

type Row={id:string;title:string;description:string;activity:string;owner_name:string};
type Preview={route:Route|null;distance:number;gain:number|null};
// One bounded download per visible route and browser session; the full GPX remains in storage.
const cache=new Map<string,Promise<Preview|null>>();
function previewFor(id:string):Promise<Preview|null>{
 let existing=cache.get(id);if(existing)return existing;
 existing=(async()=>{try{
  const {data,error}=await supabase.from('cima_community_tracks').select('storage_path').eq('id',id).eq('visible',true).maybeSingle();
  if(error||!data?.storage_path)return null;
  const xml=await loadCommunityTrackXml(data.storage_path),routes=communityTrackSegments(xml,'Traccia community');
  const distance=routes.reduce((sum,r)=>sum+totalDistanceM(r.coordinates),0);
  const gain=routes.every(r=>r.elevationAvailable)?routes.reduce((sum,r)=>sum+computeGain(r.coordinates).gainM,0):null;
  const r=routes.length===1?routes[0]:null;
  const step=r?Math.max(1,Math.ceil(r.coordinates.length/1200)):1;
  const route=r?{...r,coordinates:r.coordinates.filter((_,i)=>i%step===0||i===r.coordinates.length-1)}:null;
  return {route,distance,gain};
 }catch{return null;}})();
 if(cache.size>=100)cache.delete(cache.keys().next().value!);
 cache.set(id,existing);return existing;
}
export function CommunityTrackIndexRow({row,photo}:{row:Row;photo?:string}){
 const host=useRef<HTMLSpanElement>(null),[near,setNear]=useState(false),[preview,setPreview]=useState<Preview|null>(null);
 useEffect(()=>{const node=host.current;if(!node)return;if(typeof IntersectionObserver==='undefined'){setNear(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setNear(true);observer.disconnect();}},{rootMargin:'180px'});observer.observe(node);return()=>observer.disconnect();},[]);
 useEffect(()=>{let active=true;setPreview(null);if(near)void previewFor(row.id).then(result=>{if(active)setPreview(result);});return()=>{active=false;};},[near,row.id]);
 const metrics=preview?[{label:'Distanza',value:(preview.distance/1000).toLocaleString('it-IT',{maximumFractionDigits:1})+' km'},...(preview.gain===null?[]:[{label:'Dislivello stimato',value:'+'+Math.round(preview.gain).toLocaleString('it-IT')+' m'}])]:[];
 return <><span ref={host} className="cb-community-track-sentinel" aria-hidden="true"/><IndexResultRow href={'/#attivita/'+row.id} title={displayCommunityTitle(row.title)} eyebrow={activityName(row.activity)+' · COMMUNITY'} summary={'di '+row.owner_name} metrics={metrics} media={<span className={'cb-community-track-visual'+(photo?' has-photo':'')}>{photo&&<ProfileTrackPhoto path={photo}/>}<span className="cb-community-track-visual__route">{preview?.route?<RouteThumb route={preview.route} animate={false} schematicOnly indexPreview/>:<span aria-hidden="true">↗</span>}</span></span>}/></>;
}
