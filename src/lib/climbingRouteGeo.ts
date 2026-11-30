/** Route points with provenance: exact previously approved CimaBecco/OSM node pair.
 * Never confuse a route photo polyline with GIS, or an OSM route node with a
 * guaranteed access/attack point.
 */
export type VerifiedClimbingRouteGeo = {
  routeId:string;siteId:string;sectorId:string|null;osmRouteId:string;
  lat:number;lng:number;coordinateRole:'route_bottom'|'route_node_not_necessarily_attack';
  sourceProvider:'openstreetmap';sourceUrl:string;
  sourcePointMethod:'exact_approved_photo_osm_node_identity';
  distanceToSourceSiteM:number;
};
export type VerifiedClimbingRouteGeoCatalog = {
  schema:'cimabecco.climbing-route-osm-verified-point.v1';
  qualityGate:'G1';isExactAttackGuarantee:false;dataLicense:'ODbL-1.0';
  points:VerifiedClimbingRouteGeo[];
};
export function parseClimbingRouteGeo(input:unknown):VerifiedClimbingRouteGeoCatalog {
  const d=input as Partial<VerifiedClimbingRouteGeoCatalog>|null;
  if(!d||d.schema!=='cimabecco.climbing-route-osm-verified-point.v1'||
    d.qualityGate!=='G1'||d.isExactAttackGuarantee!==false||
    d.dataLicense!=='ODbL-1.0'||!Array.isArray(d.points)||d.points.length>50000)
    throw Error('Geolocalizzazioni delle vie non verificate');
  const unique=new Set<string>();
  for(const p of d.points){
    if(!p||typeof p.routeId!=='string'||!p.routeId.startsWith('cragguide:route:')||
      typeof p.siteId!=='string'||!p.siteId.startsWith('cragguide:')||
      (p.sectorId!==null&&
        (typeof p.sectorId!=='string'||!p.sectorId.startsWith('cragguide:')))||
      !/^osm:node:[1-9][0-9]+$/.test(p.osmRouteId)||
      !Number.isFinite(p.lat)||!Number.isFinite(p.lng)||
      p.lat<35||p.lat>49||p.lng<5||p.lng>20||
      !['route_bottom','route_node_not_necessarily_attack'].includes(p.coordinateRole)||
      p.sourceProvider!=='openstreetmap'||
      p.sourcePointMethod!=='exact_approved_photo_osm_node_identity'||
      p.sourceUrl!=='https://www.openstreetmap.org/node/'+p.osmRouteId.split(':')[2]||
      !Number.isFinite(p.distanceToSourceSiteM)||p.distanceToSourceSiteM>1500||
      unique.has(p.routeId))
      throw Error('Identità o coordinate di via non verificabili');
    unique.add(p.routeId);
  }
  return d as VerifiedClimbingRouteGeoCatalog;
}
export async function loadClimbingRouteGeo():Promise<VerifiedClimbingRouteGeoCatalog|null>{
  const response=await fetch(import.meta.env.BASE_URL+
    'data/atlas/climbing-route-osm-verified-points-v1.json');
  if(response.status===404)return null;
  if(!response.ok)throw Error('Punti delle vie momentaneamente non disponibili');
  return parseClimbingRouteGeo(await response.json());
}
