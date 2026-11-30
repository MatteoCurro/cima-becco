import type {Route} from '../types';
import {routePresentationCategory} from './routeClassification';

export type ClimbingTrailNearby={route:Route;distanceM:number;relation:'endpoint'|'passes_near'};

function distToSegmentMeters(point:{lat:number;lng:number},a:readonly number[],b:readonly number[]):number{
  const k=111_195; const cosine=Math.cos(point.lat*Math.PI/180);
  const ax=(a[0]-point.lng)*k*cosine,ay=(a[1]-point.lat)*k;
  const bx=(b[0]-point.lng)*k*cosine,by=(b[1]-point.lat)*k;
  const vx=bx-ax,vy=by-ay;
  const length=vx*vx+vy*vy;
  const t=length>0?Math.max(0,Math.min(1,-(ax*vx+ay*vy)/length)):0;
  return Math.hypot(ax+t*vx,ay+t*vy);
}
function coordinate(point:readonly number[]):boolean{
  return point.length>=2&&Number.isFinite(point[0])&&Number.isFinite(point[1]);
}
/** Validated GPX proximity only: not a path from route to the cliff base.
 * Endpoints within 120 m, or a route passing within 80 m, are eligible.
 * A route 1 km away is never listed merely because it shares a geographic tile.
 */
export function nearbyClimbingTrails(point:{lat:number;lng:number},routes:readonly Route[],limit=4):ClimbingTrailNearby[]{
  if(!Number.isFinite(point.lat)||!Number.isFinite(point.lng))return [];
  const matches:ClimbingTrailNearby[]=[];
  for(const route of routes){
    if(route.source!=='curated'||route.held||route.rejected||route.coordinates.length<2)continue;
    const type=routePresentationCategory(route);
    if(type.kind==='ferrata')continue;
    const coordinates=route.coordinates;
    if(!coordinates.every(coordinate))continue;
    const endpoint=Math.min(distToSegmentMeters(point,coordinates[0],coordinates[0]),
      distToSegmentMeters(point,coordinates[coordinates.length-1],coordinates[coordinates.length-1]));
    let segment=Infinity;
    for(let i=1;i<coordinates.length;i++){
      const meters=distToSegmentMeters(point,coordinates[i-1],coordinates[i]);
      segment=Math.min(segment,meters);
      if(segment<2)break;
    }
    if(endpoint<=120)matches.push({route,distanceM:Math.round(endpoint),relation:'endpoint'});
    else if(segment<=80)matches.push({route,distanceM:Math.round(segment),relation:'passes_near'});
  }
  return matches.sort((a,b)=>(a.relation==='endpoint'?0:1)-(b.relation==='endpoint'?0:1)
      ||a.distanceM-b.distanceM||a.route.name.localeCompare(b.route.name,'it'))
    .slice(0,limit);
}
