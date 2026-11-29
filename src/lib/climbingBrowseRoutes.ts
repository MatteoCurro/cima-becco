/** Bulk browse index for EVERY imported source route, not just graded rich cards.
 * Exact OSM membership is not a verified physical sector; proximity never
 * assigns membership. The index never joins OpenBeta to OSM by name.
 */
import {buildClimbingRouteGraph} from './climbingInventoryRelations';
import {sourceBoltsCount,sourcePitchesCount} from './climbingTechnicalMetadata';
import type {ClimbingOsmInventory,ClimbingOpenBetaRouteCatalogue} from './climbingRichSources';

export interface ClimbingBrowseRoute {
  id:string;
  name:string;
  provider:'osm'|'openbeta';
  grade:string;
  lat:number|null;
  lng:number|null;
  lengthM:number|null;
  boltsCount:number|null;
  pitchesCount:number|null;
  parent:{id:string;name:string;kind:'crag'|'area'}|null;
  relationship:'osm_source_membership'|'unresolved';
  searchText:string;
}

export function buildClimbingBrowseRoutes(
  inventory:ClimbingOsmInventory,
  openbeta:ClimbingOpenBetaRouteCatalogue,
):ClimbingBrowseRoute[] {
  const graph=buildClimbingRouteGraph(inventory.records);
  const byId=new Map(inventory.records.map(r=>[r.id,r]));
  const linked=new Map<string,string>();
  for(const [parentId,group] of graph.byParent) {
    if(byId.get(parentId)?.sourceKind!=='crag'&&byId.get(parentId)?.sourceKind!=='area')continue;
    for(const route of group.linked){
      if(linked.has(route.id))throw new Error('Duplicate direct route parent in climbing browse graph');
      linked.set(route.id,parentId);
    }
  }
  const routes:ClimbingBrowseRoute[]=graph.allRoutes.map(r=>{
    const parentId=linked.get(r.id);
    const sourceParent=parentId?byId.get(parentId):undefined;
    const parent=sourceParent&&(sourceParent.sourceKind==='area'||sourceParent.sourceKind==='crag')
      ? {id:sourceParent.id,
         name:sourceParent.name||'Luogo senza nome · '+sourceParent.id.replace('osm:',''),
         kind:sourceParent.sourceKind}
      : null;
    const name=r.name||'Via senza nome · '+r.id.replace('osm:','');
    const grade=r.gradeReported
      ? r.gradeReported+(r.gradeSystemReported?' ('+r.gradeSystemReported+')':'')
      : 'Grado non censito';
    return {
      id:r.id,name,provider:'osm',grade,lat:r.lat,lng:r.lng,
      lengthM:r.lengthMinReportedM??r.lengthMaxReportedM,
      boltsCount:sourceBoltsCount(r),pitchesCount:sourcePitchesCount(r),
      parent,relationship:parent?'osm_source_membership':'unresolved',
      searchText:[name,grade,r.id,parent?.name??'',...r.uniqueParentSourceIds]
        .join(' ').toLocaleLowerCase('it-IT'),
    };
  });
  for(const r of openbeta.records){
    const name=r.name||'Via senza nome · '+r.id.replace('openbeta:climb:','');
    const grade=Object.entries(r.gradesReported)
      .map(([scale,value])=>value+' ('+scale+')').join(' · ')||'Grado non censito';
    routes.push({
      id:r.id,name,provider:'openbeta',grade,
      lat:r.point?.lat??null,lng:r.point?.lng??null,
      lengthM:r.lengthM,boltsCount:r.boltsCountReported,pitchesCount:null,
      parent:null,relationship:'unresolved',
      searchText:[name,grade,r.id,...Object.values(r.sourceLocationLabels).filter(Boolean)]
        .join(' ').toLocaleLowerCase('it-IT'),
    });
  }
  if(routes.length!==graph.allRoutes.length+openbeta.records.length||
     new Set(routes.map(r=>r.id)).size!==routes.length){
    throw new Error('Climbing route source coverage / identity regression');
  }
  return routes.sort((a,b)=>a.name.localeCompare(b.name,'it-IT')||a.id.localeCompare(b.id));
}
