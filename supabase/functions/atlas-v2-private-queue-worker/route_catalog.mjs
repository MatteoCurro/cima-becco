/** Canonical C2C route dataset. Deliberately separate from the OSM/CAI infrastructure network.
 * Source-backed itineraries require a separately sealed hiking import and staged release membership.
 */
import {routeSourceKinds,routeSourceId,sourceHash,isPilotHikingPayload} from './route_source_contract.mjs';
export const routeDataset='atlas/c2c-verified-routes-v1.json';
export const routeDossierKinds=routeSourceKinds;
export const routeSections={ski_tour:'sci-alpinismo',alpine_route:'vie-alpinistiche',itinerary:'itinerari'};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const slugBase=name=>String(name??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,90).replace(/-+$/,'');
export function routeSlug(kind,id,name){
 const external=routeSourceId.exec(id??'')?.[1],base=slugBase(name);
 if(!routeDossierKinds.has(kind)||!external||!base)throw Error('Invalid route permalink');
 return base+'-c2c-'+external;
}
export function routePublicPath(kind,id,name){return '/'+routeSections[kind]+'/'+routeSlug(kind,id,name)+'/';}
export const emptyRouteCatalog=()=>({schema:'cimabecco.c2c-verified-routes.v1',rows:[]});
export function isRouteDescriptionOnly(content,fields,snapshot){
 return object(content)&&Object.keys(content).length===1&&typeof content.description==='string'&&content.description.trim().length>0&&content.description.length<=2000&&object(fields)&&Object.keys(fields).length===0&&!snapshot?.track&&!snapshot?.photos?.length&&!snapshot?.relations?.length;
}
export function isC2cRouteRequest(q){
 const p=q?.payload,ref=q?.external_fields?.['/geometry'];
 if(!routeDossierKinds.has(q?.kind)||q.publication_state!=='draft'||!routeSourceId.test(q.atlas_id??'')||p?.id!==q.atlas_id||p?.kind!==q.kind||(p?.source!=='camptocamp'&&!isPilotHikingPayload(p))||p?.sourceUrl!=='https://api.camptocamp.org/routes/'+q.atlas_id.split(':').at(-1)||
 typeof p.name!=='string'||!p.name.trim()||p.name.length>280||!object(p.facts)||Object.keys(q.external_fields??{}).length!==1||!sourceHash.test(ref?.content_sha256??'')||ref?.source_pointer!=='/geometry/geom_detail'||ref?.crs!=='EPSG:3857'||!ref?.source_id||
 [q.source_path,q.source_pointer,q.source_blob_sha].some(v=>v!=null)||Object.keys(q.queued_fields??{}).length||
 q.editorial_snapshot?.track||q.editorial_snapshot?.photos?.length||q.editorial_snapshot?.relations?.length)return false;
 const draft='/'+routeSections[q.kind]+'/c2c-'+q.atlas_id.split(':').at(-1)+'/';
 const path=routePublicPath(q.kind,q.atlas_id,p.name);
 // Only a previously active exact route may carry an editorial revision. A
 // historical but removed route or an unapproved new draft cannot use this lane.
 if(q.revision_id!==null)return /^[a-f0-9-]{36}$/i.test(q.revision_id??'')&&q.active_route_public_path===path&&q.historical_public_path===path&&q.path===path&&isRouteDescriptionOnly(q.queued_content,q.queued_fields,q.editorial_snapshot);
 return !Object.keys(q.queued_content??{}).length&&(q.path===draft||q.path===path);
}
const finite=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const activitiesOK=(kind,a)=>Array.isArray(a)&&a.every(x=>typeof x==='string'&&/^[a-z_]+$/.test(x))&&new Set(a).size===a.length&&!a.includes('mountain_biking')&&(kind==='itinerary'?a.length===1&&a[0]==='hiking':kind==='ski_tour'?a.includes('skitouring')&&!a.some(x=>['via_ferrata','rock_climbing','mountain_climbing','ice_climbing','snow_ice_mixed'].includes(x)):a.some(x=>['mountain_climbing','ice_climbing','snow_ice_mixed'].includes(x))&&!a.some(x=>['skitouring','via_ferrata'].includes(x)));
export function validateRouteGeometry(r){
 if(!r||!routeDossierKinds.has(r.kind)||!routeSourceId.test(r.id??'')||typeof r.name!=='string'||!r.name.trim()||r.name.length>280||!activitiesOK(r.kind,r.activities)||!Array.isArray(r.segments)||!r.segments.length)throw Error('Invalid verified route identity');
 let count=0,z=true;
 for(const seg of r.segments){
  if(!Array.isArray(seg)||seg.length<2)throw Error('Invalid route segment');
  for(const p of seg){
   if(!Array.isArray(p)||p.length!==3||!finite(p[0],5,19)||!finite(p[1],35,49)||!(p[2]===null||finite(p[2],1,9000)))throw Error('Invalid route coordinate');
   if(p[2]===null)z=false;
   if(++count>250000)throw Error('Route point limit');
  }
 }
 const g=r.geometryFacts;
 if(count<8||!g||g.pointCount!==count||g.segmentCount!==r.segments.length||g.elevationAvailable!==z||!finite(g.distanceM,0.1,10000000)||!finite(g.maxGapM,0,50)||!finite(g.maxStepM,0,500)||
 (z?(!finite(g.gainM,0,1000000)||!finite(g.lossM,0,1000000)):(g.gainM!==null||g.lossM!==null)))throw Error('Invalid derived route metrics');
 const id=r.id.split(':').at(-1),s=r.source;
 if(!s||s.provider!=='camptocamp'||s.url!=='https://www.camptocamp.org/routes/'+id+'/it'||s.historyUrl!=='https://www.camptocamp.org/routes/history/'+id+'/it'||s.license!=='CC-BY-SA-3.0'||s.licenseUrl!=='https://creativecommons.org/licenses/by-sa/3.0/'||!sourceHash.test(s.sourceSha256??'')||s.geometryPointer!=='/geometry/geom_detail')throw Error('Invalid route source attribution');
 return r;
}
const reportedKeys=['durations','orientations','route_length','elevation_min','elevation_max','height_diff_up','height_diff_down','global_rating','hiking_rating','ski_rating','ski_exposition','equipment_rating','engagement_rating','rock_free_rating','rock_required_rating','ice_rating','mixed_rating'];
export function safeReportedFacts(f){
 return Object.fromEntries(reportedKeys.filter(k=>Object.hasOwn(f??{},k)).flatMap(k=>{const v=f[k];return v===null||typeof v==='string'&&v.length<=120||finite(v,-1000000,1000000)||Array.isArray(v)&&v.length<=20&&v.every(x=>typeof x==='string'&&x.length<=120)?[[k,v]]:[];}));
}
export function validatePublicRoute(r){
 validateRouteGeometry(r);
 const keys=['id','kind','name','slug','activities','segments','geometryFacts','source','reported','quality'];
 if(Object.keys(r).some(k=>!keys.includes(k))||r.slug!==routeSlug(r.kind,r.id,r.name)||!object(r.reported)||Object.keys(r.reported).some(k=>!reportedKeys.includes(k))||JSON.stringify(safeReportedFacts(r.reported))!==JSON.stringify(r.reported)||r.quality?.gate!=='G1'||r.quality?.seoIndexable!==false||r.quality?.trackSourceVerified!==true)throw Error('Invalid public route projection');
 return r;
}
export function publicRouteRows(doc){
 if(!doc||doc.schema!=='cimabecco.c2c-verified-routes.v1'||!Array.isArray(doc.rows)||doc.rows.length>10000||new Set(doc.rows.map(r=>r.id)).size!==doc.rows.length||new Set(doc.rows.map(r=>routePublicPath(r.kind,r.id,r.name))).size!==doc.rows.length)throw Error('Invalid C2C route catalog');
 return doc.rows.map(validatePublicRoute);
}
export function projectC2cRoutes(catalog,requests){
 if(publicRouteRows(catalog).length)throw Error('Unexpected nonempty route baseline');
 const rows=[],inserted=[];
 for(const q of requests){
  if(!isC2cRouteRequest(q))throw Error('Invalid approved route request');
  const r=validateRouteGeometry(q.source_route_projection);
  if(r.schema!=='cimabecco.c2c-route-projection.v1'||r.quality?.publicationAllowed!==false||r.id!==q.atlas_id||r.kind!==q.kind||r.name!==q.payload.name||r.source.sourceSha256!==q.external_fields['/geometry'].content_sha256||JSON.stringify(r.activities)!==JSON.stringify(isPilotHikingPayload(q.payload)?q.payload.activities:q.payload.facts.activities))throw Error('Route source projection differs from canonical facts');
  const slug=routeSlug(r.kind,r.id,r.name),path=routePublicPath(r.kind,r.id,r.name);
  if(q.historical_public_path&&q.historical_public_path!==path)throw Error('Route permalink changed');
  const row=validatePublicRoute({id:r.id,kind:r.kind,name:r.name,slug,activities:r.activities,segments:r.segments,geometryFacts:r.geometryFacts,source:r.source,reported:safeReportedFacts(isPilotHikingPayload(q.payload)?q.payload.facts.reported:q.payload.facts),quality:{gate:'G1',seoIndexable:false,trackSourceVerified:true}});
  rows.push(row);inserted.push({request_id:q.request_id,entity_id:q.entity_id,path});
 }
 const output={...emptyRouteCatalog(),rows:rows.sort((a,b)=>a.slug.localeCompare(b.slug,'en'))};
 publicRouteRows(output);return {catalog:output,inserted};
}
