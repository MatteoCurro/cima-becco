import {useEffect,useState} from 'react';
import {normalizeRelation,nativeTrekkingRelation,relationShard,RELATION_SCHEMA,safeRelationPath,type RelationLink} from './atlasRelations.mjs';
import {editorialCatalogCategory} from './editorialCatalogRegistry.mjs';
const cache=new Map<number,Promise<Record<string,unknown>>>();
export function canonicalRelationPath(pathname:string,base:string){
 if(!pathname.startsWith(base))return null;
 const path='/'+pathname.slice(base.length).replace(/\/+$/,'')+'/';
 return safeRelationPath(path)&&editorialCatalogCategory(path)?path:null;
}
function readShard(path:string){
 const key=relationShard(path);let pending=cache.get(key);
 if(!pending){
  pending=fetch(import.meta.env.BASE_URL+'data/atlas/relations-v1/'+String(key).padStart(2,'0')+'.json').then(async response=>{
   if(!response.ok)throw Error('Collegamenti non disponibili');
   const value=await response.json();
   if(value?.schema!==RELATION_SCHEMA||!value.entries||typeof value.entries!=='object'||Array.isArray(value.entries))throw Error('Collegamenti non validi');
   return value.entries as Record<string,unknown>;
  }).catch(()=>{cache.delete(key);return {};});
  cache.set(key,pending);
 }
 return pending;
}
export function useAtlasRelations(){
 const path=canonicalRelationPath(window.location.pathname,import.meta.env.BASE_URL);
 const [snapshot,setSnapshot]=useState<{path:string;links:RelationLink[]}|null>(null);
 useEffect(()=>{let active=true;if(path)void readShard(path).then(entries=>{
  const raw=entries[path];const links=Array.isArray(raw)?raw.flatMap(item=>{const link=normalizeRelation(item);return link&&link.p!==path&&!nativeTrekkingRelation(path,link)?[link]:[];}):[];
  if(active)setSnapshot({path,links});
 });return()=>{active=false;};},[path]);
 return snapshot?.path===path?snapshot.links:[];
}
