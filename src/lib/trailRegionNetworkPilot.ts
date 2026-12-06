import { DATA_BASE } from './venues';
import { matchTrailSearchArea, type TrailSearchPoint, type TrailSearchSelection } from './trailAreaSearch';
import { pilotCellKeys, type TrailSearchPilotCandidate } from './trailSearchPilot';

const ROOT=DATA_BASE+'/trail-region-network-g0-dev/';
const DEGREES=.125;
type Row=[number,number[],TrailSearchPoint[][]];
type Entry={scope:'interior'|'boundary';file:string|null};

export function abruzzoPilotCells(center:TrailSearchSelection){
  // Deliberately coarse envelope for the regional pack, not a coverage claim.
  return pilotCellKeys(center,center.radiusM).filter(key=>{
    const [x,y]=key.split(':').map(Number);
    return x>=104&&x<=118&&y>=333&&y<=343;
  });
}
function readCells(value:unknown){
  if(!value||typeof value!=='object')throw new Error('Pacchetto Abruzzo non valido');
  const v=value as Record<string,unknown>;
  if(v.version!==1||v.dataset!=='osm-region-network-g0'||v.regionCode!==13||
    v.degrees!==DEGREES||v.quality!=='G0'||v.isPublished!==false||v.startAccessVerified!==false||v.licence!=='ODbL-1.0'||
    !v.cells||typeof v.cells!=='object'||Array.isArray(v.cells))throw new Error('Pacchetto Abruzzo non valido');
  return v.cells as Record<string,unknown>;
}
function isEntry(value:unknown,key:string):value is Entry {
  if(!value||typeof value!=='object')return false;
  const {scope,file}=value as Entry;
  return (scope==='interior'||scope==='boundary')&&(file===null||
    typeof file==='string'&&file.startsWith('network-'+key.replace(':','_')+'-')&&/^network-\d+_\d+-[a-f0-9]{12}\.json$/.test(file));
}
function isId(id:unknown){return typeof id==='number'&&Number.isSafeInteger(id)&&id>0}
function isRow(value:unknown):value is Row {
  return Array.isArray(value)&&value.length===3&&isId(value[0])&&Array.isArray(value[1])&&value[1].length>0&&value[1].every(isId)&&
    Array.isArray(value[2])&&value[2].length>0&&value[2].every(p=>Array.isArray(p)&&p.length>=2&&
      p.every(point=>Array.isArray(point)&&point.length===2&&Number.isFinite(point[0])&&point[0]>=5&&point[0]<=20&&
        Number.isFinite(point[1])&&point[1]>=35&&point[1]<=48));
}
export type RegionalNetworkResult={coverage:'outside'|'partial'|'complete';results:TrailSearchPilotCandidate[]};
export async function searchAbruzzoNetwork(center:TrailSearchSelection,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<RegionalNetworkResult>{
  const keys=abruzzoPilotCells(center);
  if(!keys.length)return {coverage:'outside',results:[]};
  const get=async (name:string)=>{
    const response=await fetcher(ROOT+name,{signal});
    if(!response.ok)throw new Error('Rete Abruzzo: HTTP '+response.status);
    return response.json() as Promise<unknown>;
  };
  const manifest=readCells(await get('manifest.json'));
  let indexed=0,boundary=false;
  const files=keys.flatMap(key=>{
    if(!Object.hasOwn(manifest,key))return [];
    const entry=manifest[key];
    if(!isEntry(entry,key))throw new Error('Cella Abruzzo non valida');
    indexed++;
    boundary ||= entry.scope==='boundary';
    return entry.file===null?[]:[entry.file];
  });
  const grouped=new Map<number,TrailSearchPoint[][]>();
  for(const rows of await Promise.all(files.map(get))){
    if(!Array.isArray(rows)||!rows.every(isRow))throw new Error('Geometrie Abruzzo non valide');
    for(const [way,,parts] of rows){
      const intersecting=parts.filter(part=>matchTrailSearchArea(center,{kind:'network',parts:[part]},center.radiusM)==='network');
      if(!intersecting.length)continue;
      const previous=grouped.get(way);
      if(previous)previous.push(...intersecting);
      else grouped.set(way,intersecting);
    }
  }
  signal.throwIfAborted();
  const results:TrailSearchPilotCandidate[]=[...grouped].sort(([a],[b])=>a-b).map(([way,parts],i)=>({
    key:'abruzzo-g0-'+way,slug:'',title:'Tratto escursionistico '+(i+1),discipline:'trail',
    networkSource:'abruzzo-g0',parts:[...new Map(parts.map(part=>[JSON.stringify(part),part])).values()],
  }));
  return {coverage:indexed===0?'outside':boundary||indexed<pilotCellKeys(center,center.radiusM).length?'partial':'complete',results};
}
