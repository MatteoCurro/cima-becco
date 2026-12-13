import { haversineM } from './elevation';
import { nearestPointOnRoute } from './routes';

type Point=readonly [lng:number,lat:number,...other:unknown[]];
type Place={name:string;sourceId:string;publicLabel:'public-poi'|'general-area';witness:'reconciled'|'user-selected';role:'start'|'end'|'via'|'turnaround'|'area'};
type TitleGeometry={parts:ReadonlyArray<ReadonlyArray<Point>>;scope:'complete'|'partial';precisionM?:number};
export type TrailTitleEvidence={
  audience:'atlas'|'community';
  original?:{value:string;kind:'official'|'manual'|'imported'};
  geometry?:TitleGeometry;
  /** Optional independently documented shape. It can stop a proposal, never create one. */
  documentedShape?:{value:'line'|'loop'|'return';sourceId:string};
  /** Caller passes only final, privacy-trimmed geometry for a Community suggestion. */
  shareableGeometry?:boolean;
  places?:ReadonlyArray<Place>;
  ref?:string;
};
type Shape='line'|'loop'|'return'|'uncertain';
const generic=/^(?:sentiero(?:\s+(?:cai|sat|si))?(?:\s+[\w\-/]+)?|(?:percorso|traccia|route|track|untitled)(?:\s+[\d\s:/.-]+)?|hiking route|\d+[a-z]?)$/iu;
const normalize=(v:string)=>v.trim().replace(/\s+/gu,' ').normalize('NFC');
const folded=(v:string)=>normalize(v).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('it-IT');
const distance=(a:Point,b:Point)=>haversineM(a[0],a[1],b[0],b[1]);
const pointOK=(p:Point)=>Array.isArray(p)&&Number.isFinite(p[0])&&Math.abs(p[0])<=180&&Number.isFinite(p[1])&&Math.abs(p[1])<=85;
const simpleRef=(ref:string|undefined)=>ref&&/^[a-z0-9][a-z0-9 /.-]{0,20}$/i.test(ref)&&/\d/.test(ref)?ref.toUpperCase():null;

export function trailTitleShape(geometry:TitleGeometry|undefined):Shape {
  if(!geometry||geometry.scope!=='complete'||geometry.parts.length!==1||
    (geometry.precisionM!==undefined&&(!Number.isFinite(geometry.precisionM)||geometry.precisionM<0||geometry.precisionM>20)))return 'uncertain';
  const p=geometry.parts[0];
  if(p.length<3||p.length>30_000||!p.every(pointOK))return 'uncertain';
  const lengths=[0];
  for(let i=1;i<p.length;i++){
    const step=distance(p[i-1],p[i]);
    if(step>250||Math.abs(p[i][0]-p[i-1][0])>180)return 'uncertain'; // No apparently connected titles across a substantial unknown gap.
    lengths.push(lengths[i-1]+step);
  }
  const total=lengths.at(-1)!;
  if(total<500)return 'uncertain';
  const closure=distance(p[0],p.at(-1)!);
  if(closure>=70)return 'line';
  if(closure>35)return 'uncertain';
  const count=80; let j=0;
  const samples:Point[]=[];
  for(let i=0;i<=count;i++){
    const at=i/count*total;
    while(j<p.length-2&&lengths[j+1]<at)j++;
    const a=p[j],b=p[j+1],step=lengths[j+1]-lengths[j];
    const f=step>0?(at-lengths[j])/step:0;
    samples.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]);
  }
  // Match the second half against any point of the first half, excluding
  // the unavoidable joins at the middle and at the common start/end.
  const second=samples.slice(43,78);
  const radius=Math.min(32,Math.max(20,total/160+8));
  const first={coordinates:samples.slice(0,41)};
  const spatialOverlap=second.filter(point=>nearestPointOnRoute(first,point[0],point[1]).distanceM<=radius).length/second.length;
  const mirroredOverlap=second.filter((point,i)=>distance(point,samples[count-(43+i)])<=radius).length/second.length;
  if(spatialOverlap>=.75&&mirroredOverlap>=.55)return 'return';
  if(spatialOverlap<=.20)return 'loop';
  return 'uncertain';
}

export function suggestTrailTitle(evidence:TrailTitleEvidence) {
  const {audience,original}=evidence;
  const title=original?normalize(original.value):'';
  const fallback=audience==='community'?'Traccia escursionistica':'Tratto di rete escursionistica';
  const usable=audience==='atlas'||evidence.shareableGeometry===true;
  // This helper never derives a public toponym from coordinates or a raw address.
  const places=usable?(evidence.places??[]).flatMap(place=>{
    if(!['general-area','public-poi'].includes(place.publicLabel)||!place.sourceId.trim())return [];
    if(audience==='atlas'&&place.witness!=='reconciled')return [];
    if(audience==='community'&&(place.publicLabel==='public-poi'?place.witness!=='user-selected':
      !['reconciled','user-selected'].includes(place.witness)))return [];
    const name=normalize(place.name);
    if(!name||name.length>90||/[\u0000-\u001f@]|^[-+]?\d+[.,]\d+\s*[,; ]/u.test(name))return [];
    return [{...place,name}];
  }):[];
  const byRole=(role:Place['role'])=>{
    const candidates=places.filter(p=>p.role===role);
    const ids=new Set(candidates.map(p=>p.sourceId));
    return ids.size===1&&new Set(candidates.map(p=>folded(p.name))).size===1?candidates[0]?.name:undefined;
  };
  const names=[byRole('start'),byRole('end'),byRole('via'),byRole('turnaround'),byRole('area')];
  const ref=audience==='atlas'?simpleRef(evidence.ref):null;
  const aliases=[...new Map([...names,ref].filter((s):s is string=>Boolean(s)).map(s=>[folded(s),s])).values()];
  if(title&&(original?.kind==='manual'||original?.kind==='official'||!generic.test(title)))return {title:original!.value,kind:'preserved' as const,aliases};
  const inferred=usable?trailTitleShape(evidence.geometry):'uncertain';
  const declared=audience==='atlas'&&evidence.documentedShape?.sourceId.trim()?evidence.documentedShape.value:undefined;
  const shape=declared&&declared!==inferred?'uncertain':inferred;
  const [start,end,via,turnaround,area]=names;
  const distinct=(a:string,b:string)=>folded(a)!==folded(b);
  // Only accept the trusted role supplied by the catalogue or a user-selected
  // public/general toponym. A nearby unnamed geometry endpoint is insufficient.
  if(start&&shape==='line'&&end&&distinct(start,end))return {title:'Da '+start+' a '+end,kind:'linear' as const,aliases};
  if(start&&shape==='loop')return {title:'Anello da '+start+(via&&distinct(start,via)?' via '+via:''),kind:'loop' as const,aliases};
  if(start&&shape==='return'&&turnaround&&distinct(start,turnaround))
    return {title:'Da '+start+' a '+turnaround+', andata e ritorno',kind:'return' as const,aliases};
  return {title:(ref?'Sentiero '+ref:fallback)+(area?' in zona '+area:''),kind:'neutral' as const,aliases};
}
