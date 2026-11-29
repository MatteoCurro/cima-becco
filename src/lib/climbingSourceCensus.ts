/**
 * Read-only source census for climbing areas. Not a canonical G1/G2 dossier.
 * This adapter cannot turn proximity or common names into an entity relation.
 */
export type ClimbingSourceKind='area'|'crag'|'sector'|'unclassified';
export type ClimbingSourceProvider='osm'|'openbeta';
export interface ClimbingSourcePoint {
  id:string;
  kind:ClimbingSourceKind;
  name:string;
  lat:number;
  lng:number;
  sourceProvider:ClimbingSourceProvider;
  sourceUrl:string;
  sourceLicence:string;
  sourceCheckedAt?:string|null;
  pointMethod:'osm_node'|'osm_geometry_center_not_access'|'openbeta_area_metadata';
  rockReported?:string|null;
  exposureReported?:string|null;
  routesCountReported?:number|null;
  qualityGate:'G0';
  sourceOnly:true;
  previewOnly:true;
  individualPageAllowed:false;
  seoIndexable:false;
  accessVerified:false;
  hierarchyVerified:false;
  geometryVerified:false;
}
export interface ClimbingSourceCensus {
  generatedAt:string|null;
  records:ClimbingSourcePoint[];
  recordCount:number;
}
const EMPTY:ClimbingSourceCensus={generatedAt:null,records:[],recordCount:0};
const CHANNEL='CLIMBING_SOURCE_CENSUS_MAP_G0_V1';
const KINDS:ReadonlySet<string>=new Set(['area','crag','sector','unclassified']);

export function climbingSourceKindLabel(kind:ClimbingSourceKind):string {
  return kind==='area'?'Area di arrampicata':kind==='crag'?'Falesia':
    kind==='sector'?'Settore':'Area non classificata';
}
export function climbingSourceProviderLabel(provider:ClimbingSourceProvider):string {
  return provider==='osm'?'OpenStreetMap':'OpenBeta';
}
export function parseClimbingSourceCensus(input:unknown):ClimbingSourceCensus {
  if(!input||typeof input!=='object')return EMPTY;
  const data=input as Record<string,unknown>;
  if(data.releaseChannel!==CHANNEL||data.sourceOnlyCatalogue!==true||
    data.mapVisible!==true||data.seoIndexable!==false||
    data.individualPagesAllowed!==false||data.isPublishedG1!==false||
    data.isPublishedG2!==false||!Array.isArray(data.records))return EMPTY;
  if(data.recordCount!==data.records.length)return EMPTY;
  const seen=new Set<string>();
  const results:ClimbingSourcePoint[]=[];
  for(const item of data.records){
    if(!item||typeof item!=='object')return EMPTY;
    const r=item as ClimbingSourcePoint;
    if(typeof r.id!=='string'||seen.has(r.id)||
      !KINDS.has(r.kind)||typeof r.name!=='string'||!r.name.trim()||
      typeof r.lat!=='number'||typeof r.lng!=='number'||
      r.lat<35||r.lat>49||r.lng<5||r.lng>20||
      (r.sourceProvider!=='osm'&&r.sourceProvider!=='openbeta')||
      !/^https:\/\/(www\.openstreetmap\.org|openbeta\.io)\//.test(r.sourceUrl)||
      r.qualityGate!=='G0'||r.sourceOnly!==true||r.previewOnly!==true||
      r.individualPageAllowed!==false||r.seoIndexable!==false||
      r.accessVerified!==false||r.hierarchyVerified!==false||
      r.geometryVerified!==false)return EMPTY;
    seen.add(r.id);
    results.push(r);
  }
  return {
    generatedAt:typeof data.generatedAt==='string'?data.generatedAt:null,
    records:results,recordCount:results.length,
  };
}
export async function loadClimbingSourceCensus():Promise<ClimbingSourceCensus> {
  const response=await fetch(import.meta.env.BASE_URL+'data/atlas/climbing-source-census-g0-v1.json');
  if(!response.ok)throw new Error('Catalogo falesie momentaneamente non disponibile');
  return parseClimbingSourceCensus(await response.json());
}
