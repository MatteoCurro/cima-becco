import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import type {Route} from '../types';
import type {RelationLink} from './atlasRelations.mjs';
import {safeRelationPath} from './atlasRelations.mjs';
import {fetchRouteDossier,loadActivityTrack} from './activityIndex';
import {loadRouteBySlug} from './routeTiles';
import {loadTrekkingStageTrack} from './trekkingStageGeometry';
export function canPreviewRelation(link:RelationLink){
 return safeRelationPath(link.p)&&(Boolean(link.g)||/^\/(?:route|itinerari|sci-alpinismo|vie-alpinistiche)\/[a-z0-9-]+\/$/.test(link.p));
}
export async function loadRelationTrack(link:RelationLink,signal:AbortSignal):Promise<Route[]>{
 if(!canPreviewRelation(link))return [];
 const [,kind,slug]=link.p.split('/');
 let tracks:Route[]=[];
 if(link.g)tracks=await loadTrekkingStageTrack(link.g,link.n,link.p);
 else if(kind==='route'){
  const route=await loadRouteBySlug(slug);if(route?.slug===slug)tracks=[route];
 }else if(kind==='itinerari'||kind==='sci-alpinismo'||kind==='vie-alpinistiche'){
  const entry=await fetchRouteDossier(kind,link.p,signal);
  if(entry?.path===link.p&&!signal.aborted)tracks=await loadActivityTrack(entry,signal);
 }
 return !signal.aborted&&tracks.length<=22&&tracks.every(r=>r.coordinates.length>1&&r.coordinates.every(p=>Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85))?tracks:[];
}
type Selection={path:string;name:string;status:'loading'|'ready'|'missing';tracks:Route[]};
type PreviewContext={available:boolean;selection:Selection|null;select:(link:RelationLink)=>void;clear:()=>void;register:()=>()=>void};
const Preview=createContext<PreviewContext|null>(null);
export const useRelationPreview=()=>useContext(Preview);
export function AtlasRelationPreviewProvider({children}:{children:ReactNode}){
 const [maps,setMaps]=useState(0);
 const [selection,setSelection]=useState<Selection|null>(null);
 const active=useRef<AbortController|null>(null);
 const register=useCallback(()=>{setMaps(n=>n+1);return()=>setMaps(n=>Math.max(0,n-1));},[]);
 const clear=useCallback(()=>{active.current?.abort();active.current=null;setSelection(null);},[]);
 const select=useCallback((link:RelationLink)=>{
  if(!canPreviewRelation(link))return;
  active.current?.abort();const controller=new AbortController();active.current=controller;
  const snapshot={path:link.p,name:link.n};setSelection({...snapshot,status:'loading',tracks:[]});
  void loadRelationTrack(link,controller.signal).then(tracks=>{
   if(!controller.signal.aborted)setSelection({...snapshot,status:tracks.length?'ready':'missing',tracks});
  }).catch(()=>{if(!controller.signal.aborted)setSelection({...snapshot,status:'missing',tracks:[]});});
 },[]);
 useEffect(()=>()=>active.current?.abort(),[]);
 return <Preview.Provider value={{available:maps>0,selection,select,clear,register}}>{children}</Preview.Provider>;
}
