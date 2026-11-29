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
export async function loadFerrataOsmSourceLines():Promise<FerrataOsmSourceLine[]>{
  const response=await fetch(import.meta.env.BASE_URL+SOURCE_FILE);
  if(!response.ok)throw new Error('OSM source-only map asset is missing');
  return parseFerrataOsmSource(await response.json());
}
