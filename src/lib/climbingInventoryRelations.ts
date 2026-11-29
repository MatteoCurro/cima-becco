/** OSM source hierarchy for route-rich G0 previews, never canonical sector identity.
 * Every route is either linked to one exact crag, linked only to area, or in review.
 * A descendant crag outranks its explicitly recorded ancestor ONLY when the
 * OSM source itself declares the nesting. No nearest-neighbour/name matching.
 */
import type {ClimbingOsmInventoryRecord} from './climbingRichSources';

export interface ClimbingRouteSourceGroup {
  linked:ClimbingOsmInventoryRecord[];
  possible:ClimbingOsmInventoryRecord[];
  childCrags:ClimbingOsmInventoryRecord[];
  childAreas:ClimbingOsmInventoryRecord[];
}
export interface ClimbingRouteGraph {
  byParent:Map<string,ClimbingRouteSourceGroup>;
  unresolved:ClimbingOsmInventoryRecord[];
  allRoutes:ClimbingOsmInventoryRecord[];
  exactLinkedCount:number;
  ambiguousCount:number;
  areaOnlyCount:number;
}

export function buildClimbingRouteGraph(records:ClimbingOsmInventoryRecord[]):ClimbingRouteGraph {
  const byId=new Map(records.map(r=>[r.id,r]));
  const byParent=new Map<string,ClimbingRouteSourceGroup>();
  const group=(id:string)=>{
    let existing=byParent.get(id);
    if(!existing){
      existing={linked:[],possible:[],childCrags:[],childAreas:[]};
      byParent.set(id,existing);
    }
    return existing;
  };
  const ancestor=(ancestorId:string,descendantId:string)=>{
    const visited=new Set<string>();
    const stack=[descendantId];
    while(stack.length){
      const id=stack.pop()!;
      if(visited.has(id))continue;
      visited.add(id);
      for(const parent of byId.get(id)?.uniqueCragParentSourceIds??[]){
        if(parent===ancestorId)return true;
        if(byId.get(parent)?.sourceKind==='crag')stack.push(parent);
      }
    }
    return false;
  };
  for(const r of records){
    if(r.sourceKind==='crag'){
      for(const parent of r.uniqueCragParentSourceIds){
        if(parent!==r.id&&byId.get(parent)?.sourceKind==='crag')group(parent).childCrags.push(r);
      }
      for(const parent of r.uniqueAreaParentSourceIds){
        if(parent!==r.id&&byId.get(parent)?.sourceKind==='area')group(parent).childCrags.push(r);
      }
    }else if(r.sourceKind==='area'){
      for(const parent of r.uniqueAreaParentSourceIds){
        if(parent!==r.id&&byId.get(parent)?.sourceKind==='area')group(parent).childAreas.push(r);
      }
    }
  }

  const allRoutes=records.filter(r=>r.sourceKind==='route');
  const unresolved:ClimbingOsmInventoryRecord[]=[];
  let exactLinkedCount=0,ambiguousCount=0,areaOnlyCount=0;
  for(const route of allRoutes){
    const candidates=[...new Set(route.uniqueCragParentSourceIds)]
      .filter(id=>byId.get(id)?.sourceKind==='crag');
    // If crag B is explicitly inside crag A, prefer B for the source
    // hierarchy. This does NOT promote B to a canonical verified sector.
    const lowest=candidates.filter(id=>!candidates.some(other=>
      other!==id&&ancestor(id,other)));
    if(lowest.length===1){
      group(lowest[0]).linked.push(route);
      exactLinkedCount++;
      continue;
    }
    if(lowest.length>1){
      for(const id of lowest)group(id).possible.push(route);
      unresolved.push(route);
      ambiguousCount++;
      continue;
    }
    const areas=[...new Set(route.uniqueAreaParentSourceIds)]
      .filter(id=>byId.get(id)?.sourceKind==='area');
    if(areas.length===1){
      group(areas[0]).linked.push(route);
      areaOnlyCount++;
    }else{
      for(const id of areas)group(id).possible.push(route);
      unresolved.push(route);
    }
  }
  for(const g of byParent.values()){
    g.linked.sort((a,b)=>(a.name??'').localeCompare(b.name??'','it')||a.id.localeCompare(b.id));
    g.possible.sort((a,b)=>(a.name??'').localeCompare(b.name??'','it')||a.id.localeCompare(b.id));
    g.childCrags.sort((a,b)=>(a.name??'').localeCompare(b.name??'','it')||a.id.localeCompare(b.id));
    g.childAreas.sort((a,b)=>(a.name??'').localeCompare(b.name??'','it')||a.id.localeCompare(b.id));
  }
  unresolved.sort((a,b)=>(a.name??'').localeCompare(b.name??'','it')||a.id.localeCompare(b.id));
  if(exactLinkedCount+areaOnlyCount+unresolved.length!==allRoutes.length){
    throw new Error('Climbing inventory route assignment coverage regression');
  }
  return {byParent,unresolved,allRoutes,exactLinkedCount,ambiguousCount,areaOnlyCount};
}
