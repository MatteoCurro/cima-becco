import {describe,expect,it} from 'vitest';
import {parseClimbingApproaches,approvedApproachesForSite} from './climbingApproachGeometry';
const line={
  id:'osm:way:12345',siteId:'cragguide:site:one',sectorId:'cragguide:sector:two',
  name:'Accesso mappato alla parete',
  geometry:{type:'LineString',coordinates:[[11.8,45.4],[11.8002,45.4002]]},
  sourceProvider:'openstreetmap',
  sourceUrl:'https://www.openstreetmap.org/way/12345',
  sourceFeatureId:'osm:way:12345',
  sourceTag:'path=climbing_access',
  proofOfSiteMatch:'https://www.openstreetmap.org/relation/999',
  reviewedAt:'2026-11-30',dataLicense:'ODbL-1.0',
  accessAssured:false,isOfficialTrail:false,
  sourcePointMethod:'exact_source_way_geometry',
};
const payload={
  schema:'cimabecco.climbing-approach-verified.v1',
  qualityGate:'G1',accessAssured:false,isOfficialTrail:false,
  dataLicense:'ODbL-1.0',lines:[line],
};
const parse=(data:unknown)=>parseClimbingApproaches(data);
describe('M4 geographic source-validated approach lines',()=>{
  it('accepts only approved exact OSM geometries and known parent-child identities',()=>{
    const parsed=parse(payload);
    expect(parsed.lines).toHaveLength(1);
    expect(approvedApproachesForSite(parsed,'cragguide:site:one',[
      {id:'cragguide:site:one',parentId:null,kind:'site'},
      {id:'cragguide:sector:two',parentId:'cragguide:site:one',kind:'sector'},
    ])).toHaveLength(1);
    expect(approvedApproachesForSite(parsed,'cragguide:site:other',[
      {id:'cragguide:site:other',parentId:null,kind:'site'},
    ])).toEqual([]);
  });
  it('rejects fabricated geometry from nearest routes/parent site or unreviewed sources',()=>{
    expect(()=>parse({...payload,qualityGate:'G0'})).toThrow();
    expect(()=>parse({...payload,accessAssured:true})).toThrow();
    expect(()=>parse({...payload,lines:[{...line,sourceTag:'highway=path'}]})).toThrow();
    expect(()=>parse({...payload,lines:[{...line,proofOfSiteMatch:''}]})).toThrow();
    expect(()=>parse({...payload,lines:[{...line,sourceUrl:'https://example.com/'}]})).toThrow();
    expect(()=>parse({...payload,lines:[{...line,geometry:{
      type:'LineString',coordinates:[[11.8,45.4],[12.8,45.4]],
    }}]})).toThrow();
    expect(()=>parse({...payload,lines:[{...line,geometry:{
      type:'LineString',coordinates:[[45.4,11.8],[45.4002,11.8002]],
    }}]})).toThrow();
  });
  it('does not accept an unrelated sector merely because its map point is nearby',()=>{
    const parsed=parse(payload);
    expect(approvedApproachesForSite(parsed,'cragguide:site:one',[
      {id:'cragguide:site:one',parentId:null,kind:'site'},
      {id:'cragguide:site:other',parentId:null,kind:'site'},
      {id:'cragguide:sector:two',parentId:'cragguide:site:other',kind:'sector'},
    ])).toEqual([]);
  });
  it('rejects duplicate source identities and duplicate coordinate segments',()=>{
    expect(()=>parse({...payload,lines:[line,line]})).toThrow();
    expect(()=>parse({...payload,lines:[{...line,geometry:{
      type:'LineString',coordinates:[[11.8,45.4],[11.8,45.4]],
    }}]})).toThrow();
  });
});
