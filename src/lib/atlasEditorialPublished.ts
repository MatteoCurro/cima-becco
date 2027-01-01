import {useEffect,useState} from 'react';
import {editorialSeedId,isEditorialPath,readEditorialSeed} from './atlasEditorialSeed.mjs';
import {editorialShard} from './atlasEditorialShard.mjs';
import {editorialCatalogCategory} from './editorialCatalogRegistry.mjs';
import type {TopoPointV2} from './climbingTopoV2';
type Photo={url:string;author:string;license:string;caption:string;role:string;credit?:{title:string;sourceUrl:string;licenseUrl:string;changes:string|null};routes:{name:string;path:string;points:TopoPointV2[];displayOrder:number}[]};
type RecordV2={description:string|null;document?:unknown;contacts:Record<string,string>;photos:Photo[];relations:{type:string;direction:string;name:string;path:string;kind?:string;image?:string;territory?:string;geometryPath?:string}[]};
const resolved=new Map<string,Record<string,RecordV2>>();
const cache=new Map<string,Promise<Record<string,RecordV2>>>();
function read(path:string){
 const key=editorialShard(path);let pending=cache.get(key);
 if(!pending){pending=fetch(import.meta.env.BASE_URL+'data/atlas/editorial-v2/'+key+'.json').then(async r=>{if(!r.ok)return {};const d=await r.json();return d.schema==='cimabecco.editorial-public.v2'&&d.rows&&typeof d.rows==='object'?d.rows:{};}).catch(()=>({})).then(rows=>{resolved.set(key,rows);return rows;});cache.set(key,pending);}
 return pending;
}

export function useAtlasEditorialPublished(expectedCategory?:string){
 const base=import.meta.env.BASE_URL,pathname=typeof window==='undefined'?'':window.location.pathname;
 const path=pathname.startsWith(base)?'/'+pathname.slice(base.length).replace(/\/+$/,'')+'/':'';
 const category=editorialCatalogCategory(path);
 const eligible=isEditorialPath(path)&&Boolean(category)&&(!expectedCategory||expectedCategory===category);
 const [snapshot,setSnapshot]=useState<{path:string;data:RecordV2}|null>(null);
 useEffect(()=>{let active=true;if(eligible)void read(path).then(rows=>{if(active&&rows[path])setSnapshot({path,data:rows[path]});});return()=>{active=false;};},[path,eligible]);
 const loaded=eligible?resolved.get(editorialShard(path))?.[path]:null;
 const seed=eligible&&!loaded&&typeof document!=='undefined'?readEditorialSeed(document.getElementById(editorialSeedId),path):null;
 return {path,category,data:eligible?(snapshot?.path===path?snapshot.data:loaded??seed):null};
}
