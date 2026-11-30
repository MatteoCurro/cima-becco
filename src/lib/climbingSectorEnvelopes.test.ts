import {describe,it,expect} from 'vitest';
import {sectorColor,verifiedSectorEnvelope,type VerifiedRoutePoint} from './climbingSectorEnvelopes';
const point=(id:string,sector:string,lat:number,lng:number):VerifiedRoutePoint=>
  ({routeId:id,sectorId:sector,lat,lng,verified:true});
describe('illustrative climbing sectors',()=>{
  const a=point('osm:node:1','sector:1',45.391,11.791);
  const b=point('osm:node:2','sector:1',45.3913,11.791);
  const c=point('osm:node:3','sector:1',45.3912,11.7914);
  it('never invents envelopes from one shared falesia pin',()=>{
    expect(verifiedSectorEnvelope('sector:1','Parete',[a],sectorColor(0))).toBeNull();
    expect(verifiedSectorEnvelope('sector:1','Parete',[a,b],sectorColor(0))).toBeNull();
    expect(verifiedSectorEnvelope('sector:1','Parete',[a,a,b],sectorColor(0))).toBeNull();
    expect(verifiedSectorEnvelope('sector:2','Altra',[a,b,c],sectorColor(1))).toBeNull();
  });
  it('draws a closed, smoothed, nonauthoritative envelope for 3 valid points',()=>{
    const shape=verifiedSectorEnvelope('sector:1','Parete',[a,b,c],sectorColor(0));
    expect(shape?.slug).toBe('sector:1');
    expect(shape?.geometry.type).toBe('Polygon');
    const ring=shape!.geometry.coordinates[0];
    expect(ring.length).toBeGreaterThan(6);
    expect(ring.at(0)).toEqual(ring.at(-1));
    expect(sectorColor(0)).not.toBe(sectorColor(1));
  });
  it('rejects points with geographic outliers instead of inflating a boundary',()=>{
    const bad=point('osm:node:4','sector:1',48.0,11.8);
    expect(verifiedSectorEnvelope('sector:1','Parete',[a,b,bad],sectorColor(0))).toBeNull();
  });
});
