/** Deterministic source-only hierarchy and cartography for all Italian crag/route dossiers.
 * Coordinates identify original OSM entities, NOT the start/end of a pitch.
 * Never join by name, proximity or an unrelated OpenBeta parent.
 */
import {buildClimbingRouteGraph} from './climbingInventoryRelations';
import type {ClimbingOsmInventoryRecord} from './climbingRichSources';

export type ClimbingMapSourcePoint={
  slug:string;name:string;lat:number;lng:number;subtype:'crag'|'area'|'route';
};
export interface ClimbingDossierScene {
  parent:ClimbingOsmInventoryRecord|null;
  siblings:ClimbingOsmInventoryRecord[];
  currentIndex:number;
  previous:ClimbingOsmInventoryRecord|null;
  next:ClimbingOsmInventoryRecord|null;
  mappedRoutes:ClimbingOsmInventoryRecord[];
  mapPoints:ClimbingMapSourcePoint[];
  mapLines:{slug:string;name:string;coordinates:number[][]}[];
}

const valid=(r:Pick<ClimbingOsmInventoryRecord,'lat'|'lng'>)=>
  Number.isFinite(r.lat)&&Number.isFinite(r.lng)&&
  r.lat>=35&&r.lat<=49&&r.lng>=5&&r.lng<=20;
const geometryValid=(r:ClimbingOsmInventoryRecord):boolean=>{
  const pts=r.sourceGeometryLineCoordinates;
  return r.sourceKind==='route'&&Array.isArray(pts)&&pts.length>=2&&pts.length<=1500
    &&pts.every(p=>Array.isArray(p)&&p.length===2&&
      Number.isFinite(p[0])&&Number.isFinite(p[1])&&
      p[0]>=5&&p[0]<=20&&p[1]>=35&&p[1]<=49);
};
const display=(r:ClimbingOsmInventoryRecord)=>
  r.name||({route:'Via',crag:'Falesia',area:'Area',route_top:'Riferimento'}[r.sourceKind]+
    ' senza nome · '+r.id.replace('osm:',''));

/** Single shared source graph; useMemo against inventory, never per mini-batch.
 * On a route, map all exact sisters of the uniquely documented OSM crag;
 * on a crag, show all attributed route points plus the original crag point.
 * A relation-centroid marker is always only a documented source locator.
 */
export function buildClimbingDossierScene(
  records:ClimbingOsmInventoryRecord[],sourceId:string,
):ClimbingDossierScene {
  const byId=new Map(records.map(r=>[r.id,r]));
  const source=byId.get(sourceId);
  if(!source) return {parent:null,siblings:[],currentIndex:-1,
    previous:null,next:null,mappedRoutes:[],mapPoints:[],mapLines:[]};
  const graph=buildClimbingRouteGraph(records);
  let parent:ClimbingOsmInventoryRecord|null=null;
  let siblings:ClimbingOsmInventoryRecord[]=[];
  if(source.sourceKind==='route'){
    const candidateGroups=[...graph.byParent.entries()]
      .filter(([id,g])=>(byId.get(id)?.sourceKind==='crag'||byId.get(id)?.sourceKind==='area')&&
        g.linked.some(r=>r.id===source.id));
    // The graph creates at most one exact-source direct group for a route.
    if(candidateGroups.length===1){
      parent=byId.get(candidateGroups[0][0])??null;
      siblings=candidateGroups[0][1].linked;
    }
  }else if(source.sourceKind==='area'||source.sourceKind==='crag'){
    siblings=graph.byParent.get(source.id)?.linked??[];
  }
  const index=source.sourceKind==='route'?siblings.findIndex(r=>r.id===source.id):-1;
  const placed=new Map<string,ClimbingOsmInventoryRecord>();
  // Always show both parent and route, preserving OSM geometry-center semantics.
  if(source.sourceKind==='route'&&parent)placed.set(parent.id,parent);
  if(source.sourceKind!=='route')placed.set(source.id,source);
  if(source.sourceKind==='route')placed.set(source.id,source);
  for(const route of siblings)placed.set(route.id,route);
  const mapPoints=[...placed.values()]
    .filter(valid)
    .map(r=>({slug:r.id,name:display(r),lat:r.lat,lng:r.lng,
      subtype:r.sourceKind==='route'?'route':r.sourceKind==='area'?'area':'crag'} as ClimbingMapSourcePoint));
  const mapLines=[...placed.values()]
    .filter(geometryValid)
    .map(r=>({slug:r.id,name:display(r),
      coordinates:r.sourceGeometryLineCoordinates!}));
  return {parent,siblings,currentIndex:index,
    previous:index>0?siblings[index-1]:null,
    next:index>=0&&index<siblings.length-1?siblings[index+1]:null,
    mappedRoutes:siblings.filter(valid),mapPoints,mapLines};
}
