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
    expect(shape?.geometryStatus).toBe('illustrative_computed');
    expect(shape?.boundaryVerified).toBe(false);
    expect(shape?.sourcePointMethod).toBe('independently_verified_route_nodes');
    expect(shape?.evidenceRouteIds).toEqual(['osm:node:1','osm:node:2','osm:node:3']);
    const ring=shape!.geometry.coordinates[0];
    expect(ring.length).toBeGreaterThan(6);
    expect(ring.at(0)).toEqual(ring.at(-1));
    // All real route positions must be inside the organic envelope, not lost
    // when Chaikin subdivision rounds the corners.
    const isInside=(lat:number,lng:number)=>{
      let flag=false;
      for(let i=0,j=ring.length-2;i<ring.length-1;j=i++){
        const a=ring[i],b=ring[j];
        if((a[1]>lat)!==(b[1]>lat)&&
          lng<(b[0]-a[0])*(lat-a[1])/(b[1]-a[1])+a[0])flag=!flag;
      }
      return flag;
    };
    expect([a,b,c].every(p=>isInside(p.lat,p.lng))).toBe(true);
    expect(sectorColor(0)).not.toBe(sectorColor(1));
  });
  it('never draws a sector polygon from multiple coordinates of just one route',()=>{
    const sameRoute=[a,b,c].map(p=>({...p,routeId:'osm:node:1'}));
    expect(verifiedSectorEnvelope('sector:1','Parete',sameRoute,sectorColor(0))).toBeNull();
  });
  it('rejects points with geographic outliers instead of inflating a boundary',()=>{
    const bad=point('osm:node:4','sector:1',48.0,11.8);
    expect(verifiedSectorEnvelope('sector:1','Parete',[a,b,bad],sectorColor(0))).toBeNull();
  });
});
