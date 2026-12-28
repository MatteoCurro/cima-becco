import {useEffect,useRef,useState,type ReactNode} from 'react';
import {supabase} from '../lib/api';

/** Only approved photographs for this exact crag; fetch as its result nears view. */
export function CommunityCragThumbnail({siteId,fallback}:{siteId:string;fallback?:ReactNode}){
 const host=useRef<HTMLSpanElement>(null);
 const [near,setNear]=useState(false),[url,setUrl]=useState<string|null>(null);
 useEffect(()=>{const node=host.current;if(!node)return;if(typeof IntersectionObserver==='undefined'){setNear(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setNear(true);observer.disconnect();}},{rootMargin:'250px'});observer.observe(node);return()=>observer.disconnect();},[]);
 useEffect(()=>{let active=true,objectUrl:string|null=null;setUrl(null);if(!near)return;
  void (async()=>{try{const {data,error}=await supabase.from('cima_climbing_photos').select('storage_path').eq('site_id',siteId).eq('status','approved').order('created_at',{ascending:false}).limit(1).maybeSingle();if(error||!data?.storage_path)return;const image=await supabase.storage.from('community-climbing-photos').download(data.storage_path);if(image.error||!image.data)return;const next=URL.createObjectURL(image.data);if(active){objectUrl=next;setUrl(next);}else URL.revokeObjectURL(next);}catch{/* The Atlas fallback remains available offline. */}})();
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[near,siteId]);
 return <span ref={host} className="cb-crag-index-image">{url?<><img src={url} alt="Foto della falesia condivisa dalla community" loading="lazy"/><small>COMMUNITY</small></>:fallback}</span>;
}
