import { haversineM } from './elevation';
import { DATA_BASE } from './venues';
import { matchTrailSearchArea, TRAIL_SEARCH_PILOT_MAX_RADIUS_M, type TrailSearchCenter, type TrailSearchPoint } from './trailAreaSearch';

const DEGREES=.125;
const ROOT=DATA_BASE+'/trail-search-pilot-v1/';
type Part=TrailSearchPoint[];
const PAT_ROLE='provincial_named_ferrata_alignment' as const;
type Row=[key:string,slug:string,title:string,discipline:'trail'|'ferrata',parts:Part[],role?:typeof PAT_ROLE];
export type TrailStageStart={slug:string;label:string;code:string;source:string;lng:number;lat:number};
type Manifest={version:1;dataset:'italy-legacy-pilot-not-complete';degrees:number;cells:Record<string,string|null>;starts?:TrailStageStart[]};
function isStageStart(value:unknown):value is TrailStageStart {
  if(!value||typeof value!=='object')return false;
  const s=value as Record<string,unknown>;
  return typeof s.slug==='string' && /^tappa-si-[a-z][0-9]{2}[a-z]?$/.test(s.slug) &&
    typeof s.code==='string' && /^SI [A-Z][0-9]{2}[A-Z]?$/.test(s.code) &&
    typeof s.label==='string' && s.label.length>0 && s.label.length<=160 &&
    s.source==='https://sentieroitalia.cai.it/track/'+s.slug.slice(6)+'/' &&
    typeof s.lng==='number' && s.lng>=5 && s.lng<=20 && typeof s.lat==='number' && s.lat>=35 && s.lat<=48;
}
export function trailStageHref(stage:TrailStageStart){
  return import.meta.env.BASE_URL+'trekking/sentiero-italia/'+encodeURIComponent(stage.slug)+'/';
}
export type TrailSearchPilotCandidate={key:string;slug:string;title:string;discipline:'trail'|'ferrata';parts:Part[];role?:typeof PAT_ROLE;networkSource?:'abruzzo-g0'};

export function pilotCellKeys({lng,lat}:TrailSearchCenter,radiusM=TRAIL_SEARCH_PILOT_MAX_RADIUS_M):string[] {
  if(!Number.isFinite(lng)||!Number.isFinite(lat)||lng<5||lng>20||lat<35||lat>48||!Number.isFinite(radiusM)||radiusM<=0||radiusM>TRAIL_SEARCH_PILOT_MAX_RADIUS_M) return [];
  // Slightly wider than the exact distance predicate and widest at the north edge.
  const dy=.0451*radiusM/TRAIL_SEARCH_PILOT_MAX_RADIUS_M;
  const dx=dy/Math.cos((lat+dy)*Math.PI/180);
  const keys=[];
  for(let x=Math.floor((lng-dx)/DEGREES);x<=Math.floor((lng+dx)/DEGREES);x++)
    for(let y=Math.floor((lat-dy)/DEGREES);y<=Math.floor((lat+dy)/DEGREES);y++) keys.push(x+':'+y);
  return keys;
}
export function pilotResultHref(row:TrailSearchPilotCandidate){
  return row.role===PAT_ROLE ? import.meta.env.BASE_URL+'ferrate/'+encodeURIComponent(row.slug)+'/' : null;
}
function readManifest(value:unknown):Manifest{
  const v=value as Partial<Manifest>|null;
  if(!v||v.version!==1||v.degrees!==DEGREES||v.dataset!=='italy-legacy-pilot-not-complete'||
    !v.cells||typeof v.cells!=='object'||Array.isArray(v.cells)) throw new Error('Indice pilota non disponibile');
  if(v.starts!==undefined && (!Array.isArray(v.starts)||!v.starts.every(isStageStart)||
      new Set(v.starts.map(s=>s.slug)).size!==v.starts.length)) throw new Error('Partenze pilota non valide');
  return v as Manifest;
}
function isRow(value:unknown):value is Row {
  return Array.isArray(value)&&(value.length===5||(value.length===6&&
    value[5]===PAT_ROLE&&value[0]==='cb-ferrata-0014'&&value[1]==='colodri-colt'&&value[3]==='ferrata'))&&typeof value[0]==='string'&&
    typeof value[1]==='string'&&typeof value[2]==='string'&&['trail','ferrata'].includes(value[3])&&
    Array.isArray(value[4])&&value[4].length>0&&value[4].every(p=>Array.isArray(p)&&p.length>=2&&
      p.every(point=>Array.isArray(point)&&point.length===2&&Number.isFinite(point[0])&&Number.isFinite(point[1])));
}
/** One manifest and only cells intersecting the search envelope. No full-tile or country-wide fallback. */
export async function searchTrailPilot(center:TrailSearchCenter,signal:AbortSignal,fetcher:typeof fetch=fetch,radiusM=TRAIL_SEARCH_PILOT_MAX_RADIUS_M){
  if(radiusM>TRAIL_SEARCH_PILOT_MAX_RADIUS_M)return {coverage:'zoom-in' as const,results:[] as TrailSearchPilotCandidate[],starts:[] as TrailStageStart[]};
  const wanted=pilotCellKeys(center,radiusM);
  if(!wanted.length) return {coverage:'outside-pilot' as const,results:[] as TrailSearchPilotCandidate[],starts:[] as TrailStageStart[]};
  const get=async (name:string)=>{
    const response=await fetcher(ROOT+name,{signal});
    if(!response.ok)throw new Error('Indice pilota: HTTP '+response.status);
    return response.json() as Promise<unknown>;
  };
  const manifest=readManifest(await get('manifest.json'));
  let indexed=0;
  const wantedFiles=wanted.flatMap(key=>{
    if(!Object.hasOwn(manifest.cells,key))return [];
    indexed++;
    const name=manifest.cells[key];
    if(name===null)return [];
    const keyPart=key.replace(':','_');
    if(typeof name!=='string'||!name.startsWith('cell-'+keyPart+'-')||!/^cell-\d+_\d+-[a-f0-9]{12}\.json$/.test(name))
      throw new Error('Cella pilota non valida');
    return [name];
  });
  const result=new Map<string,TrailSearchPilotCandidate>();
  for(const rows of await Promise.all(wantedFiles.map(get))){
    if(!Array.isArray(rows)||!rows.every(isRow))throw new Error('Geometrie pilota non valide');
    for(const [key,slug,title,discipline,parts,role] of rows){
      const current=result.get(key);
      if(current)current.parts.push(...parts);
      else result.set(key,{key,slug,title,discipline,parts:[...parts],...(role?{role}:{})});
    }
  }
  signal.throwIfAborted();
  const results=[...result.values()].filter(item=>matchTrailSearchArea(center,{kind:'network',parts:item.parts},radiusM)==='network');
  // No archived endpoint becomes a verified start; equality is only geometric.
  const coverage=indexed===0?'outside-pilot':indexed<wanted.length?'partial-pilot':'pilot-cells';
  const starts=(manifest.starts??[]).map(start=>({start,metres:haversineM(center.lng,center.lat,start.lng,start.lat)}))
    .filter(({metres})=>metres<=radiusM).sort((a,b)=>a.metres-b.metres).map(({start})=>start);
  return {coverage,results,starts};
}
