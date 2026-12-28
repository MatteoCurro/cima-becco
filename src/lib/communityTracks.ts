import {supabase} from './api';
import {parseGpx} from './gpx';
import type {Route,RoutePoint} from '../types';
import {cumulativeDistances,totalDistanceM} from './elevation';
import {loadRouteViewport} from './routeTiles';
import {isSameRoute} from './routeAnalysis';
import {simplifyToBudget} from './loadRoute';
export type CommunityTrack={id:string;owner_id:string;title:string;description:string;activity:string;storage_path:string;atlas_slug:string|null;visible:boolean;created_at:string};
export const TRACK_ACTIVITIES=[['hike','Escursionismo'],['trail','Trail running'],['ferrata','Ferrata'],['climbing','Arrampicata'],['ski_touring','Scialpinismo'],['mountaineering','Alpinismo']] as const;
export const activityName=(id:string)=>TRACK_ACTIVITIES.find(a=>a[0]===id)?.[1]??'Attività';
/** Present machine-like filenames as readable titles without altering authored names. */
export function displayCommunityTitle(value:string):string{
 const name=value.trim();if(!/^[a-z0-9à-öø-ÿ]+(?:-[a-z0-9à-öø-ÿ]+){2,}$/u.test(name))return name;
 const readable=name.replace(/-+/g,' ');return readable.charAt(0).toLocaleUpperCase('it-IT')+readable.slice(1);
}
export function atlasRouteReference(input:string):string|null{
 const text=input.trim();if(!text)return null;
 if(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text))return text;
 try{const u=new URL(text,window.location.origin);if(u.origin!==window.location.origin&&!['www.cimabecco.it','cimabecco.it'].includes(u.hostname))throw Error();
  const match=u.hash.match(/^#route\/([a-z0-9-]+)$/)||u.pathname.match(/\/route\/([a-z0-9-]+)\/?$/);if(match)return match[1];
 }catch{/* Non è un indirizzo valido dell’Atlante. */}
 throw Error('Incolla il link di un sentiero Cima Becco.');
}
export function communityTrackSegments(xml:string,name:string):Route[]{
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='gpx')throw Error('GPX non valido.');
 let segments=Array.from(doc.getElementsByTagNameNS('*','trkseg')).map(s=>Array.from(s.getElementsByTagNameNS('*','trkpt')));
 if(!segments.length)segments=Array.from(doc.getElementsByTagNameNS('*','rte')).map(s=>Array.from(s.getElementsByTagNameNS('*','rtept')));
 if(segments.length>22)throw Error('Il GPX contiene troppi segmenti per la mappa.');
 let count=0;
 return segments.map((nodes,index)=>{
  let hasElevation=true;
  const coordinates:RoutePoint[]=nodes.map(node=>{const lat=node.getAttribute('lat'),lon=node.getAttribute('lon');const y=Number(lat),x=Number(lon);
   if(!lat?.trim()||!lon?.trim()||!Number.isFinite(y)||!Number.isFinite(x)||Math.abs(y)>90||Math.abs(x)>180)throw Error('Coordinate GPX non valide.');
   const raw=node.getElementsByTagNameNS('*','ele')[0]?.textContent?.trim();const height=raw?Number(raw):NaN;if(!Number.isFinite(height))hasElevation=false;
   return [x,y,Number.isFinite(height)?height:0];});
  count+=coordinates.length;if(count>500_000||coordinates.length<2)throw Error('Segmento GPX non valido.');
  return {slug:'community-part-'+index,name,venueSlugs:[],distanceM:0,gainM:0,lossM:0,elevationAvailable:hasElevation,loop:false,coordinates,source:'community'};
 });
}
/** Trim exact point indices in the original XML, keeping timestamps and extensions. */
export function trimCommunityGpxByIndices(xml:string,range:[number,number]):string{
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror'))throw Error('GPX non valido.');
 const groups=Array.from(doc.getElementsByTagNameNS('*','trkseg'));
 const segments=groups.length?groups:Array.from(doc.getElementsByTagNameNS('*','rte'));
 const pointName=groups.length?'trkpt':'rtept';
 const nodes=segments.flatMap(segment=>Array.from(segment.getElementsByTagNameNS('*',pointName)));
 const start=range[0],end=range[1];
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>=nodes.length||end<=start)throw Error('Seleziona un tratto più lungo.');
 nodes.forEach((node,index)=>{if(index<start||index>end)node.remove();});
 for(const segment of segments)if(segment.getElementsByTagNameNS('*',pointName).length<2)segment.remove();
 for(const node of Array.from(doc.getElementsByTagNameNS('*','wpt')))node.remove();
 for(const node of Array.from(doc.getElementsByTagNameNS('*','bounds')))node.remove();
 const result=new XMLSerializer().serializeToString(doc);communityTrackSegments(result,'Traccia');return result;
}
/** Compatibility with the existing distance-based editor. */
export function trimCommunityGpx(xml:string,range:[number,number]):string{
 const points=parseGpx(xml).points;if(points.length<2)throw Error('Impossibile tagliare questo GPX.');
 const distances=cumulativeDistances(points),total=distances[distances.length-1]||1;
 const nearest=(n:number)=>{let best=0;for(let i=1;i<distances.length;i++)if(Math.abs(distances[i]-n)<Math.abs(distances[best]-n))best=i;return best;};
 return trimCommunityGpxByIndices(xml,[nearest(Math.max(0,range[0])*total),nearest(Math.min(1,range[1])*total)]);
}
/** Use only a unique near-identical match; a shared section is not an identity. */
export async function suggestCommunityRoute(routes:Route[]):Promise<Route|null>{
 if(routes.length!==1)return null;
 const points=simplifyToBudget(routes[0].coordinates);if(points.length<2)return null;
 let west=180,east=-180,south=90,north=-90;
 for(const [x,y] of points){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);}
 const viewport=await loadRouteViewport({west:west-.003,east:east+.003,south:south-.003,north:north+.003});
 if(viewport.status!=='ready')return null;
 const distance=totalDistanceM(points);
 const candidates=viewport.routes.filter(r=>r.source==='curated'&&r.coordinates?.length>1&&Number.isFinite(r.distanceM)&&Math.abs(r.distanceM-distance)<=distance*.1);
 if(candidates.length>200)return null;
 const matches:Route[]=[];
 for(const r of candidates){if(isSameRoute(points,{...r,coordinates:simplifyToBudget(r.coordinates)}))matches.push(r);if(matches.length>1)return null;}
 return matches.length===1?matches[0]:null;
}
export async function uploadCommunityTrack(userId:string,file:File,title:string,description:string,activity:string,atlasSlug:string|null,visible=true){
 if(file.size<1||file.size>20_000_000)throw Error('Il GPX deve essere inferiore a 20 MB.');
 const xml=await file.text();const parsed=parseGpx(xml);
 if(parsed.points.length<2||!communityTrackSegments(xml,title).length)throw Error('La traccia non contiene coordinate valide.');
 if(typeof CompressionStream==='undefined')throw Error('Compressione GPX non supportata da questo browser.');
 const encoded=await new Response(new Blob([xml],{type:'application/gpx+xml'}).stream().pipeThrough(new CompressionStream('gzip'))).blob();
 // Response.blob() has an empty MIME type; Safari sends it as octet-stream
 // inside multipart even when upload() is given a contentType option.
 const compressed=encoded.slice(0,encoded.size,'application/gzip');
 const id=crypto.randomUUID(),path=userId+'/'+id+'.gpx.gz';
 const uploaded=await supabase.storage.from('community-tracks').upload(path,compressed,{contentType:'application/gzip',cacheControl:'0',upsert:false});
 if(uploaded.error)throw Error('Caricamento del GPX non riuscito.');
 const {error}=await supabase.from('cima_community_tracks').insert({id,owner_id:userId,title:title.trim(),description:description.trim(),activity,storage_path:path,atlas_slug:atlasSlug,visible});
 if(error){await supabase.storage.from('community-tracks').remove([path]).catch(()=>undefined);throw Error('Salvataggio della scheda non riuscito.');}
}
export async function loadCommunityTrackXml(path:string){
 const {data,error}=await supabase.storage.from('community-tracks').download(path);if(error||!data)throw Error('Traccia non disponibile.');
 if(typeof DecompressionStream==='undefined')throw Error('Apertura GPX non supportata dal browser.');
 const reader=data.stream().pipeThrough(new DecompressionStream('gzip')).getReader();const parts:Uint8Array[]=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>20_000_000){await reader.cancel();throw Error('GPX decompresso troppo grande.');}parts.push(value);}
 return new Blob(parts as BlobPart[]).text();
}
