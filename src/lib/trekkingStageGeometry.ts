/** Cached verified GPX geometries. Never synthesize a missing stage track. */
import type { Route, RoutePoint } from '../types';

type StageTrack = {
  schemaVersion: string;
  sourceStageId: string;
  parts: (number|null)[][][];
  distanceKmDerived?:number;
  gainMDerived?:number|null;
  lossMDerived?:number|null;
  elevationAvailable?:boolean;
};
const memo = new Map<string,Promise<Route[]>>();
export function loadTrekkingStageTrack(
  geometryPath:string|undefined, title:string, sourceUrl:string
):Promise<Route[]> {
  if(!geometryPath || !/^\/data\/trekking-tracks\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(geometryPath))
    return Promise.resolve([]);
  const key=geometryPath;
  if(!memo.has(key)){
    const url=String(import.meta.env.BASE_URL)+geometryPath.slice(1);
    const job=fetch(url)
      .then(r=>{if(!r.ok)throw new Error('Traccia tappa non disponibile');return r.json() as Promise<StageTrack>;})
      .then(data=>{
        if(data.schemaVersion!=='1.0'||!Array.isArray(data.parts))return [];
        return data.parts.slice(0,20).flatMap((part,i)=>{
          if(!Array.isArray(part)||part.length<2)return [];
          const coords:RoutePoint[]=part.map(point=>
            [Number(point[0]),Number(point[1]),typeof point[2]==='number'?point[2]:0]);
          if(coords.some(p=>!p.every(Number.isFinite)))return [];
          const result:Route={
            slug:'trek-gpx-'+geometryPath.split('/').slice(-2).join('-').replace('.json','')+'-'+i,
            name:title+(data.parts.length>1?' · segmento '+(i+1):''),
            coordinates:coords,venueSlugs:[],distanceM:Math.round((data.distanceKmDerived||0)*1000),
            gainM:data.gainMDerived||0,lossM:data.lossMDerived||0,
            elevationAvailable:Boolean(data.elevationAvailable)&&part.every(p=>typeof p[2]==='number'),loop:false,
            source:'curated',sourceUrl,activity:'hike',
          };
          return [result];
        });
      }).catch(()=>{memo.delete(key);return [] as Route[];});
    memo.set(key,job);
  }
  return memo.get(key)!;
}
