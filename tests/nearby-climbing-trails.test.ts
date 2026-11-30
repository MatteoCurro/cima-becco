import {describe,expect,it} from 'vitest';
import {nearbyClimbingTrails} from '../src/lib/nearbyClimbingTrails';
import type {Route} from '../src/types';
const point={lat:46.5,lng:12.0};
const m=(north:number,east:number):[number,number,number]=>[
  point.lng+east/(111195*Math.cos(point.lat*Math.PI/180)),
  point.lat+north/111195,0
];
function route(slug:string,p:[number,number,number][],activity:'hike'|'ferrata'='hike'):Route{
  return {slug,name:slug,source:'curated',activity,coordinates:p,venueSlugs:[],
    distanceM:350,gainM:0,lossM:0,loop:false};
}
describe('climbing GPX proximity',()=>{
  it('finds endpoint contacts without inferring access or route identity',()=>{
    const a=route('near-start',[m(0,40),m(500,500)]);
    const found=nearbyClimbingTrails(point,[a]);
    expect(found).toHaveLength(1);
    expect(found[0].relation).toBe('endpoint');
    expect(found[0].distanceM).toBe(40);
  });
  it('distinguishes a trail crossing the area from a remote line',()=>{
    const passing=route('passing',[m(0,-700),m(25,650)]);
    const remote=route('remote',[m(600,-700),m(600,650)]);
    const found=nearbyClimbingTrails(point,[remote,passing]);
    expect(found.map(r=>r.route.slug)).toEqual(['passing']);
    expect(found[0].relation).toBe('passes_near');
  });
  it('does not present ferratas, unverified user uploads or distant trails as access',()=>{
    const ferrata=route('ferrata',[m(0,5),m(350,0)],'ferrata');
    const community={...route('community',[m(0,2),m(100,0)]),source:'community' as const};
    const far=route('far',[m(400,0),m(900,0)]);
    expect(nearbyClimbingTrails(point,[ferrata,community,far])).toEqual([]);
  });
});
