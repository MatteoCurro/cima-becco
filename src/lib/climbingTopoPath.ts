/** Cima Becco draft encoder for the documented OSM wikimedia_commons:path tag.
 * The underlying tagging syntax is shared OpenStreetMap data:
 * https://wiki.openstreetmap.org/wiki/Key:wikimedia_commons:path
 * No upstream GPL source code is bundled here.
 */
import type {TopoPoint,TopoMarker} from './climbingPhotoTopos';
const markers = new Set<TopoMarker>([null,'A','B','P','S','U']);
const round=(n:number)=>Number(n.toFixed(5)).toString();
export function encodeTopoPath(points:readonly TopoPoint[]):string {
  if(points.length<2||points.length>160)throw Error('La via richiede da 2 a 160 punti');
  const unique=new Set<string>();
  const segments=points.map((p,i)=>{
    if(![p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
      !markers.has(p.marker))throw Error('Punto topo non valido');
    const xy=round(p.x)+','+round(p.y);
    unique.add(xy);
    return xy+(p.marker??'')+(p.dottedNext&&i<points.length-1?':':'');
  });
  if(unique.size<2)throw Error('La via richiede due posizioni differenti');
  return segments.join('|');
}
/** Parse only the OSM syntax we can safely roundtrip, including dotted spans. */
export function decodeTopoPath(raw:string):TopoPoint[] {
  if(raw.length>16000)return [];
  const items=raw.split('|');
  if(items.length<2||items.length>160)return [];
  const points:TopoPoint[]=[];
  for(const item of items){
    const found=/^((?:0(?:\.\d+)?|1(?:\.0+)?)),((?:0(?:\.\d+)?|1(?:\.0+)?))([ABPSU]?)(:?)$/.exec(item);
    if(!found)return [];
    points.push({x:Number(found[1]),y:Number(found[2]),
      marker:(found[3]||null) as TopoMarker,dottedNext:Boolean(found[4])});
  }
  if(new Set(points.map(p=>p.x+','+p.y)).size<2)return [];
  points[points.length-1].dottedNext=false;
  return points;
}
