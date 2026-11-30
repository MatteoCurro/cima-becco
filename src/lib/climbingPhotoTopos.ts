/** Public photograph + OSM route overlay; a strict allowlist, never match by name.
 * The source coordinates use the OpenClimbing/OSM wikimedia_commons:path format.
 * Individual Commons licenses and credit metadata remain attached to each photo.
 */
export type TopoMarker = 'A'|'B'|'P'|'S'|'U'|null;
export type TopoPoint = {x:number;y:number;marker:TopoMarker;dottedNext:boolean};
export type ApprovedTopoRoute = {
  curatedRouteId:string;osmRouteId:string;name:string|null;
  gradeReported:string|null;points:TopoPoint[];evidenceUrl:string;
};
export type ApprovedTopoPhoto = {
  commonsFile:string;
  media:{author:string;license:string;licenseUrl:string;
    sourcePageUrl:string;reviewedAt:string};
  routes:ApprovedTopoRoute[];
};
export type ApprovedTopoCatalog = {
  schema:'cimabecco.climbing-photo-topos-approved.v1';
  qualityGate:'G1';seoIndexable:false;
  photoCount:number;routeLinksCount:number;
  photos:ApprovedTopoPhoto[];
};
const licenses = new Set(['CC0-1.0','CC-BY-3.0','CC-BY-4.0','CC-BY-SA-3.0',
  'CC-BY-SA-4.0','Public-Domain']);
const osmId = /^osm:(?:node|way|relation):[1-9][0-9]+$/;
const fail = ():never=>{throw new Error('Topo fotografici: manifest non verificato');};
export function parseApprovedTopos(input:unknown):ApprovedTopoCatalog {
  if(!input||typeof input!=='object')return fail();
  const data=input as Partial<ApprovedTopoCatalog>;
  if(data.schema!=='cimabecco.climbing-photo-topos-approved.v1'||
    data.qualityGate!=='G1'||data.seoIndexable!==false||
    !Array.isArray(data.photos)||data.photoCount!==data.photos.length||
    typeof data.routeLinksCount!=='number')return fail();
  let count=0;
  const photoIds=new Set<string>(),routePairs=new Set<string>();
  for(const item of data.photos) {
    if(!item||typeof item.commonsFile!=='string'||!item.commonsFile.trim()||
      item.commonsFile.includes('/')||photoIds.has(item.commonsFile)||
      !Array.isArray(item.routes)||!item.routes.length)return fail();
    photoIds.add(item.commonsFile);
    const m=item.media;
    if(!m||!m.author||!licenses.has(m.license)||
      !m.licenseUrl.startsWith('https://')||
      !m.sourcePageUrl.startsWith('https://commons.wikimedia.org/wiki/File:')||
      !m.reviewedAt)return fail();
    for(const route of item.routes) {
      if(!route||!route.curatedRouteId.startsWith('cragguide:')||
        !osmId.test(route.osmRouteId)||!route.evidenceUrl.startsWith('https://')||
        !Array.isArray(route.points)||route.points.length<2||route.points.length>160)
        return fail();
      const key=item.commonsFile+'|'+route.curatedRouteId;
      if(routePairs.has(key))return fail();
      routePairs.add(key);
      for(const p of route.points) {
        if(!p||![p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
          ![null,'A','B','P','S','U'].includes(p.marker)||
          typeof p.dottedNext!=='boolean')return fail();
      }
      count++;
    }
  }
  if(count!==data.routeLinksCount)return fail();
  return data as ApprovedTopoCatalog;
}
/** Empty result is intentional: never substitute staging photographs. */
export async function loadApprovedTopos():Promise<ApprovedTopoCatalog|null>{
  const response=await fetch(import.meta.env.BASE_URL+
    'data/atlas/climbing-photo-topos-approved-v1.json');
  if(response.status===404)return null;
  if(!response.ok)throw Error('Topo fotografici non disponibili');
  return parseApprovedTopos(await response.json());
}
export function approvedToposForRoutes(
  catalog:ApprovedTopoCatalog|null, routeIds:readonly string[],
):ApprovedTopoPhoto[]{
  if(!catalog||!routeIds.length)return [];
  const ids=new Set(routeIds);
  return catalog.photos.flatMap(photo=>{
    const routes=photo.routes.filter(r=>ids.has(r.curatedRouteId));
    return routes.length?[{...photo,routes}]:[];
  });
}
/** Wikimedia original photo, with width-limited variant served by Commons. */
export function commonsPhotoSrc(filename:string, width=1440):string {
  return 'https://commons.wikimedia.org/wiki/Special:FilePath/'+
    encodeURIComponent(filename.replace(/ /g,'_'))+'?width='+width;
}
