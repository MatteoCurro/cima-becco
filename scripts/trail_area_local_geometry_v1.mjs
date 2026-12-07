import { searchEnvelopeCells, TRAIL_CELL_DEGREES as CELL } from './trail_area_cells_v1.mjs';

export function localParts(route,x,y) {
  const out=[];
  const w=x*CELL,s=y*CELL,e=(x+1)*CELL,n=(y+1)*CELL;
  for(const part of route.segments??[route.coordinates]) {
    let count=0,current;
    for(let i=1;i<part.length;i++){
      const a=part[i-1],b=part[i];
      if(!a||!b || ![a[0],a[1],b[0],b[1]].every(Number.isFinite) ||
        Math.min(a[0],b[0])>e || Math.max(a[0],b[0])<w ||
        Math.min(a[1],b[1])>n || Math.max(a[1],b[1])<s) {count=0;continue;}
      if(count===0) {current=[[a[0],a[1]]];out.push(current);}
      current.push([b[0],b[1]]);count++;
    }
  }
  return out;
}
// Map-search test centres only; they are not documented trail starts or access points.
export const coverageBatchDec07={"MontiLepini":[13.021,41.585],"MontiLattari":[14.5,40.65],"Sila":[16.491,39.341],"Supramonte":[9.48,40.215],"ValVaraita":[7.073,44.618]};
export const samples={Cortina:[12.1357,46.5405],Grappa:[11.800,45.870],Courmayeur:[6.969,45.794],Ascoli:[13.577,42.853],Etna:[15.005,37.751],CrossZone:[12.986219,43.316065],...coverageBatchDec07};

export function cellsAround(lng,lat) {
  const dy=.0451,dx=dy/Math.cos((lat+dy)*Math.PI/180);
  return searchEnvelopeCells({west:lng-dx,south:lat-dy,east:lng+dx,north:lat+dy});
}
