import {solarPosition} from '../map/solarPosition';

// A compact, sampled horizon. Tiles and horizons are shared across cards in this session.
type Point=readonly [number,number];
type Tile={values:Float32Array;size:number};
const ZOOM=11,SIZE=128,RADIUS=6000,RAD=Math.PI/180,tiles=new Map<string,Promise<Tile>>(),horizonCache=new Map<string,Promise<number[][]>>();
const tilePoint=([lng,lat]:Point,zoom:number):Point=>{const n=2**zoom,p=Math.max(-85,Math.min(85,lat))*RAD;return [(lng+180)/360*n,(1-Math.asinh(Math.tan(p))/Math.PI)/2*n];};
async function tile(zoom:number,x:number,y:number):Promise<Tile>{
 const key=zoom+'/'+x+'/'+y,existing=tiles.get(key);if(existing)return existing;
 const promise=(async()=>{const r=await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`);if(!r.ok)throw Error('Rilievo non disponibile');
  const bitmap=await createImageBitmap(await r.blob()),canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx){bitmap.close();throw Error('Rilievo non disponibile');}ctx.drawImage(bitmap,0,0,SIZE,SIZE);bitmap.close();
  const image=ctx.getImageData(0,0,SIZE,SIZE).data,values=new Float32Array(SIZE*SIZE);for(let i=0;i<values.length;i++)values[i]=image[4*i+3]===0?NaN:image[4*i]*256+image[4*i+1]+image[4*i+2]/256-32768;
  return {values,size:SIZE};})().catch(error=>{tiles.delete(key);throw error;});
 tiles.set(key,promise);if(tiles.size>96)tiles.delete(tiles.keys().next().value!);return promise;
}
function romeDate(day:string,minute:number){const base=new Date(`${day}T00:00:00Z`),wanted=new Date(base.getTime()+minute*60000);const target=wanted.toISOString().slice(0,16);let utc=new Date(target+':00Z');for(let i=0;i<2;i++){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(utc).map(q=>[q.type,q.value]));utc=new Date(utc.getTime()+Date.parse(target+':00Z')-Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`));}return utc;}
export function sampleRoute(points:readonly (readonly number[])[],limit=20):Point[]{
 const valid=points.filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85);
 if(valid.length<2)return valid.map(p=>[p[0],p[1]]);
 const distances=[0];for(let i=1;i<valid.length;i++){const a=valid[i-1],b=valid[i];distances.push(distances[i-1]+Math.hypot((b[0]-a[0])*Math.cos((a[1]+b[1])*RAD/2),b[1]-a[1])*111195);}
 const total=distances.at(-1)!;if(total<=0)return [[valid[0][0],valid[0][1]]];const n=Math.min(limit,Math.max(2,Math.ceil(total/500)));
 return Array.from({length:n},(_,i)=>{const d=total*(i+.5)/n;let j=1;while(j<distances.length-1&&distances[j]<d)j++;const t=(d-distances[j-1])/(distances[j]-distances[j-1]||1),a=valid[j-1],b=valid[j];return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t] as Point;});
}
async function horizons(points:readonly Point[]){
 let zoom=ZOOM,jobs=new Map<string,[number,number]>();
 for(;zoom>=8;zoom--){jobs=new Map();for(const point of points){const [x,y]=tilePoint(point,zoom),metres=40075016.686*Math.cos(point[1]*RAD)/2**zoom,halo=RADIUS/metres;for(let a=Math.floor(x-halo);a<=Math.floor(x+halo);a++)for(let b=Math.floor(y-halo);b<=Math.floor(y+halo);b++)jobs.set(a+'/'+b,[a,b]);}if(jobs.size<=64)break;}
 if(jobs.size>64)throw Error('Il percorso è troppo esteso per il calcolo locale.');
 const loaded=new Map<string,Tile>(),all=[...jobs.values()];let next=0;await Promise.all(Array.from({length:Math.min(5,all.length)},async()=>{while(next<all.length){const [x,y]=all[next++];loaded.set(x+'/'+y,await tile(zoom,x,y));}}));
 return points.map(point=>{const [x,y]=tilePoint(point,zoom),metres=40075016.686*Math.cos(point[1]*RAD)/2**zoom;
  const sample=(a:number,b:number)=>{const ix=Math.floor(a),iy=Math.floor(b),t=loaded.get(ix+'/'+iy);if(!t)return NaN;const u=Math.max(0,Math.min(t.size-1,Math.floor((a-ix)*t.size))),v=Math.max(0,Math.min(t.size-1,Math.floor((b-iy)*t.size)));return t.values[v*t.size+u];};
  const h=sample(x,y);if(!Number.isFinite(h))throw Error('Rilievo incompleto');
  return Array.from({length:72},(_,i)=>{const a=i*5*RAD;let top=0;for(let d=metres/SIZE;d<=RADIUS;d+=Math.max(metres/SIZE,Math.min(160,d*.08))){const q=sample(x+Math.sin(a)*d/metres,y-Math.cos(a)*d/metres);if(!Number.isFinite(q))throw Error('Rilievo incompleto');top=Math.max(top,Math.atan2(q-h-1,d)/RAD);}return top;});
 });
}
type SunState='sole'|'ombra'|'notte';
function state(point:Point,horizon:number[],time:Date):SunState{const p=solarPosition(time,point[1],point[0]);if(p.altitude<=0)return 'notte';const a=p.azimuth/5,i=Math.floor(a)%72,f=a-Math.floor(a),height=horizon[i]*(1-f)+horizon[(i+1)%72]*f;return p.altitude>height?'sole':'ombra';}
export function routeExposureAtTime(points:readonly Point[],hs:number[][],instant:Date):SunState[]{return points.map((point,i)=>state(point,hs[i],instant));}
export async function estimateExposure(points:readonly Point[],day:string,minutes:number,route:boolean){
 if(!points.length||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Dati geografici non disponibili');
 const key=points.map(p=>p.map(n=>n.toFixed(5)).join(',')).join(';');let pending=horizonCache.get(key);if(!pending){pending=horizons(points).catch(error=>{horizonCache.delete(key);throw error;});horizonCache.set(key,pending);if(horizonCache.size>24)horizonCache.delete(horizonCache.keys().next().value!);}const hs=await pending;
 if(route){const instant=romeDate(day,minutes);return routeExposureAtTime(points,hs,instant);}
 return Array.from({length:48},(_,i)=>state(points[0],hs[0],romeDate(day,i*30+15)));
}
