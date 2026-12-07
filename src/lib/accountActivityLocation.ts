import type {CuratedClimbingRow} from './climbingCurated';
import type {buildClimbingPermalinks} from './climbingPermalinks.mjs';
import type {FerrataDossier} from './ferrataRelease';
import type {ReviewedVieferrate} from './ferrataVieferrateReviewed';

type Activity={kind:'trail'|'ferrata'|'climbing_route';id:string};
export type ActivityLocation={lat:number;lng:number;name:string;label:string};
export const activityKey=(row:Activity)=>row.kind+':'+row.id;
export function accountActivityLocation(catalog:readonly CuratedClimbingRow[],links:ReturnType<typeof buildClimbingPermalinks>,
  official:readonly FerrataDossier[],reviewed:readonly ReviewedVieferrate[]){
  const ferratas=new Map<string,ActivityLocation>();
  for(const row of official)ferratas.set(row.slug,{name:row.name,lat:row.geo.point.lat,lng:row.geo.point.lng,label:'Riferimento geografico della ferrata'});
  for(const row of reviewed)if(!ferratas.has(row.slug))ferratas.set(row.slug,{name:row.name,lat:row.geo.lat,lng:row.geo.lng,label:'Riferimento geografico della ferrata'});
  const byId=new Map(catalog.map(row=>[row.id,row]));
  function point(row:Activity):ActivityLocation|null {
    if(row.kind==='ferrata')return ferratas.get(row.id)??null;
    if(row.kind==='climbing_route'){
      const id=links.byRecord.get(row.id)?.siteId,site=id?byId.get(id):undefined;
      if(site?.kind==='site'&&site.point)return {lat:site.point.lat,lng:site.point.lon,name:site.name,label:'Posizione della falesia, non della singola via'};
    }
    return null;
  }
  return {ferratas,point};
}
