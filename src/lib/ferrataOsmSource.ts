/** Read-only Geofabrik ferrata-way overlay G0. This is NOT a ferrata catalogue or router. */
import type { NaturalSourceLine } from '../components/AlpineAtlasMap';
const SNAPSHOT_WAYS=1243;
const SOURCE_FILE='data/atlas/ferrata-osm-geofabrik-italy-source-g0-v1.geojson';
export interface FerrataOsmSourceLine extends NaturalSourceLine{
  slug:string;
  name:string;
  coordinates:number[][];
}
export function parseFerrataOsmSource(payload:unknown):FerrataOsmSourceLine[]{
  if(!payload||typeof payload!=='object')throw new Error('Invalid Geofabrik source payload');
  const data=payload as {type?:string;features?:unknown[]};
  if(data.type!=='FeatureCollection'||!Array.isArray(data.features)||
     data.features.length!==SNAPSHOT_WAYS)throw new Error('Incomplete ferrata OSM source census');
  const seen=new Set<string>();
  return data.features.map(value=>{
    if(!value||typeof value!=='object')throw new Error('Invalid source feature');
    const feature=value as {
      type?:string;properties?:{sourceId?:string;nameOriginal?:string|null;
        qualityGate?:string;sourceOnly?:boolean;routingAllowed?:boolean};
      geometry?:{type?:string;coordinates?:number[][]}};
    const id=feature.properties?.sourceId;
    const coordinates=feature.geometry?.coordinates;
    if(feature.type!=='Feature'||!id||!/^[a-z]+:way:[1-9][0-9]*$/.test(id)||
       !id.startsWith('osm:way:')||seen.has(id)||
       feature.properties?.qualityGate!=='G0'||
       feature.properties?.sourceOnly!==true||
       feature.properties?.routingAllowed!==false||
       feature.geometry?.type!=='LineString'||!Array.isArray(coordinates)||
       coordinates.length<2||coordinates.length>20000||
       !coordinates.every(point=>Array.isArray(point)&&point.length===2&&
         Number.isFinite(point[0])&&Number.isFinite(point[1])&&
         point[0]>=5&&point[0]<=20&&point[1]>=35&&point[1]<=49))
      throw new Error('Unsafe or malformed ferrata OSM source geometry');
    seen.add(id);
    return {slug:id,name:feature.properties?.nameOriginal?.trim()||'Tratto OSM '+id.split(':').at(-1),
            coordinates};
  });
}
let cachedLines:Promise<FerrataOsmSourceLine[]>|null=null;
export function loadFerrataOsmSourceLines():Promise<FerrataOsmSourceLine[]>{
  if(!cachedLines)cachedLines=fetch(import.meta.env.BASE_URL+SOURCE_FILE)
    .then(response=>{
      if(!response.ok)throw new Error('OSM source-only map asset is missing');
      return response.json();
    })
    .then(parseFerrataOsmSource)
    .catch(error=>{cachedLines=null;throw error;});
  return cachedLines;
}

/** Select only existing physical OSM line segments near a reference.
 * The result is a geographical overlay, not a verified ferrata route.
 */
export function nearbyFerrataSourceLines(
  lines:readonly FerrataOsmSourceLine[],
  center:{lat:number;lng:number},
  radiusM=1500,
  maxLines=18,
):FerrataOsmSourceLine[]{
  if(!Number.isFinite(center.lat)||!Number.isFinite(center.lng)||radiusM<=0||maxLines<1)return [];
  const scaleX=111195*Math.cos(center.lat*Math.PI/180);
  const scaleY=111195;
  const result:Array<{line:FerrataOsmSourceLine;distance:number}>=[];
  for(const line of lines){
    let nearest=Infinity;
    for(let i=1;i<line.coordinates.length;i++){
      const a=line.coordinates[i-1],b=line.coordinates[i];
      const ax=(a[0]-center.lng)*scaleX,ay=(a[1]-center.lat)*scaleY;
      const bx=(b[0]-center.lng)*scaleX,by=(b[1]-center.lat)*scaleY;
      const dx=bx-ax,dy=by-ay,denom=dx*dx+dy*dy;
      const t=denom?Math.max(0,Math.min(1,(-ax*dx-ay*dy)/denom)):0;
      const distance=Math.hypot(ax+t*dx,ay+t*dy);
      if(distance<nearest)nearest=distance;
      if(nearest<=0.01)break;
    }
    if(nearest<=radiusM)result.push({line,distance:nearest});
  }
  result.sort((a,b)=>a.distance-b.distance||a.line.slug.localeCompare(b.line.slug));
  return result.slice(0,maxLines).map(x=>x.line);
}
