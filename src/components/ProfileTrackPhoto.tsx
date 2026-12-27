import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/api';
/** Load an approved image only when its card is near the viewport. Storage RLS applies. */
export function ProfileTrackPhoto({path}:{path:string}){
 const host=useRef<HTMLSpanElement>(null);
 const [near,setNear]=useState(false),[url,setUrl]=useState<string|null>(null);
 useEffect(()=>{const node=host.current;if(!node)return;if(typeof IntersectionObserver==='undefined'){setNear(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setNear(true);observer.disconnect();}},{rootMargin:'250px'});
  observer.observe(node);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{let active=true,objectUrl:string|null=null;setUrl(null);if(!near)return;
  void (async()=>{try{const {data,error}=await supabase.storage.from('community-track-photos').download(path);if(error||!data)return;const next=URL.createObjectURL(data);if(active){objectUrl=next;setUrl(next);}else URL.revokeObjectURL(next);}catch{/* Optional preview. */}})();
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path,near]);
 return <span ref={host} className="cb-profile-photo-preview">{url&&<img src={url} alt="" loading="lazy" decoding="async"/>}</span>;
}
