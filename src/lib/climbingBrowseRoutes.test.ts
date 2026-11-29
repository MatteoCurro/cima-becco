import {describe,expect,it} from 'vitest';
import {buildClimbingBrowseRoutes} from './climbingBrowseRoutes';
import type {ClimbingOsmInventory,ClimbingOsmInventoryRecord,ClimbingOpenBetaRouteCatalogue}
  from './climbingRichSources';

const record=(id:string,sourceKind:ClimbingOsmInventoryRecord['sourceKind'],
  name:string|null,crags:string[]=[],areas:string[]=[]):ClimbingOsmInventoryRecord=>({
  id,sourceKind,name,lat:46,lng:11,
  sourceUrl:'https://www.openstreetmap.org/node/100',pointMethod:'osm_node',
  gradeReported:null,gradeSystemReported:null,
  lengthMinReportedM:null,lengthMaxReportedM:null,routeCountReported:null,
  relationStatus:'source_only',uniqueParentSourceIds:[...crags,...areas],
  uniqueCragParentSourceIds:crags,uniqueAreaParentSourceIds:areas,
  nestedCragSectorCandidate:false,sectorIdentityVerified:false,parentEvidence:[],
  qualityGate:'G0',sourceOnly:true,individualPageAllowed:false,seoIndexable:false
});
const src=(records:ClimbingOsmInventoryRecord[]):ClimbingOsmInventory=>({
  generatedAt:null,recordCount:records.length,sourceTypeCounts:{},records
});
const ob=(records:ClimbingOpenBetaRouteCatalogue['records']=[]):ClimbingOpenBetaRouteCatalogue=>({
  generatedAt:null,records
});

describe('mass route browse index',()=>{
  it('lists every named/unnamed and graded/ungraded OSM route with exact graph links',()=>{
    const crag='osm:relation:90',area='osm:relation:80';
    const r1=record('osm:node:1','route','Via prima',[crag]);
    const r2=record('osm:node:2','route',null,[crag]);
    r2.gradeReported='6b';
    const r3=record('osm:node:3','route','Via area',[],[area]);
    const r4=record('osm:node:4','route','Via orfana');
    const rows=buildClimbingBrowseRoutes(src([
      record(area,'area','Area OSM'),record(crag,'crag','Falesia OSM'),
      r1,r2,r3,r4
    ]),ob());
    expect(rows).toHaveLength(4);
    expect(rows.find(r=>r.id===r1.id)?.parent).toEqual({id:crag,name:'Falesia OSM',kind:'crag'});
    expect(rows.find(r=>r.id===r2.id)?.grade).toContain('6b');
    expect(rows.find(r=>r.id===r3.id)?.parent?.id).toBe(area);
    expect(rows.find(r=>r.id===r4.id)?.parent).toBeNull();
    expect(rows.find(r=>r.id===r4.id)?.relationship).toBe('unresolved');
  });
  it('keeps ambiguous and OpenBeta identity independent, never fuses by homonym',()=>{
    const a='osm:relation:90',b='osm:relation:91';
    const route=record('osm:node:3','route','Veloce',[a,b]);
    const openbeta={id:'openbeta:climb:11111111-1111-1111-1111-111111111111',
      name:'Veloce',gradesReported:{french:'6a'},parentSourceId:null as null,
      parentIdentityVerified:false as false,sourceUrl:'https://openbeta.io/climbs/11111111-1111-1111-1111-111111111111',
      lengthM:null,boltsCountReported:null,point:null,
      qualityGate:'G0' as const,seoIndexable:false as false,
      sourceLocationLabels:{state_province:'Trentino'}};
    const rows=buildClimbingBrowseRoutes(src([
      record(a,'crag','Parete A'),record(b,'crag','Parete B'),route
    ]),ob([openbeta]));
    expect(rows).toHaveLength(2);
    expect(rows.find(r=>r.id===route.id)?.parent).toBeNull();
    expect(rows.find(r=>r.id===openbeta.id)?.parent).toBeNull();
    expect(rows.find(r=>r.id===openbeta.id)?.searchText).toContain('trentino');
  });
  it('rejects duplicate IDs rather than silently making a smaller catalogue',()=>{
    const r=record('osm:node:1','route','Via');
    expect(()=>buildClimbingBrowseRoutes(src([r,r]),ob())).toThrow(
      'Climbing route source coverage / identity regression');
  });
});
