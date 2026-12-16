import type { Route, RoutePoint } from '../types';
import type { ActivityDirectoryKind } from './exploreNavigation';
import { loadRouteBySlug } from './routeTiles';

export type RouteIndexEntry = {
 id:string; name:string; path:string; source:string; distance?:number; gain?:number;
 difficulty?:string; start?:string; coordinate:[number,number]; preview?:[number,number][];
 gpxPath?:string; legacySlug?:string;
};
type Portrait={url:string;author:string;licence:string;licenceUrl:string;sourceUrl:string};
type Biography={text:string;author:string;licence:string;sourceUrl:string;originalLanguage?:string};
export type PersonIndexEntry={id:string;name:string;roles:string[];places:string[];description?:string;portrait?:Portrait;bio?:Biography;wikidataUrl?:string;wikipediaUrl?:string};
export type ActivityIndexEntry=RouteIndexEntry|PersonIndexEntry;
export const isRouteEntry=(value:ActivityIndexEntry):value is RouteIndexEntry=>'path' in value;
const safePoint=(p:unknown):p is [number,number] => Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85;
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const https=(url:unknown):url is string=>typeof url==='string'&&/^https:\/\/[^\s@"<>]+$/.test(url);
export const directoryHref=(path:string)=>import.meta.env.BASE_URL+path.slice(1);
export function readActivityProjection(value:unknown,kind:ActivityDirectoryKind):ActivityIndexEntry[]{
 if(!value||typeof value!=='object')throw new Error('Catalogo non disponibile');
 const d=value as {schema?:string;kind?:string;rows?:unknown[]};
 if(d.schema!=='cimabecco.activity-index.v1'||d.kind!==kind||!Array.isArray(d.rows))throw new Error('Catalogo non valido');
 const out:ActivityIndexEntry[]=[];const ids=new Set<string>();
 for(const raw of d.rows){
  if(!raw||typeof raw!=='object')continue;
  const r=raw as Record<string,unknown>;
  if(typeof r.id!=='string'||typeof r.name!=='string'||!r.name.trim()||ids.has(r.id))continue;
  if(kind==='alpinisti'){
   if(!/^Q[1-9]\d*$/.test(r.id)||!Array.isArray(r.roles)||!r.roles.length||!r.roles.every(x=>typeof x==='string')||!Array.isArray(r.places)||!r.places.every(x=>typeof x==='string'))continue;
   const p=r as unknown as PersonIndexEntry;
   if(p.portrait&&(!https(p.portrait.url)||!https(p.portrait.licenceUrl)||!https(p.portrait.sourceUrl)||!p.portrait.author||!p.portrait.licence))continue;
   if(p.bio&&(!https(p.bio.sourceUrl)||!p.bio.author||!p.bio.licence||typeof p.bio.text!=='string'))continue;
   out.push({...p,wikidataUrl:https(p.wikidataUrl)?p.wikidataUrl:undefined,wikipediaUrl:https(p.wikipediaUrl)?p.wikipediaUrl:undefined});
  }else{
   if(typeof r.path!=='string'||typeof r.source!=='string'||!safePoint(r.coordinate))continue;
   const parts=r.path.split('/');
   if(parts.length!==4||parts[0]!==''||parts[3]!==''||!slug.test(parts[2]))continue;
   if(parts[1]===kind){
    if(!/^c2c:route:[1-9]\d*$/.test(r.id)||r.gpxPath!=='data/atlas/c2c-route-gpx/c2c-'+r.id.split(':').at(-1)+'.gpx')continue;
   }else if(kind!=='itinerari'||parts[1]!=='route'||r.legacySlug!==parts[2]||r.id!==r.legacySlug)continue;
   const item=r as unknown as RouteIndexEntry;
   const preview=Array.isArray(item.preview)&&item.preview.length>1&&item.preview.every(safePoint)?item.preview:undefined;
   out.push({...item,preview});
  }
  ids.add(r.id);
 }
 return out;
}
export async function fetchActivityIndex(kind:ActivityDirectoryKind,signal:AbortSignal){
 const response=await fetch(import.meta.env.BASE_URL+'data/atlas/activity-'+kind+'-v1.json',{signal});
 if(!response.ok)throw new Error('Indice non disponibile');
 return readActivityProjection(await response.json(),kind);
}
const previewRoute=(entry:RouteIndexEntry,points:RoutePoint[],suffix:string):Route=>({
 slug:entry.path.split('/')[2]+suffix,name:entry.name,coordinates:points,
 venueSlugs:[],source:'curated',distanceM:entry.distance??0,gainM:entry.gain??0,lossM:0,elevationAvailable:false,loop:false,
});
export function activityThumbnail(entry:RouteIndexEntry):Route|null{
 return entry.preview?previewRoute(entry,entry.preview.map(([x,y])=>[x,y,0]),''):null;
}
/** Original GPX parts remain separate. No join, no imported activity label/grade
 * substitution, no invented elevations. Internal Route is a map-view adapter only. */
export function parseActivityGpx(entry:RouteIndexEntry,xml:string):Route[]{
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='gpx')return [];
 const segments=Array.from(doc.getElementsByTagNameNS('*','trkseg'));
 if(!segments.length||segments.length>22)return []; // shared map supports 22 parts; fail rather than truncate.
 const result:Route[]=[];
 for(const [i,segment] of segments.entries()){
  const points:RoutePoint[]=[];
  for(const n of Array.from(segment.getElementsByTagNameNS('*','trkpt'))){
   const lon=n.getAttribute('lon'),lat=n.getAttribute('lat');if(lon===null||lat===null)return [];
   const p:[number,number]=[Number(lon),Number(lat)];if(!safePoint(p))return [];
   points.push([p[0],p[1],0]);
  }
  if(points.length<2)return [];
  result.push(previewRoute(entry,points,'-part-'+i));
 }
 return result;
}
export async function loadActivityTrack(entry:RouteIndexEntry,signal:AbortSignal):Promise<Route[]>{
 if(entry.legacySlug){
  const route=await loadRouteBySlug(entry.legacySlug);
  if(signal.aborted)return [];
  if(route?.coordinates.length&&route.coordinates.length>1)return [route];
  // Some original curated routes live in the initial catalog, not its shards.
  const response=await fetch(import.meta.env.BASE_URL+'data/routes.json',{signal});
  if(!response.ok)return [];
  const d=await response.json() as {routes?:Route[]}|Route[];
  const items=Array.isArray(d)?d:d.routes??[];
  const match=items.find(r=>r.slug===entry.legacySlug&&r.source==='curated'&&r.coordinates?.length>1);
  return match?[match]:[];
 }
 if(!entry.gpxPath)return [];
 const response=await fetch(import.meta.env.BASE_URL+entry.gpxPath,{signal});
 if(!response.ok)return [];
 return parseActivityGpx(entry,await response.text());
}
