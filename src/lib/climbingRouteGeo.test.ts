import {describe,it,expect} from 'vitest';
import {parseClimbingRouteGeo} from './climbingRouteGeo';

const valid={
  schema:'cimabecco.climbing-route-osm-verified-point.v1',
  qualityGate:'G1',isExactAttackGuarantee:false,dataLicense:'ODbL-1.0',
  points:[{routeId:'cragguide:route:xyz',siteId:'cragguide:site:x',
    sectorId:'cragguide:sector:a',osmRouteId:'osm:node:12980345205',
    lat:46.521,lng:12.001,coordinateRole:'route_bottom' as const,
    sourceProvider:'openstreetmap' as const,
    sourceUrl:'https://www.openstreetmap.org/node/12980345205',
    sourcePointMethod:'exact_approved_photo_osm_node_identity' as const,
    distanceToSourceSiteM:21.3}],
};
describe('approved original climbing route map point manifest',()=>{
  it('allows only exact OSM node points, marked as non-guaranteed attacks',()=>{
    const c=parseClimbingRouteGeo(valid);
    expect(c.points).toHaveLength(1);
    expect(c.isExactAttackGuarantee).toBe(false);
    expect(c.points[0].sectorId).toBe('cragguide:sector:a');
  });
  it('rejects duplicate, distant, invented attack or loose crosswalk',()=>{
    expect(()=>parseClimbingRouteGeo({...valid,points:[...valid.points,...valid.points]})).toThrow();
    expect(()=>parseClimbingRouteGeo({...valid,points:[
      {...valid.points[0],distanceToSourceSiteM:10000}]})).toThrow();
    expect(()=>parseClimbingRouteGeo({...valid,points:[
      {...valid.points[0],osmRouteId:'osm:way:1234'}]})).toThrow();
    expect(()=>parseClimbingRouteGeo({...valid,points:[
      {...valid.points[0],coordinateRole:'exact_attack'}]})).toThrow();
    expect(()=>parseClimbingRouteGeo({...valid,isExactAttackGuarantee:true})).toThrow();
  });
});
