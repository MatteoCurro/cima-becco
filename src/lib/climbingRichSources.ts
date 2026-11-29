/** Source-only route-rich G0 records; no inferred sector, access or route safety. */
export interface ClimbingOsmRichRoute {
  id:string;name:string;gradeReported:string;gradeSystemReported:string|null;
  routeLengthMinM:number|null;routeLengthMaxM:number|null;
  parentSourceId:string;sourceUrl:string;
  qualityGate:'G0';seoIndexable:false;individualPageAllowed:false;
}
export interface ClimbingOsmRichCrag {
  id:string;kind:'crag';name:string;lat:number;lng:number;sourceUrl:string;
  routesCensusedCount:number;routeCountReported:number|null;
  routeIds:string[];qualityGate:'G0';sourceOnly:true;
  geoMethod:'osm_node'|'osm_geometry_center_not_access';
  gradeRangeOfCensusedRoutes:{
    system:string;min:string;max:string;sampleSize:number;allRoutesCovered:boolean
  }|null;
}
export interface ClimbingOsmRichCatalogue {
  generatedAt:string|null;richCragCount:number;
  crags:ClimbingOsmRichCrag[];routes:ClimbingOsmRichRoute[];
}
export interface ClimbingOpenBetaRoute {
  id:string;name:string|null;gradesReported:Record<string,string>;
  parentSourceId:null;parentIdentityVerified:false;sourceUrl:string;
  lengthM:number|null;boltsCountReported:number|null;
  /** Historical source attribution only; not a verified first-ascent claim. */
  firstAscentReported?:string;
  /** OpenBeta protection *grade* at source time; not checked anchor condition. */
  safetyClassificationReported?:string;
  typesReported?:string[];
  sourceFactsCheckedAt?:string;
  point:{lat:number;lng:number}|null;
  qualityGate:'G0';seoIndexable:false;
  sourceLocationLabels:Record<string,string|null>;
}
export interface ClimbingOpenBetaRouteCatalogue {
  generatedAt:string|null;records:ClimbingOpenBetaRoute[];
}
export interface ClimbingOsmInventoryRecord {
  id:string;sourceKind:'area'|'crag'|'route'|'route_top';
  name:string|null;gradeReported:string|null;gradeSystemReported:string|null;
  lat:number;lng:number;sourceUrl:string;
  sourceCheckedAt?:string;sourceTagsCheckedAt?:string;
  pointMethod:'osm_node'|'osm_geometry_center_not_access';
  lengthMinReportedM:number|null;lengthMaxReportedM:number|null;
  routeCountReported:number|null;
  originalSourceTags?:Record<string,string>;
  sourceGradeVariants?:Record<string,string>;
  /** OSM source geometry, [longitude,latitude] vertices; NOT pitches/approach. */
  sourceGeometryLineCoordinates?:number[][];
  sourceMaterialsReported?:string[];
  sourceClimbingTypesReported?:string[];
  sourceInclinationsReported?:string[];
  sourceFamilyFriendlyReported?:boolean;
  sourceRoutesWithPhotoReported?:number;
  sourceHasImagesReported?:boolean;
  sourceDeclaredParentRelationOsmId?:number|null;
  originalMemberReferences?:{sourceId:string;roleReported:string|null}[];
  relationStatus:string;uniqueParentSourceIds:string[];
  uniqueCragParentSourceIds:string[];uniqueAreaParentSourceIds:string[];
  nestedCragSectorCandidate:boolean;sectorIdentityVerified:false;
  parentEvidence:{parentSourceId:string;parentSourceKind:string;evidenceMethod:string;memberRoleReported:string|null}[];
  qualityGate:'G0';sourceOnly:true;individualPageAllowed:false;seoIndexable:false;
}
export interface ClimbingOsmInventory {
  generatedAt:string|null;recordCount:number;sourceTypeCounts:Record<string,number>;
  records:ClimbingOsmInventoryRecord[];
}
export interface ClimbingRichCatalogue {
  inventory:ClimbingOsmInventory;
  osm:ClimbingOsmRichCatalogue;openbeta:ClimbingOpenBetaRouteCatalogue;
}
const EMPTY:ClimbingRichCatalogue={
  inventory:{generatedAt:null,recordCount:0,sourceTypeCounts:{},records:[]},
  osm:{generatedAt:null,richCragCount:0,crags:[],routes:[]},
  openbeta:{generatedAt:null,records:[]}
};
const osmId=/^osm:(?:node|way|relation):[1-9]\d{0,14}$/;
const obId=/^openbeta:climb:[0-9a-f-]{36}$/;

export function parseOsmClimbingSourceInventory(input:unknown):ClimbingOsmInventory {
  const empty=EMPTY.inventory;
  if(!input||typeof input!=='object')return empty;
  const d=input as Record<string,unknown>;
  if(d.releaseChannel!=='CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1'||
     d.sourceOnlyCatalogue!==true||d.seoIndexable!==false||
     d.individualPagesAllowed!==false||d.isPublishedG1!==false||
     d.isPublishedG2!==false||!Array.isArray(d.records)||
     d.recordCount!==d.records.length||!d.sourceTypeCounts||
     typeof d.sourceTypeCounts!=='object')return empty;
  if(typeof d.sourceSnapshotCount!=='number'||d.sourceSnapshotCount>d.recordCount)return empty;
  const ids=new Set<string>();
  const counts:Record<string,number>={};
  for(const item of d.records){
    const r=item as ClimbingOsmInventoryRecord;
    if(!r||!osmId.test(r.id)||ids.has(r.id)||
       !['area','crag','route','route_top'].includes(r.sourceKind)||
       !(r.name===null||(typeof r.name==='string'&&r.name.length>0))||
       typeof r.lat!=='number'||r.lat<35||r.lat>49||
       typeof r.lng!=='number'||r.lng<5||r.lng>20||
       r.qualityGate!=='G0'||r.sourceOnly!==true||
       r.individualPageAllowed!==false||r.seoIndexable!==false||
       r.sectorIdentityVerified!==false||!Array.isArray(r.parentEvidence)||
       !Array.isArray(r.uniqueParentSourceIds)||!Array.isArray(r.uniqueCragParentSourceIds)||
       !Array.isArray(r.uniqueAreaParentSourceIds)||
       !r.uniqueParentSourceIds.every(x=>osmId.test(x)))return empty;
    ids.add(r.id);
    counts[r.sourceKind]=(counts[r.sourceKind]??0)+1;
  }
  const reported=d.sourceTypeCounts as Record<string,number>;
  if(Object.keys(counts).some(k=>reported[k]!==counts[k]))return empty;
  return {generatedAt:typeof d.generatedAt==='string'?d.generatedAt:null,
    recordCount:d.records.length,sourceTypeCounts:counts,records:d.records};
}

export function parseOsmClimbingRich(input:unknown):ClimbingOsmRichCatalogue {
  const empty=EMPTY.osm;
  if(!input||typeof input!=='object')return empty;
  const d=input as Record<string,unknown>;
  if(d.releaseChannel!=='CLIMBING_OSM_ROUTE_RICH_SOURCE_G0_V1'||
     d.sourceOnlyCatalogue!==true||d.seoIndexable!==false||
     d.individualPagesAllowed!==false||d.isPublishedG1!==false||
     d.isPublishedG2!==false||!Array.isArray(d.crags)||!Array.isArray(d.routes))return empty;
  if(d.richCragCount!==d.crags.length||d.routesLinkedToExplicitCrag!==d.routes.length)return empty;
  const cragIds=new Set<string>();
  for(const raw of d.crags){
    const c=raw as ClimbingOsmRichCrag;
    if(!c||!osmId.test(c.id)||c.kind!=='crag'||!c.name||
       !(typeof c.lat==='number'&&c.lat>=35&&c.lat<=49)||
       !(typeof c.lng==='number'&&c.lng>=5&&c.lng<=20)||
       c.qualityGate!=='G0'||c.sourceOnly!==true||
       c.routesCensusedCount!==c.routeIds?.length||
       c.routesCensusedCount<1||cragIds.has(c.id))return empty;
    cragIds.add(c.id);
  }
  const routeIds=new Set<string>();
  for(const raw of d.routes){
    const r=raw as ClimbingOsmRichRoute;
    if(!r||!osmId.test(r.id)||!r.name||!r.gradeReported||
       !cragIds.has(r.parentSourceId)||routeIds.has(r.id)||
       r.qualityGate!=='G0'||r.seoIndexable!==false||
       r.individualPageAllowed!==false||!r.sourceUrl.startsWith('https://www.openstreetmap.org/'))return empty;
    routeIds.add(r.id);
  }
  if(d.crags.some((c:ClimbingOsmRichCrag)=>c.routeIds.some(id=>!routeIds.has(id))))return empty;
  return {generatedAt:typeof d.generatedAt==='string'?d.generatedAt:null,
    richCragCount:d.crags.length,crags:d.crags,routes:d.routes};
}

export function parseOpenBetaClimbingRich(input:unknown):ClimbingOpenBetaRouteCatalogue {
  const empty=EMPTY.openbeta;
  if(!input||typeof input!=='object')return empty;
  const d=input as Record<string,unknown>;
  if(d.releaseChannel!=='CLIMBING_OPENBETA_ROUTE_SOURCE_G0_V1'||
     d.sourceOnlyCatalogue!==true||d.seoIndexable!==false||
     d.individualPagesAllowed!==false||d.isPublishedG1!==false||
     d.isPublishedG2!==false||d.parentIdentityVerified!==false||
     !Array.isArray(d.records)||d.recordCount!==d.records.length)return empty;
  const seen=new Set<string>();
  for(const raw of d.records){
    const r=raw as ClimbingOpenBetaRoute;
    if(!r||!obId.test(r.id)||
       !(r.name===null||(typeof r.name==='string'&&r.name.trim().length>0))||
       seen.has(r.id)||
       r.parentSourceId!==null||r.parentIdentityVerified!==false||
       r.qualityGate!=='G0'||r.seoIndexable!==false||
       !r.sourceUrl.startsWith('https://openbeta.io/climbs/'))return empty;
    seen.add(r.id);
  }
  return {generatedAt:typeof d.generatedAt==='string'?d.generatedAt:null,records:d.records};
}

const get=async(path:string):Promise<unknown>=>{
  const result=await fetch(import.meta.env.BASE_URL+'data/atlas/'+path);
  if(!result.ok)throw new Error('Source-rich climbing catalogue unavailable');
  return result.json() as Promise<unknown>;
};
/** Independent fetches: one temporarily unavailable source cannot hide the other. */
export async function loadClimbingRichSources():Promise<ClimbingRichCatalogue>{
  const [osm,ob,inventory]=await Promise.allSettled([
    get('climbing-openclimbing-routes-source-g0-v1.json'),
    get('climbing-openbeta-routes-source-g0-v1.json'),
    get('climbing-openclimbing-all-inventory-source-g0-v1.json')
  ]);
  return {
    osm:osm.status==='fulfilled'?parseOsmClimbingRich(osm.value):EMPTY.osm,
    openbeta:ob.status==='fulfilled'?parseOpenBetaClimbingRich(ob.value):EMPTY.openbeta,
    inventory:inventory.status==='fulfilled'?parseOsmClimbingSourceInventory(inventory.value):EMPTY.inventory
  };
}
