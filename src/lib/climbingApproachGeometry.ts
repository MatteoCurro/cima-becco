/** M4 — explicitly reviewed OSM *approach* geometry.
 * No line is generated from a parent site, route pin, centroid, or nearby
 * hiking path. OSM path=climbing_access is suggestive ONLY; geometry requires
 * one-to-one feature/site evidence and a separately reviewed G1 allowlist.
 *
 * GeoJSON RFC7946: [longitude,latitude] in WGS84.
 */
export type ClimbingApproachLine={
  id:string;siteId:string;sectorId:string|null;name:string;
  geometry:{type:'LineString';coordinates:number[][]};
  sourceProvider:'openstreetmap';sourceUrl:string;sourceFeatureId:string;
  sourceTag:'path=climbing_access';
  proofOfSiteMatch:string;
  reviewedAt:string;dataLicense:'ODbL-1.0';
  accessAssured:false;isOfficialTrail:false;
  sourcePointMethod:'exact_source_way_geometry';
};
export type ClimbingApproachesCatalog={
  schema:'cimabecco.climbing-approach-verified.v1';
  qualityGate:'G1';accessAssured:false;isOfficialTrail:false;
  dataLicense:'ODbL-1.0';
  lines:ClimbingApproachLine[];
};
const validCoordinate=(p:unknown):p is number[]=>Array.isArray(p)&&p.length===2&&
  p.every(v=>typeof v==='number'&&Number.isFinite(v))&&
  p[0]>=5&&p[0]<=20&&p[1]>=35&&p[1]<=49;
const distanceM=(a:number[],b:number[])=>{
  const meanLat=(a[1]+b[1])/2*Math.PI/180;
  const dx=(b[0]-a[0])*111200*Math.cos(meanLat);
  return Math.hypot(dx,(b[1]-a[1])*111200);
};
export function parseClimbingApproaches(input:unknown):ClimbingApproachesCatalog{
  const catalog=input as ClimbingApproachesCatalog|null;
  if(!catalog||catalog.schema!=='cimabecco.climbing-approach-verified.v1'||
    catalog.qualityGate!=='G1'||catalog.accessAssured!==false||
    catalog.isOfficialTrail!==false||catalog.dataLicense!=='ODbL-1.0'||
    !Array.isArray(catalog.lines)||catalog.lines.length>10000)
    throw Error('Accessi arrampicata: allowlist G1 non verificata');
  const unique=new Set<string>();
  for(const line of catalog.lines){
    const c=line?.geometry?.coordinates;
    if(!line||typeof line.id!=='string'||!/^osm:way:[1-9]\d+$/.test(line.id)||
      unique.has(line.id)||typeof line.siteId!=='string'||
      !/^cragguide:\S{3,190}$/.test(line.siteId)||
      (line.sectorId!==null&&
        (typeof line.sectorId!=='string'||!/^cragguide:\S{3,190}$/.test(line.sectorId)))||
      typeof line.name!=='string'||line.name.length<2||line.name.length>150||
      line.sourceProvider!=='openstreetmap'||line.sourceFeatureId!==line.id||
      line.sourceUrl!=='https://www.openstreetmap.org/way/'+line.id.split(':')[2]||
      line.sourceTag!=='path=climbing_access'||
      typeof line.proofOfSiteMatch!=='string'||
      !line.proofOfSiteMatch.startsWith('https://')||
      line.proofOfSiteMatch.length>500||
      !/^\d{4}-\d{2}-\d{2}$/.test(line.reviewedAt)||
      line.dataLicense!=='ODbL-1.0'||line.accessAssured!==false||
      line.isOfficialTrail!==false||
      line.sourcePointMethod!=='exact_source_way_geometry'||
      line.geometry?.type!=='LineString'||!Array.isArray(c)||
      c.length<2||c.length>2500||!c.every(validCoordinate)||
      c.slice(1).some((p,i)=>distanceM(c[i],p)>1200||
        distanceM(c[i],p)<.05)||
      c.slice(1).reduce((sum,p,i)=>sum+distanceM(c[i],p),0)>20000)
      throw Error('Geometria di accesso non supportata da una fonte univoca');
    unique.add(line.id);
  }
  return catalog;
}
export async function loadClimbingApproaches():Promise<ClimbingApproachesCatalog|null>{
  const response=await fetch(import.meta.env.BASE_URL+
    'data/atlas/climbing-approach-verified-v1.json');
  if(response.status===404)return null;
  if(!response.ok)throw Error('Geometrie di accesso non disponibili');
  return parseClimbingApproaches(await response.json());
}
/** G1 identifiers must be present in current catalogue; a sector must be a
 * descendant of the target site. Never silently join on nearest coordinates.
 */
export function approvedApproachesForSite(
  source:ClimbingApproachesCatalog|null,
  siteId:string,
  records:readonly {id:string;parentId:string|null;kind:string}[],
):ClimbingApproachLine[]{
  if(!source)return [];
  const byId=new Map(records.map(row=>[row.id,row]));
  if(byId.get(siteId)?.kind!=='site')return [];
  return source.lines.filter(line=>{
    if(line.siteId!==siteId)return false;
    if(!line.sectorId)return true;
    const visited=new Set<string>();
    let cursor:string|null=line.sectorId;
    while(cursor&&!visited.has(cursor)){
      if(cursor===siteId)return true;
      visited.add(cursor);
      cursor=byId.get(cursor)?.parentId??null;
    }
    return false;
  });
}
