import {describe,expect,it} from 'vitest';
import {parseClimbingRouteGeo,verifiedRouteGeoForSite} from './climbingRouteGeo';
const point={
  routeId:'cragguide:route:one',siteId:'cragguide:site:one',
  sectorId:'cragguide:sector:two',osmRouteId:'osm:node:1234',
  lat:45.391,lng:11.791,
  coordinateRole:'route_node_not_necessarily_attack',
  sourceProvider:'openstreetmap',
  sourceUrl:'https://www.openstreetmap.org/node/1234',
  sourcePointMethod:'exact_approved_photo_osm_node_identity',
  distanceToSourceSiteM:120,
};
const payload={
  schema:'cimabecco.climbing-route-osm-verified-point.v1',
  qualityGate:'G1',isExactAttackGuarantee:false,dataLicense:'ODbL-1.0',
  points:[point],
};
const lineage=[
  {id:'cragguide:site:one',kind:'site',parentId:null},
  {id:'cragguide:sector:two',kind:'sector',parentId:'cragguide:site:one'},
  {id:'cragguide:route:one',kind:'route',parentId:'cragguide:sector:two'},
];
describe('M4 route coordinates require exact G1 ancestry',()=>{
  it('accepts original OSM route node only under the matching site and sector',()=>{
    const parsed=parseClimbingRouteGeo(payload);
    expect(verifiedRouteGeoForSite(parsed,'cragguide:site:one',lineage)).toHaveLength(1);
    expect(verifiedRouteGeoForSite(parsed,'cragguide:site:other',lineage)).toEqual([]);
    expect(parsed.isExactAttackGuarantee).toBe(false);
  });
  it('rejects source nodes claimed for wrong site or sector, even at matching coordinates',()=>{
    const changed=parseClimbingRouteGeo({...payload,
      points:[{...point,siteId:'cragguide:site:other'}]});
    expect(verifiedRouteGeoForSite(changed,'cragguide:site:one',lineage)).toEqual([]);
    const unrelated=parseClimbingRouteGeo({...payload,
      points:[{...point,sectorId:'cragguide:sector:other'}]});
    expect(verifiedRouteGeoForSite(unrelated,'cragguide:site:one',[
      ...lineage,{id:'cragguide:sector:other',kind:'sector',parentId:'cragguide:site:other'},
      {id:'cragguide:site:other',kind:'site',parentId:null},
    ])).toEqual([]);
  });
  it('rejects incorrect distances, invented GPS and out-of-range points',()=>{
    expect(()=>parseClimbingRouteGeo({...payload,points:[
      {...point,distanceToSourceSiteM:-8}]})).toThrow();
    expect(()=>parseClimbingRouteGeo({...payload,points:[
      {...point,sourcePointMethod:'source_parent_site_reference'}]})).toThrow();
    expect(()=>parseClimbingRouteGeo({...payload,points:[
      {...point,lat:50}]})).toThrow();
  });
});
