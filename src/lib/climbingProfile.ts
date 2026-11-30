/** Strict presentational helpers for the G1 climbing allowlist.
 * French-looking grades only: different systems are never silently converted.
 */
import type {CuratedClimbingRow} from './climbingCurated';
export type GradeBand='easy'|'intermediate'|'hard'|'elite';
export type GradeFilter=GradeBand|'all'|'unknown';
export const GRADE_BANDS:readonly {key:GradeBand;label:string;color:string}[]=[
  {key:'easy',label:'≤5c+',color:'#4fb77e'},
  {key:'intermediate',label:'6a–6c+',color:'#efb843'},
  {key:'hard',label:'7a–7c+',color:'#ef6849'},
  {key:'elite',label:'≥8a',color:'#b887ca'},
];
export function climbingGradeBand(row:Pick<CuratedClimbingRow,'gradeReported'|'gradeSystemReported'>):GradeBand|null{
  const text=(row.gradeReported||'').trim().toLowerCase().replace(/\s/g,'');
  // 5b, 6a+, 7c, 8a, 9b+, etc; exclude UI, YDS, mixed ranges and ungraded.
  const match=text.match(/^([3-9])([abc])?(\+)?$/);
  if(!match)return null;
  const scale=(row.gradeSystemReported||'').toLowerCase();
  if(scale&&!/(french|francese|sport|fontainebleau|uiaa.*fr)/.test(scale))
    return null;
  const major=Number(match[1]);
  return major<=5?'easy':major===6?'intermediate':major===7?'hard':'elite';
}
export function climbingGradeCounts(routes:CuratedClimbingRow[]){
  const groups={easy:0,intermediate:0,hard:0,elite:0};
  for(const route of routes){const key=climbingGradeBand(route);if(key)groups[key]++;}
  return groups;
}
export function gradeAudience(routes:CuratedClimbingRow[]):string{
  const c=climbingGradeCounts(routes);
  const total=Object.values(c).reduce((a,b)=>a+b,0);
  if(total<3)return 'I gradi censiti sono ancora insufficienti per definire il livello prevalente della falesia.';
  const winner=GRADE_BANDS.reduce((a,b)=>c[a.key]>=c[b.key]?a:b);
  const labels:Record<GradeBand,string>={
    easy:'prevalentemente a chi muove i primi passi e a chi cerca gradi accessibili',
    intermediate:'soprattutto ad arrampicatori di livello intermedio',
    hard:'soprattutto ad arrampicatori esperti',
    elite:'soprattutto ad arrampicatori molto esperti',
  };
  const proportion=c[winner.key]/total;
  return (proportion>=0.5?'La distribuzione delle vie con grado noto si rivolge ':'I gradi sono vari; la fascia più rappresentata si rivolge ')+
    labels[winner.key]+'. Valutazione indicativa, non un giudizio sulla sicurezza.';
}
export function cragAncestorId(row:CuratedClimbingRow,byId:Map<string,CuratedClimbingRow>):string|null{
  const seen=new Set<string>();
  let current:CuratedClimbingRow|undefined=row;
  while(current&&!seen.has(current.id)){
    if(current.kind==='site')return current.id;
    seen.add(current.id);current=current.parentId?byId.get(current.parentId):undefined;
  }
  return null;
}
export function isClimbingDescendant(row:CuratedClimbingRow,parentId:string,byId:Map<string,CuratedClimbingRow>):boolean{
  const seen=new Set<string>();let parent=row.parentId;
  while(parent&&!seen.has(parent)){
    if(parent===parentId)return true;
    seen.add(parent);parent=byId.get(parent)?.parentId||null;
  }
  return false;
}
export function gradeMatches(row:CuratedClimbingRow,filter:GradeFilter):boolean{
  const band=climbingGradeBand(row);
  return filter==='all'||(filter==='unknown'?band===null:band===filter);
}
export function meanClimbingLength(routes:CuratedClimbingRow[]):{mean:number;sample:number}|null{
  const known=routes.map(x=>x.lengthReportedM).filter((x):x is number=>typeof x==='number'&&Number.isFinite(x));
  return known.length?{mean:Math.round(known.reduce((a,b)=>a+b,0)/known.length),sample:known.length}:null;
}
export interface ClimbingSectorArea{
  slug:string;name:string;color:string;coordinates:number[][];
}
/** Graphic approximate enclosure of actual documented source route points.
 * Never create geometry from shared parent-site reference positions.
 * A buffer around the points is VISUALIZATION, not geographic evidence.
 */
export function climbingSectorEnvelope(
  slug:string,name:string,color:string,
  positions:readonly {lat:number;lon:number}[],
):ClimbingSectorArea|null{
  const valid=positions.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&p.lat>=35&&p.lat<=49&&p.lon>=5&&p.lon<=20);
  if(!valid.length)return null;
  const mid=valid.reduce((a,b)=>a+b.lat,0)/valid.length;
  const lonScale=111_320*Math.cos(mid*Math.PI/180),latScale=111_320;
  const origin=valid[0];
  const points:{x:number;y:number}[]=[];
  const radius=18;
  for(const p of valid){
    const x=(p.lon-origin.lon)*lonScale,y=(p.lat-origin.lat)*latScale;
    for(let i=0;i<16;i++){
      const angle=2*Math.PI*i/16;points.push({x:x+radius*Math.cos(angle),y:y+radius*Math.sin(angle)});
    }
  }
  const cross=(a:{x:number;y:number},b:{x:number;y:number},c:{x:number;y:number})=>
    (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const sorted=points.sort((a,b)=>a.x-b.x||a.y-b.y);
  const lower:typeof points=[],upper:typeof points=[];
  for(const p of sorted){while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
  for(const p of [...sorted].reverse()){while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
  const hull=lower.slice(0,-1).concat(upper.slice(0,-1));
  if(hull.length<3)return null;
  // One gentle Chaikin pass; radius buffers maintain separation from source pins.
  const smooth:typeof points=[];
  for(let i=0;i<hull.length;i++){
    const a=hull[i],b=hull[(i+1)%hull.length];
    smooth.push({x:.75*a.x+.25*b.x,y:.75*a.y+.25*b.y});
    smooth.push({x:.25*a.x+.75*b.x,y:.25*a.y+.75*b.y});
  }
  const coordinates=smooth.map(p=>[origin.lon+p.x/lonScale,origin.lat+p.y/latScale]);
  coordinates.push(coordinates[0]);
  return {slug,name,color,coordinates};
}
