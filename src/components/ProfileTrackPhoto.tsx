import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
/** Reads only the already-approved photo through Storage RLS; no public URL. */
export function ProfileTrackPhoto({path}:{path:string}){
 const [url,setUrl]=useState<string|null>(null);
 useEffect(()=>{let active=true,objectUrl:string|null=null;setUrl(null);
  void (async()=>{try{const {data,error}=await supabase.storage.from('community-track-photos').download(path);if(error||!data)return;const next=URL.createObjectURL(data);if(active){objectUrl=next;setUrl(next);}else URL.revokeObjectURL(next);}catch{/* Optional preview. */}})();
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path]);
 return url?<img src={url} alt="" loading="lazy" decoding="async"/>:null;
}
