import {supabase} from './api';
import {parseApprovedTopos,type ApprovedTopoCatalog} from './climbingPhotoTopos';
import type {CuratedClimbingRow} from './climbingCurated';
import type {Candidate} from './atlasV2Cms';
import type {Route,RoutePoint} from '../types';
import type {EditorialCatalogCategory} from './editorialCatalogRegistry.mjs';
export const CMS_CATEGORY_KINDS:Record<EditorialCatalogCategory,readonly string[]>={trail:['trail'],summit:['summit'],ferrata:['ferrata'],refuge:['refuge'],bivouac:['bivouac'],village:['municipality','settlement'],climbing:['climbing_crag'],gym:['gym'],cai:['cai'],lake:['lake'],pass:['pass'],trek:['trekking'],ski:['ski_tour'],alpine:['alpine_route'],itinerary:['itinerary'],person:['person']};
export type CatalogRecord={publication_state?:'draft'|'published';entity_id:string;kind:string;atlas_id:string;display_name:string;path:string;territory:string|null;children:number};
export async function readDatabaseCatalog(category:EditorialCatalogCategory,term:string,page:number,signal:AbortSignal){
 const {data,error}=await supabase.rpc('cima_atlas_v2_catalog_page',{p_kinds:CMS_CATEGORY_KINDS[category],p_term:term,p_offset:page*30}).abortSignal(signal);
 if(error||!data)throw Error('Catalogo database non disponibile');
 return data as {total:number;rows:CatalogRecord[]};
}
export async function readClimbingScope(entityId:string,signal:AbortSignal){
 const {data,error}=await supabase.rpc('cima_atlas_v2_climbing_scope',{p_entity:entityId}).abortSignal(signal);
 if(error||!Array.isArray(data))throw Error('Gerarchia falesia non disponibile');
 return data as CuratedClimbingRow[];
}
export async function readDatabaseTopos(signal:AbortSignal):Promise<ApprovedTopoCatalog|null>{
 const {data,error}=await supabase.rpc('cima_atlas_v2_approved_topos').abortSignal(signal);
 if(error)throw Error('Topo non disponibili');
 return data?parseApprovedTopos(data):null;
}
export function jsonPointer(root:unknown,pointer:string):unknown{
 if(!pointer.startsWith('/'))return undefined;
 return pointer.slice(1).split('/').reduce<unknown>((x,k)=>{
 const key=k.replace(/~1/g,'/').replace(/~0/g,'~');
 return x!==null&&typeof x==='object'&&Object.hasOwn(x,key)?(x as Record<string,unknown>)[key]:undefined;
 },root);
}
const obj=(x:unknown):Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const sha=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
const gunzip=async(bytes:ArrayBuffer)=>new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
export function parseArchiveCoordinates(root:unknown,pointer:string):RoutePoint[]{
 const c=jsonPointer(root,pointer);
 if(!Array.isArray(c)||c.length<2||!c.every(p=>Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90))throw Error('Coordinate archivio non valide');
 return c as RoutePoint[];
}
export async function readArchivedRouteRecord(candidate:Candidate,signal:AbortSignal):Promise<Record<string,unknown>|null>{
 const {data,error}=await supabase.rpc('cima_atlas_v2_track_reference',{p_entity:candidate.entity_id}).abortSignal(signal);
 if(error)throw Error('Riferimento traccia non disponibile');if(!data)return null;
 const ref=data as {storage_key:string;sha256:string;stored_sha256:string;pointer:string;bytes:number};
 if(!/^atlas\/source\/sha256\/[a-f0-9]{2}\/[a-f0-9]{64}\.gz$/.test(ref.storage_key)||ref.bytes>100*1024*1024)throw Error('Riferimento archivio non valido');
 const response=await supabase.storage.from('atlas-tracks-private').download(ref.storage_key);
 if(response.error||!response.data)throw Error('Archivio privato non disponibile');
 const packed=await response.data.arrayBuffer();
 if(signal.aborted)return null;
 if(await sha(packed)!==ref.stored_sha256)throw Error('Integrità archivio non verificata');
 let raw=await gunzip(packed);
 if(await sha(raw)!==ref.sha256||raw.byteLength!==ref.bytes)throw Error('Integrità originale non verificata');
 if(obj(obj(candidate.external_fields)['/coordinates']).source_encoding==='gzip')raw=await gunzip(raw);
 const root=JSON.parse(new TextDecoder().decode(raw));
 const coordinates=parseArchiveCoordinates(root,ref.pointer);
 if(signal.aborted)return null;
 const fields=obj(candidate.external_fields);
 const record:Record<string,unknown>={...candidate.payload};
 for(const [path,rawRef] of Object.entries(fields)){
  const source=obj(rawRef),key=path.slice(1);
  if(!/^\/[A-Za-z][A-Za-z0-9_]*$/.test(path)||Object.hasOwn(record,key)||typeof source.source_pointer!=='string')throw Error('Campo esterno non supportato');
  const value=path==='/coordinates'?coordinates:jsonPointer(root,source.source_pointer);
  if(value===undefined||typeof source.field_sha256!=='string')throw Error('Riferimento campo esterno non verificato');
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  if(await sha(bytes.buffer)!==source.field_sha256)throw Error('Checksum del campo esterno diverso dalla fonte');
  record[key]=value;
 }
 return record;
}
export async function readArchivedRoute(candidate:Candidate,signal:AbortSignal):Promise<Route|null>{
 const p=await readArchivedRouteRecord(candidate,signal);
 if(!p||signal.aborted)return null;
 const coordinates=p.coordinates as RoutePoint[];
 if(![p.distanceM,p.gainM,p.lossM].every(Number.isFinite)||typeof p.slug!=='string')throw Error('Metadati percorso incompleti');
 return {...p,name:candidate.display_name,slug:p.slug,coordinates,venueSlugs:Array.isArray(p.venueSlugs)?p.venueSlugs:[],distanceM:Number(p.distanceM),gainM:Number(p.gainM),lossM:Number(p.lossM),loop:p.loop===true,source:'curated'} as Route;
}
export function candidatePoint(payload:Record<string,unknown>):{lat:number;lng:number}|null{
 const points=[obj(obj(payload.geo).point),obj(payload.position),obj(payload.point),payload];
 for(const p of points){const lat=p.lat,lng=p.lng??p.lon;if(typeof lat==='number'&&typeof lng==='number'&&Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180)return {lat,lng};}
 return null;
}
export type SourceImage={url:string;label:string;author?:string;license?:string;source?:string};
export function candidateSourceImages(payload:Record<string,unknown>):SourceImage[]{
 const items=[...(Array.isArray(payload.media)?payload.media:[]),...(Array.isArray(payload.photos)?payload.photos:[]),payload.photo];
 const seen=new Set<string>(),out:SourceImage[]=[];
 for(const raw of items){const p=obj(raw);const url=typeof p.url==='string'?p.url:typeof p.file==='string'?p.file:'';
 if(!url||seen.has(url)||!(/^https:\/\/[^\s]+$/.test(url)||/^\/(media|images|photos)\/[A-Za-z0-9_./%+@-]+$/.test(url)&&!url.split('/').includes('..')))continue;
 if(p.kind&&p.kind!=='photo'&&p.kind!=='historical_photo'&&p.kind!=='logo'&&p.kind!=='topo')continue;
 // Do not display sources explicitly denied or flagged unverified. Legacy media without
 // verification needs a documented license before loading its remote thumbnail.
 if(p.reuseAllowed===false||p.subjectVerified===false||(!p.license&&!p.licence))continue;
 seen.add(url);out.push({url,label:typeof p.caption==='string'&&p.caption?p.caption:p.kind==='logo'?'Logo':'Foto fonte',author:typeof p.author==='string'?p.author:typeof p.credit==='string'?p.credit:undefined,license:String(p.license??p.licence),source:typeof p.sourceUrl==='string'?p.sourceUrl:typeof p.source==='string'?p.source:undefined});
 }
 return out;
}

export const TRAIL_REVIEW_CLASSES = {
 named_closed:'Anello riconoscibile e chiuso',
 named_long:'Cammino, alta via o traversata',
 named_not_closed:'Anello dichiarato, chiusura da verificare',
 other_closed:'Altra geometria chiusa',
 documented_endpoints:'Partenza e arrivo nel testo fonte',
 near_poi:'Punti di interesse vicini',
 network_review:'Rete da classificare',
} as const;
export type TrailReviewClass=keyof typeof TRAIL_REVIEW_CLASSES;
export type TrailReviewFilter=TrailReviewClass|'all'|'priority';
export type TrailReviewRow=CatalogRecord&{
 review_class:TrailReviewClass;editorial_status:string;distance_m:number;gain_m:number|null;
 elevation_status:'missing'|'zero_needs_review'|'reported'|'unknown';
 source_url:string|null;origin_url:string|null;trail_ref:string|null;source_loop:boolean;poi_count:number;endpoint_hint:boolean;
};
export function readTrailReviewFilter(value:string|null):TrailReviewFilter{
 return value==='all'||value==='priority'||(value!==null&&Object.prototype.hasOwnProperty.call(TRAIL_REVIEW_CLASSES,value))?value as TrailReviewFilter:'all';
}
export async function readTrailReview(filter:TrailReviewFilter,term:string,page:number,signal:AbortSignal){
 const {data,error}=await supabase.rpc('cima_atlas_v2_trail_review',{p_class:filter,p_term:term,p_offset:page*30}).abortSignal(signal);
 if(error||!data)throw Error('Classificazione sentieri non disponibile');
 return data as {total:number;counts:Partial<Record<TrailReviewClass,number>>;rows:TrailReviewRow[]};
}
