import {useEffect,useState} from 'react';
import {loadAlpinePlaces,type AlpinePlace} from './alpinePlaces';
import {supabase,SUPABASE_CONFIGURED} from './api';
import {canonicalAtlasSlug} from './placePermalinks';
import {shelterEditorialIdentity,shelterEditorialRows} from './shelterEditorialIdentity.mjs';

import pilotRelease from '../data/atlasShelterEditorialPilotRelease.json';

export const SHELTER_EDITORIAL = import.meta.env.DEV
  ? import.meta.env.VITE_ATLAS_SHELTER_EDITORIAL_ENABLED==='true'
  : pilotRelease.version===1&&pilotRelease.enabled===true;
export const SHELTER_CATALOG_ENABLED=import.meta.env.VITE_ATLAS_SHELTER_CATALOG_ENABLED==='true';
export type ShelterEditorialKind='refuge'|'bivouac';
export type ShelterEditorialScope={kind:ShelterEditorialKind;atlasId:string};
const pilot=[{kind:'refuge',atlasId:'osm:way:200336118'},{kind:'bivouac',atlasId:'osm:way:199054410'}] as const;
export function isShelterEditorialKind(kind:unknown):kind is ShelterEditorialKind {
  return kind==='refuge'||kind==='bivouac';
}
export function canonicalShelterEditorialScope(kind:unknown,atlasId:unknown):kind is ShelterEditorialKind {
  return SHELTER_EDITORIAL&&(pilot.some(row=>row.kind===kind&&row.atlasId===atlasId)||
    (SHELTER_CATALOG_ENABLED&&isShelterEditorialKind(kind)&&typeof atlasId==='string'&&/^(?:osm:(?:node|way|relation):[1-9]\d*|cai:[1-9]\d*)$/.test(atlasId)));
}
export function shelterEditorialScope(place:Pick<AlpinePlace,'kind'|'osmUrl'|'sourceIds'>):ShelterEditorialScope|null {
  if(SHELTER_CATALOG_ENABLED){const id=shelterEditorialIdentity(place);return id&&canonicalShelterEditorialScope(id.kind,id.atlasId)?{kind:id.kind,atlasId:id.atlasId}:null;}
  const match=place.osmUrl?.match(/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/([1-9]\d*)$/);
  if(!match||place.kind==='borgo')return null;
  const kind=place.kind==='rifugio'?'refuge':'bivouac';
  const atlasId='osm:'+match[1]+':'+match[2];
  return canonicalShelterEditorialScope(kind,atlasId)?{kind,atlasId}:null;
}
export async function listShelterEditorialTargets(kind:ShelterEditorialKind,requestedIds?:readonly string[],requestedSlugs?:readonly string[]){
  if(SHELTER_CATALOG_ENABLED&&SHELTER_EDITORIAL){
    const {places}=await loadAlpinePlaces();
    const rows=shelterEditorialRows(places).rows.filter(row=>row.kind===kind&&(!requestedIds||requestedIds.includes(row.atlas_id))&&(!requestedSlugs||requestedSlugs.includes(row.slug)));
    const allowed=new Set<string>();
    for(let i=0;i<rows.length;i+=100){
      const ids=rows.slice(i,i+100).map(row=>row.atlas_id);
      const {data,error}=await supabase.rpc('cima_cms_shelter_active_ids',{p_kind:kind,p_ids:ids});
      if(error||!Array.isArray(data))throw Error('Anagrafica editoriale non disponibile');
      for(const row of data)if(typeof row?.atlas_id==='string'&&ids.includes(row.atlas_id))allowed.add(row.atlas_id);
    }
    return rows.filter(row=>allowed.has(row.atlas_id)).map(row=>({kind:row.kind,atlas_id:row.atlas_id,slug:row.slug,display_name:row.display_name,active:true}));
  }
  if(!SHELTER_EDITORIAL)return [];
  const {places}=await loadAlpinePlaces();
  return places.flatMap(place=>{
    const matched=shelterEditorialScope(place);
    return matched?.kind===kind?[{
      kind,atlas_id:matched.atlasId,active:true,slug:canonicalAtlasSlug(place),display_name:place.name,
    }]:[];
  });
}
/** A first-party / primary reference only; content editors verify its relevance. */
export function safeShelterWebsite(input:unknown):string|null {
  if(typeof input!=='string'||input.length>1000||!/^https:\/\/[a-zA-Z0-9][a-zA-Z0-9.-]*(?::[0-9]+)?(?:[/?#][^\s@]*)?$/.test(input)||input.includes('\\'))return null;
  try {
    const url=new URL(input);
    return url.protocol==='https:'&&url.hostname&&!url.username&&!url.password?url.href:null;
  }catch{return null;}
}
type Snapshot={description:string|null;website:string|null};
export function usePublishedShelterEditorial(scope:ShelterEditorialScope|null):Snapshot|null {
  const kind=scope?.kind,atlasId=scope?.atlasId;
  const key=kind&&atlasId?kind+':'+atlasId:'';
  const [snapshot,setSnapshot]=useState<{key:string;value:Snapshot}>();
  useEffect(()=>{
    if(!kind||!atlasId||!SUPABASE_CONFIGURED||!canonicalShelterEditorialScope(kind,atlasId))return;
    const c=new AbortController(),timeout=setTimeout(()=>c.abort(),2800);
    void (async()=>{
      try{
        const {data,error}=await supabase.rpc('cima_cms_shelter_editorial_public',{p_kind:kind,p_atlas_id:atlasId}).abortSignal(c.signal);
        const row=Array.isArray(data)&&data.length===1?data[0]:null;
        if(!c.signal.aborted&&!error&&row){
          const description=typeof row.description==='string'&&row.description.trim()&&row.description.length<=2000?row.description:null;
          setSnapshot({key,value:{description,website:safeShelterWebsite(row.website_url)}});
        }
      }catch{ /* The verified source remains available. */ }
      finally{clearTimeout(timeout);}
    })();
    return()=>{clearTimeout(timeout);c.abort();};
  },[kind,atlasId,key]);
  return snapshot?.key===key?snapshot.value:null;
}
