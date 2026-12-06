import type {Route} from '../types';
import {prepareHomeFocusFrame,type HomeFocusFrameRequest} from './homeFocusFrame';

const PATHS={
  refuge:['rifugi'],bivacco:['bivacchi'],summit:['cime'],town:['borghi','comuni'],
  crag:['falesie'],gym:['palestre'],route:['route'],
} as const;
type Kind=keyof typeof PATHS;
const LABELS={refuge:'rifugio',bivacco:'bivacco',summit:'cima',town:'paese',crag:'falesia',gym:'palestra'} as const;
type Point={slug:string;name:string;lng:number;lat:number;subtype:(typeof LABELS)[keyof typeof LABELS]};
export interface FocusPilotAtlasScene {
  id:string;
  title:string;
  points:Point[];
  routes:Route[];
  request:HomeFocusFrameRequest;
  pointLinks:ReadonlyMap<string,string>;
  routeLinks:ReadonlyMap<string,string>;
}

function obj(value:unknown):Record<string,unknown>|null {
  return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
}
function canonical(value:unknown,kind:Kind){
  if(typeof value!=='string')return null;
  const path=/^\/([a-z]+)\/([a-z0-9][a-z0-9-]*)\/$/.exec(value);
  return path&&(PATHS[kind] as readonly string[]).includes(path[1])?path[2]:null;
}
async function digest(value:unknown){
  const hash=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
function validAnchor(value:unknown):value is readonly [number,number,...number[]]{
  return Array.isArray(value)&&value.length>=2&&Number.isFinite(value[0])&&Number.isFinite(value[1])&&
    Math.abs(value[0])<=180&&Math.abs(value[1])<=85;
}

/** Map one explicit, reviewed calendar scene into inputs for the existing Atlas.
 * Incomplete/unsupported scenes fail closed to the caller's V1 fallback.
 * Do not turn a line into a pin or infer a permalink from a point's name.
 */
export async function resolveFocusPilotAtlasScene(
  input:unknown, loadRoute:(slug:string)=>Promise<Route|null|undefined>,
):Promise<FocusPilotAtlasScene|null>{
  const s=obj(input);
  if(!s||typeof s.id!=='string'||!/^territory-v2-[a-f0-9]{16}$/.test(s.id)||
    typeof s.title!=='string'||!s.title.trim()||!Array.isArray(s.entities)||s.entities.length<3||s.entities.length>7)
    return null;
  const points:Point[]=[], pathSet=new Set<string>(), ids=new Set<string>();
  const pointLinks=new Map<string,string>(), routeLinks=new Map<string,string>();
  const pending:Array<{slug:string;vertices:number;hash:string;mapHash?:string}>=[];
  for(const item of s.entities){
    const row=obj(item);
    if(!row||typeof row.id!=='string'||!row.id.trim()||ids.has(row.id)||typeof row.kind!=='string'||
      !Object.hasOwn(PATHS,row.kind)||typeof row.href!=='string'||pathSet.has(row.href)||
      typeof row.name!=='string'||!row.name.trim()||!validAnchor(row.point))return null;
    const kind=row.kind as Kind,slug=canonical(row.href,kind);
    if(!slug)return null;
    ids.add(row.id);pathSet.add(row.href);
    if(kind==='route'){
      const ref=obj(row.geometryRef);
      if(!ref||ref.kind!=='published_route_coordinates'||ref.slug!==slug||row.id!=='route:'+slug||
        typeof row.geometryVertices!=='number'||!Number.isSafeInteger(row.geometryVertices)||row.geometryVertices<2||
        typeof row.geometrySha256!=='string'||!(/^[a-f0-9]{64}$/).test(row.geometrySha256))return null;
      if(row.mapGeometrySha256!==undefined&&(typeof row.mapGeometrySha256!=='string'||
        !(/^[a-f0-9]{64}$/).test(row.mapGeometrySha256)))return null;
      pending.push({slug,vertices:row.geometryVertices,hash:row.geometrySha256,mapHash:row.mapGeometrySha256 as string|undefined});
      routeLinks.set(slug,row.href);
    }else{
      if(row.geometryRef!==undefined||row.geometryVertices!==undefined||row.geometrySha256!==undefined||row.mapGeometrySha256!==undefined)return null;
      points.push({slug:row.id,name:row.name,subtype:LABELS[kind],lng:row.point[0],lat:row.point[1]});
      pointLinks.set(row.id,row.href);
    }
  }
  try{
    const matched=await Promise.all(pending.map(async r=>{
      const route=await loadRoute(r.slug);
      if(!route||route.slug!==r.slug||route.coordinates.length!==r.vertices||!route.coordinates.every(validAnchor))return null;
      // The ground-draped renderer uses the ordered horizontal vertices. Only
      // ignore updated elevation when an audited planar fingerprint is present.
      if(await digest(route.coordinates)!==r.hash&&
        (!r.mapHash||await digest(route.coordinates.map(([lng,lat])=>[lng,lat]))!==r.mapHash))return null;
      return route;
    }));
    if(matched.some(v=>!v))return null;
    const routes=matched.filter((v):v is Route=>!!v);
    const request:HomeFocusFrameRequest={sceneId:s.id,points:points.map(p=>[p.lng,p.lat]),routeSlugs:pending.map(r=>r.slug),routes};
    return prepareHomeFocusFrame(request).status==='ready'
      ?{id:s.id,title:s.title,points,routes,request,pointLinks,routeLinks}:null;
  }catch{return null;}
}

