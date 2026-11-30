/** Reference lookup data from OpenBeta/sandbag MIT, pinned in vendor/sandbag.
 * All conversions are indicative UI data; source facts must NEVER be rewritten.
 */
import ropeData from '../vendor/sandbag/routes.json';
import boulderData from '../vendor/sandbag/boulder.json';
export type ClimbingGradeScale='french'|'uiaa'|'yds'|'ewbank'|'font'|'vscale';
export type ClimbingGradeDiscipline='rope'|'boulder'|'other';
export type ClimbingGradeBand='beginner'|'intermediate'|'advanced'|'expert';
export type ClimbingGradeInput={grade:string|null|undefined;scale:string|null|undefined;
  discipline?:ClimbingGradeDiscipline|null};
export type ClimbingGradeResult=
 |{status:'valid';sourceGrade:string;scale:ClimbingGradeScale;discipline:'rope'|'boulder';
   minScore:number;maxScore:number;band:ClimbingGradeBand}
 |{status:'missing'|'ambiguous'|'unsupported';sourceGrade:string;reason:string};
export type ClimbingGradeDisplay={label:string;original:string;converted:boolean;indicative:boolean;
  sourceScale:ClimbingGradeScale|null;reason?:string};
type RopeRow={score:number;french:string;uiaa:string;yds:string;ewbank:string};
type BoulderRow={score:number;font:string;v:string};
const ropes:readonly RopeRow[]=ropeData;
const boulders:readonly BoulderRow[]=boulderData;
export const CLIMBING_GRADE_SCALES:readonly ClimbingGradeScale[]=
 ['french','uiaa','yds','ewbank','font','vscale'];
const INFO:Record<ClimbingGradeScale,{label:string;group:'rope'|'boulder'}>={
 french:{label:'Francese',group:'rope'},uiaa:{label:'UIAA',group:'rope'},
 yds:{label:'YDS',group:'rope'},ewbank:{label:'Ewbank',group:'rope'},
 font:{label:'Fontainebleau',group:'boulder'},vscale:{label:'V-scale',group:'boulder'}};
export const climbingGradeScaleLabel=(scale:ClimbingGradeScale):string=>INFO[scale].label;
export const climbingGradeGroup=(scale:ClimbingGradeScale):'rope'|'boulder'=>INFO[scale].group;
const ALIASES:Record<string,ClimbingGradeScale>={
 french:'french',fr:'french',francese:'french',frenchsport:'french',sportfrench:'french',
 uiaa:'uiaa',uiaagrade:'uiaa',uiaascale:'uiaa',
 yds:'yds',yosemitedecimalsystem:'yds',yosemite:'yds',
 ewbank:'ewbank',australian:'ewbank',australiana:'ewbank',
 font:'font',fontainebleau:'font',boulderfont:'font',
 v:'vscale',vscale:'vscale',hueco:'vscale'};
export function normalizeClimbingGradeScale(raw:string|null|undefined):ClimbingGradeScale|null{
 if(!raw?.trim())return null;
 const key=raw.toLowerCase().trim().normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[\s._–-]+/g,'');
 return ALIASES[key]??null;
}
const tables={} as Record<ClimbingGradeScale,ReadonlyMap<string,readonly [number,number]>>;
const names={} as Record<ClimbingGradeScale,readonly string[]>;
for(const scale of CLIMBING_GRADE_SCALES){
 const values=scale==='font'||scale==='vscale'
  ?boulders.map(r=>({name:scale==='font'?r.font:r.v,score:r.score}))
  :ropes.map(r=>({name:r[scale],score:r.score}));
 const map=new Map<string,[number,number]>();
 const opts:string[]=[];
 for(const item of values){
  const key=item.name?.toLowerCase();if(!key)continue;
  const prior=map.get(key);
  if(prior)prior[1]=item.score;
  else{map.set(key,[item.score,item.score]);opts.push(item.name);}
 }
 tables[scale]=map;names[scale]=opts;
}
export function climbingGradeOptions(scale:ClimbingGradeScale):readonly string[]{return names[scale];}
const VALID:Record<ClimbingGradeScale,RegExp>={
 french:/^[1-9][abc]\+?$/i,font:/^[1-9][abc]\+?$/i,
 uiaa:/^(?:[1-9]|1[0-2])[+-]?$/,
 yds:/^5\.(?:[0-9]|1[0-6])(?:[abcd]|[+-])?$/i,
 ewbank:/^(?:[1-9]|[1-3][0-9]|40)$/,
 vscale:/^(?:VB[+-]?|V(?:[0-9]|1[0-9]|20)[+-]?)$/i};
function score(raw:string,scale:ClimbingGradeScale):readonly [number,number]|null{
 const token=raw.trim().toLowerCase();
 return VALID[scale].test(token)?tables[scale].get(token)??null:null;
}
export function parseClimbingGrade(input:ClimbingGradeInput):ClimbingGradeResult{
 const sourceGrade=typeof input.grade==='string'?input.grade.trim():'';
 if(!sourceGrade||/^(?:n\/a|nd|n\.d\.|non censito|non disponibile|0|-)$/i.test(sourceGrade))
  return {status:'missing',sourceGrade,reason:'Grado non documentato'};
 const scale=normalizeClimbingGradeScale(input.scale);
 if(!scale)return {status:input.scale?.trim()?'unsupported':'ambiguous',sourceGrade,
  reason:input.scale?.trim()?'Scala non supportata':'Scala non dichiarata'};
 const discipline=climbingGradeGroup(scale);
 if(input.discipline&&input.discipline!=='other'&&input.discipline!==discipline)
  return {status:'unsupported',sourceGrade,reason:'Disciplina incompatibile con la scala'};
 const parts=sourceGrade.split('/').map(x=>x.trim());
 if(parts.length<1||parts.length>2||parts.some(x=>!x))return {
  status:'unsupported',sourceGrade,reason:'Intervallo non supportato'};
 if(parts.length===2&&scale==='yds'&&/^[abcd]$/i.test(parts[1])){
  const prefix=parts[0].match(/^(5\.\d{1,2})[abcd]$/i)?.[1];
  if(prefix)parts[1]=prefix+parts[1];
 }
 const scores=parts.map(x=>score(x,scale));
 if(scores.some(x=>x===null))return {
  status:'unsupported',sourceGrade,reason:'Grado non riconosciuto nella scala'};
 if(parts.length===2&&scores[0]![0]>scores[1]![1])return {
  status:'ambiguous',sourceGrade,reason:'Intervallo invertito'};
 const minScore=Math.min(...scores.map(x=>x![0]));
 const maxScore=Math.max(...scores.map(x=>x![1]));
 const mid=(minScore+maxScore)/2;
 const [intermediate,advanced,expert]=discipline==='rope'?[54,67.5,82.5]:[50,60,72];
 const band:ClimbingGradeBand=mid>=expert?'expert':mid>=advanced?'advanced':
  mid>=intermediate?'intermediate':'beginner';
 return {status:'valid',sourceGrade,scale,discipline,minScore,maxScore,band};
}
export function comparableClimbingGrade(input:ClimbingGradeInput):number|null{
 const parsed=parseClimbingGrade(input);
 return parsed.status==='valid'?(parsed.minScore+parsed.maxScore)/2:null;
}
export function compareClimbingGrades(a:ClimbingGradeInput,b:ClimbingGradeInput):number|null{
 const p=parseClimbingGrade(a),q=parseClimbingGrade(b);
 return p.status==='valid'&&q.status==='valid'&&p.discipline===q.discipline
  ?(p.minScore+p.maxScore-q.minScore-q.maxScore)/2:null;
}
export function displayClimbingGrade(input:ClimbingGradeInput,
 targetScale:ClimbingGradeScale|null):ClimbingGradeDisplay{
 const parsed=parseClimbingGrade(input);
 const original=typeof input.grade==='string'?input.grade.trim():'';
 if(parsed.status!=='valid')return {label:original||'N.D.',original,converted:false,
  indicative:false,sourceScale:normalizeClimbingGradeScale(input.scale),reason:parsed.reason};
 const plain={label:original,original,converted:false,indicative:false,sourceScale:parsed.scale};
 if(!targetScale||targetScale===parsed.scale)return plain;
 if(climbingGradeGroup(targetScale)!==parsed.discipline)return {...plain,
  reason:'Conversione fra discipline diverse non consentita'};
 const labels=(parsed.discipline==='rope'?ropes:boulders)
  .filter(row=>row.score>=parsed.minScore&&row.score<=parsed.maxScore)
  .map(row=>targetScale==='vscale'?(row as BoulderRow).v:
   targetScale==='font'?(row as BoulderRow).font:
    (row as RopeRow)[targetScale as 'french'|'uiaa'|'yds'|'ewbank']);
 const unique=[...new Set(labels.filter(Boolean))];
 if(!unique.length)return {...plain,reason:'Conversione non disponibile'};
 const label=unique.length===1?unique[0]:
  unique.length===2?unique.join('/'):unique[0]+'–'+unique[unique.length-1];
 return {label,original,converted:true,indicative:true,sourceScale:parsed.scale};
}
