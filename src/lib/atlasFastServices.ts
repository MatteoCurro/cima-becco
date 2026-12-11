import {useEffect,useState} from 'react';
import {supabase,SUPABASE_CONFIGURED} from './api';
import type {AtlasFact} from './atlasDossier';
import type {AlpinePlace} from './alpinePlaces';
import type {ShelterEditorialScope} from './shelterEditorial';

const allowed=new Set(['wifi','cardPayments','meals','showers','hotWater','electricity','kitchen','pets','solarPower','hydropower','generatorPower']);
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const fastServicesEnabled=()=>import.meta.env.VITE_ATLAS_V2_FAST_SERVICES_ENABLED==='true';

/** Complete approved service snapshot. Replace only the explicitly scoped facts,
 * so an older browser baseline cannot retain a superseded editorial value.
 * The server has already applied the canonical typed projection and provenance.
 */
export function applyFastServices(place:AlpinePlace,patch:unknown):AlpinePlace{
 if(!object(patch)||patch.schema!==2||!object(patch.facts)||Object.keys(patch.facts).length!==allowed.size)return place;
 const facts={...place.facts};
 for(const [key,fact] of Object.entries(patch.facts)){
  if(!allowed.has(key))return place;
  if(fact===null){delete facts[key];continue;}
  if(!object(fact)||typeof fact.value!=='boolean'||!['reported','derived','estimated'].includes(String(fact.method)))return place;
  const result:AtlasFact={value:fact.value,method:fact.method as AtlasFact['method']};
  for(const name of ['label','sourceId','sourceUrl','licence','sourceUpdatedAt'] as const){
   const value=fact[name];
   if(value===undefined)continue;
   if(typeof value!=='string'||value.length>1000)return place;
   if(name==='sourceUrl'&&!/^https:\/\/[^\s@]+$/.test(value))return place;
   result[name]=value;
  }
  if(!result.sourceId&&!result.sourceUrl)return place;
  facts[key]=result;
 }
 return {...place,facts};
}
export function useFastShelterServices(place:AlpinePlace,scope:ShelterEditorialScope|null):AlpinePlace{
 const kind=scope?.kind,id=scope?.atlasId,key=kind&&id?kind+':'+id:'';
 const [snapshot,setSnapshot]=useState<{key:string;patch:unknown}|null>(null);
 useEffect(()=>{
  if(!kind||!id||!SUPABASE_CONFIGURED||!fastServicesEnabled())return;
  const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),2800);
  void (async()=>{
   try{
    const {data,error}=await supabase.rpc('cima_atlas_v2_services',{p_kind:kind,p_atlas_id:id}).abortSignal(controller.signal);
    if(!controller.signal.aborted&&!error)setSnapshot({key,patch:data});
   }catch{/* Keep the last static verified dossier if the public projection is unavailable. */}
   finally{window.clearTimeout(timer);}
  })();
  return()=>{window.clearTimeout(timer);controller.abort();};
 },[kind,id,key]);
 return key&&snapshot?.key===key?applyFastServices(place,snapshot.patch):place;
}
