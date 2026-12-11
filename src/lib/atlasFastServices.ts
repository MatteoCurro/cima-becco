import {useEffect,useState} from 'react';
import {supabase,SUPABASE_CONFIGURED} from './api';
import {applyRevisionFields} from './atlasV2Projection.mjs';
import type {AlpinePlace} from './alpinePlaces';
import type {ShelterEditorialScope} from './shelterEditorial';
import type {AtlasFieldSpec} from './atlasV2Cms';
import type {AtlasFields} from './editorialCms';

const allowed=new Set(['wifi','cardPayments','meals','showers','hotWater','electricity','kitchen','pets','solarPower','hydropower','generatorPower']);
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const fastServicesEnabled=()=>import.meta.env.VITE_ATLAS_V2_FAST_SERVICES_ENABLED==='true';

/** A small, approved public projection, not a private revision. Reject whole malformed patches. */
export function applyFastServices(place:AlpinePlace,patch:unknown):AlpinePlace{
 if(!object(patch)||patch.schema!==1||!object(patch.facts))return place;
 const specs:AtlasFieldSpec[]=[],fields:AtlasFields={};
 for(const [key,fact] of Object.entries(patch.facts)){
  if(!allowed.has(key)||!object(fact)||!(typeof fact.value==='boolean'||fact.value===null)||typeof fact.label!=='string'||!fact.label.trim()||fact.label.length>200)return place;
  const field_key='fact:'+key;
  specs.push({field_key,path:['facts',key,'value'],label:fact.label,value_type:'boolean',min_value:null,max_value:null,max_length:500,source_value:null,position:0});
  fields[field_key]=fact.value;
 }
 try{return applyRevisionFields(place as unknown as Record<string,unknown>,specs,fields) as unknown as AlpinePlace;}catch{return place;}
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
