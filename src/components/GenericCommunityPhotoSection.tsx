import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {useHash} from '../lib/accountRoute';
import {AuthModal} from './AuthModal';
import {ClimbingCommunityGallery} from './ClimbingCommunityGallery';

/** Le foto sono associate solo a una scheda pubblicata e riconosciuta nell'atlante. */
export function GenericCommunityPhotoSection(){
 const hash=useHash();
 const [target,setTarget]=useState<string|null>(null),[authOpen,setAuthOpen]=useState(false);
 useEffect(()=>{
  let active=true;
  const match=hash.match(/^#route\/([a-z0-9-]+)(?:[/?]|$)/i);
  const path=match?'/route/'+match[1]+'/':window.location.pathname.replace(/\/?$/,'/');
  setTarget(null);
  if(path==='/')return;
  void supabase.from('cima_atlas_entities').select('kind,atlas_id').eq('path',path).eq('publication_state','published').limit(2).then(({data,error})=>{
   if(active&&!error&&data?.length===1)setTarget('atlas|'+data[0].kind+'|'+data[0].atlas_id);
  });
  return()=>{active=false;};
 },[hash]);
 if(!target)return null;
 return <><ClimbingCommunityGallery key={target} siteId={target} routes={[]} generic onSignIn={()=>setAuthOpen(true)}/>{authOpen&&<AuthModal onClose={()=>setAuthOpen(false)}/>}</>;
}
