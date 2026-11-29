import {describe,it,expect} from 'vitest';
import {buildClimbingRouteGraph} from './climbingInventoryRelations';
import type {ClimbingOsmInventoryRecord} from './climbingRichSources';

const osm=(type:string,n:number)=>'osm:'+type+':'+n;
const mk=(id:string,sourceKind:ClimbingOsmInventoryRecord['sourceKind'],
   crags:string[]=[],areas:string[]=[],name:string|null='Example',
   grade:string|null='6a'):ClimbingOsmInventoryRecord=>({
  id,sourceKind,name,gradeReported:grade,gradeSystemReported:'french',
  lat:46,lng:11,sourceUrl:'https://www.openstreetmap.org/node/100',
  pointMethod:'osm_node',lengthMinReportedM:null,lengthMaxReportedM:null,
  routeCountReported:null,
  relationStatus:'source_only',
  uniqueParentSourceIds:[...crags,...areas],
  uniqueCragParentSourceIds:crags,
  uniqueAreaParentSourceIds:areas,
  nestedCragSectorCandidate:sourceKind==='crag'&&crags.length>0,
  sectorIdentityVerified:false,parentEvidence:[],
  qualityGate:'G0',sourceOnly:true,individualPageAllowed:false,seoIndexable:false
});

describe('complete climbing OSM inventory (not just routes with grades)',()=>{
  it('keeps named/ungraded and unnamed/graded routes under same exact crag',()=>{
    const crag=osm('relation',12),r1=osm('node',101),r2=osm('node',102);
    const graph=buildClimbingRouteGraph([
      mk(crag,'crag'),
      mk(r1,'route',[crag],[],'Via senza grado',null),
      mk(r2,'route',[crag],[],null,'7a'),
    ]);
    expect(graph.byParent.get(crag)?.linked.map(r=>r.id)).toEqual([r2,r1].sort((a,b)=>{
      const name=(id:string)=>id===r2?'':'Via senza grado';
      return name(a).localeCompare(name(b),'it')||a.localeCompare(b);
    }));
    expect(graph.exactLinkedCount).toBe(2);
    expect(graph.unresolved).toHaveLength(0);
  });

  it('uses documented nested OSM parent graph, without declaring a verified sector',()=>{
    const wall=osm('relation',20),child=osm('relation',30),r=osm('node',110);
    const graph=buildClimbingRouteGraph([
      mk(wall,'crag'),mk(child,'crag',[wall]),mk(r,'route',[wall,child],[],'Via',null)
    ]);
    expect(graph.byParent.get(child)?.linked.map(x=>x.id)).toEqual([r]);
    expect(graph.byParent.get(wall)?.linked??[]).toHaveLength(0);
    expect(graph.byParent.get(wall)?.childCrags[0].id).toBe(child);
    expect(graph.unresolved).toHaveLength(0);
  });

  it('keeps alternative unrelated parents as possible links, not duplicated definite routes',()=>{
    const a=osm('relation',1),b=osm('relation',2),r=osm('node',30);
    const graph=buildClimbingRouteGraph([
      mk(a,'crag'),mk(b,'crag'),mk(r,'route',[a,b],[],'Via',null)
    ]);
    expect(graph.ambiguousCount).toBe(1);
    expect(graph.byParent.get(a)?.possible.map(x=>x.id)).toEqual([r]);
    expect(graph.byParent.get(b)?.possible.map(x=>x.id)).toEqual([r]);
    expect(graph.exactLinkedCount).toBe(0);
    expect(graph.unresolved.map(x=>x.id)).toEqual([r]);
  });

  it('keeps source areas, their crags and nested areas as explicit hierarchy',()=>{
    const main=osm('relation',90),sub=osm('relation',91),crag=osm('relation',92);
    const graph=buildClimbingRouteGraph([
      mk(main,'area'),
      mk(sub,'area',[],[main],'Sottoarea'),
      mk(crag,'crag',[],[sub],'Parete')
    ]);
    expect(graph.byParent.get(main)?.childAreas.map(r=>r.id)).toEqual([sub]);
    expect(graph.byParent.get(sub)?.childCrags.map(r=>r.id)).toEqual([crag]);
  });

  it('retains area-only routes and totally orphaned routes separately',()=>{
    const area=osm('relation',99),r1=osm('node',11),r2=osm('node',12);
    const graph=buildClimbingRouteGraph([
      mk(area,'area'),mk(r1,'route',[],[area],'Via solo area',null),
      mk(r2,'route',[],[],'Via senza parent',null)
    ]);
    expect(graph.allRoutes).toHaveLength(2);
    expect(graph.byParent.get(area)?.linked.map(r=>r.id)).toEqual([r1]);
    expect(graph.unresolved.map(r=>r.id)).toEqual([r2]);
    expect(graph.areaOnlyCount).toBe(1);
  });
});
