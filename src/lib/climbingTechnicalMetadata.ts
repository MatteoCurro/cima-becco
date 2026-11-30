/** All-Italy OSM climbing technical metadata, with source-specific and null-safe semantics.
 * Never infer a wall height from route length, quickdraws from bolts, or
 * physical safety from an OSM tag. Bibbia §§14-18, 30-32.
 */
import type {ClimbingOsmInventoryRecord} from './climbingRichSources';
import {compareClimbingGrades} from './climbingGradeAdapter';

type Source = Pick<ClimbingOsmInventoryRecord,
  'sourceKind'|'originalSourceTags'|'lengthMinReportedM'|'lengthMaxReportedM'|
  'gradeReported'|'gradeSystemReported'|'sourceMaterialsReported'|
  'sourceClimbingTypesReported'|'sourceInclinationsReported'|
  'sourceFamilyFriendlyReported'|'sourceRoutesWithPhotoReported'|
  'sourceHasImagesReported'|'sourceGeometryLineCoordinates'>;
export interface ClimbingTechnicalFact {label:string;value:string;note?:string}
export interface ClimbingGradeGroup {scale:string;grade:string;count:number}
export interface ClimbingCragSummary {
  routesCensused:number;
  routesGraded:number;
  routesWithoutGrade:number;
  shortestCensusedRouteM:number|null;
  longestCensusedRouteM:number|null;
  gradeGroups:ClimbingGradeGroup[];
}
const missing='Non censito';
const fmt=(n:number)=>n.toLocaleString('it-IT',{maximumFractionDigits:1});
const safe=(value:unknown):string|null=>
  typeof value==='string'&&value.trim()&&value.length<=220?value.trim():null;
export const sourceTag=(r:Source,...keys:string[]):string|null=>{
  for(const key of keys){const value=safe(r.originalSourceTags?.[key]);if(value)return value}
  return null;
};
const metres=(raw:string|null):number|null=>{
  if(raw===null)return null;
  const m=raw.match(/^\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:m|metres?|meters?)?\s*$/i);
  if(!m)return null;
  const n=Number(m[1].replace(',','.'));
  return Number.isFinite(n)&&n>0&&n<=3000?n:null;
};
const level=(raw:string|null):number|null=>{
  if(raw===null)return null;
  const m=raw.match(/^\s*(-?\d{1,4}(?:[.,]\d{1,2})?)\s*(?:m|metres?|meters?)?\s*$/i);
  if(!m)return null;
  const n=Number(m[1].replace(',','.'));
  return Number.isFinite(n)&&n>=-100&&n<=5000?n:null;
};
export const sourceWallHeightM=(r:Source)=>metres(sourceTag(r,'climbing:height','height'));
export const sourceBaseElevationM=(r:Source)=>level(sourceTag(r,'ele'));
export const sourceBoltsCount=(r:Source):number|null=>{
  const raw=sourceTag(r,'climbing:bolts');
  return raw!==null&&/^[1-9]\d{0,2}$/.test(raw)&&Number(raw)<=300?Number(raw):null;
};
export const sourcePitchesCount=(r:Source):number|null=>{
  const raw=sourceTag(r,'climbing:pitches');
  return raw!==null&&/^[1-9]\d{0,1}$/.test(raw)&&Number(raw)<=60?Number(raw):null;
};
export const sourceRock=(r:Source)=>sourceTag(r,'climbing:rock','rock')||
  r.sourceMaterialsReported?.join(' · ')||null;
export const sourceOrientation=(r:Source)=>sourceTag(r,'climbing:orientation');
const fact=(label:string,value:string|null,note?:string):ClimbingTechnicalFact=>
  ({label,value:value??missing,...(note?{note}:{})});
export const sourceRouteLength=(r:Source):string=>{
  const min=r.lengthMinReportedM,max=r.lengthMaxReportedM;
  if(min!=null&&max!=null&&min!==max)return fmt(min)+'–'+fmt(max)+' m';
  if(min!=null||max!=null)return fmt(min??max!)+' m';
  return missing;
};
const flag=(r:Source,key:string):string|null=>{
  const v=sourceTag(r,key);
  return v==='yes'?'Sì (fonte)':v==='no'?'No (fonte)':null;
};
export interface ClimbingHazardReported {tag:string;label:string;reported:string}
const HAZARD_NAMES:Record<string,string>={
  bad_protection:'Protezione segnalata come scarsa',
  death_fall_zone:'Zona di caduta con conseguenze gravi segnalata',
  highball:'Altezza elevata per boulder segnalata',
  long_runout:'Distanza tra protezioni segnalata',
  loose_rock:'Roccia instabile segnalata',
  missing_anchor:'Sosta mancante segnalata',
  rockfall_zone:'Possibile caduta sassi segnalata',
  slippery_rock:'Roccia levigata o scivolosa segnalata',
  unstable_anchor:'Sosta instabile segnalata',
};
export function sourceClimbingHazards(r:Source):ClimbingHazardReported[]{
  return Object.entries(r.originalSourceTags??{})
    .filter(([key,value])=>key.startsWith('climbing:hazard:')&&safe(value)!==null
      &&!['no','false','0'].includes(value.trim().toLowerCase()))
    .sort(([a],[b])=>a.localeCompare(b))
    .slice(0,24)
    .map(([key,value])=>({
      tag:key,label:HAZARD_NAMES[key.replace('climbing:hazard:','')]||
        key.replace('climbing:hazard:','').replace(/_/g,' '),
      reported:value,
    }));
}
const sourceInclination=(r:Source):string|null=>{
  const types:{tag:string;label:string}[]=[
    {tag:'climbing:inclination:slab',label:'Placca'},
    {tag:'climbing:inclination:vertical',label:'Verticale'},
    {tag:'climbing:inclination:overhang',label:'Strapiombo'},
  ];
  const present=types.flatMap(({tag,label})=>{
    const value=sourceTag(r,tag);
    return value!==null&&value.toLowerCase()!=='no'
      ? [label+': '+value+' (fonte)']:[]; 
  });
  return present.length?present.join(' · '):null;
};
const sourceGradeRanges=(r:Source):string|null=>{
  const ranges=new Map<string,{min?:string;max?:string}>();
  for(const [key,value] of Object.entries(r.originalSourceTags??{})){
    const match=key.match(/^climbing:grade:([a-zA-Z0-9_]+):(min|max)$/);
    if(!match||!safe(value))continue;
    const found=ranges.get(match[1])??{};
    found[match[2] as 'min'|'max']=value.trim();
    ranges.set(match[1],found);
  }
  const values=[...ranges.entries()].filter(([,v])=>v.min||v.max)
    .sort(([a],[b])=>a.localeCompare(b))
    .map(([scale,v])=>scale+': '+(v.min??'min non indicato')+
      ' – '+(v.max??'max non indicato'));
  return values.length?values.join(' · '):null;
};
const declaredStyles=(r:Source):string|null=>{
  const values=[
    ['climbing:sport','Sportiva'],['climbing:trad','Trad'],['climbing:toprope','Top rope'],
    ['climbing:boulder','Boulder'],['climbing:ice','Ghiaccio'],['climbing:mixed','Mista'],
  ].filter(([key])=>flag(r,key)==='Sì (fonte)').map(([,label])=>label);
  return values.length?values.join(' · '):null;
};
/** Source facts for a route. No inferred default of one pitch. */
export function climbingRouteTechnicalFacts(r:Source):ClimbingTechnicalFact[]{
  return [
    fact('Grado originale',r.gradeReported?
      r.gradeReported+(r.gradeSystemReported?' ('+r.gradeSystemReported+')':' · scala non dichiarata'):null),
    fact('Lunghezza della via',sourceRouteLength(r)),
    fact('Tiri dichiarati',sourcePitchesCount(r)?.toString()??null,
      'Tiri assenti dalla fonte ≠ monotiro accertato'),
    fact('Stile di arrampicata',declaredStyles(r)),
    fact('Multipitch dichiarata',sourceTag(r,'climbing:multipitch')),
    fact('Inclinazione segnalata',sourceInclination(r)),
    fact('Inclinazioni nell’export originale',
      r.sourceInclinationsReported?.join(' · ')??null),
    fact('Tipologie nell’export originale',
      r.sourceClimbingTypesReported?.join(' · ')??null),
    fact('Geometria mappata OSM',
      r.sourceGeometryLineCoordinates?.length
        ? r.sourceGeometryLineCoordinates.length+' vertici di fonte':null,
      'Linea cartografica originale, non coordinate certificate dei tiri o delle soste'),
    fact('Punti fissi dichiarati',sourceBoltsCount(r)!=null?fmt(sourceBoltsCount(r)!)+' spit':null,
      'OSM climbing:bolts; non verificato in parete'),
    fact('Chiodatura dichiarata',flag(r,'climbing:bolted')??sourceTag(r,'climbing:bolted'),
      'Indicazione della fonte, non verifica della manutenzione'),
    fact('Rinvii consigliati',sourceTag(r,'climbing:quickdraws'),
      'Mai dedotti dal numero di spit'),
    fact('Sosta / ancoraggio',sourceTag(r,'climbing:anchor','climbing:belay'),
      'Informazione riferita dalla fonte, non verifica di sicurezza'),
    fact('Lunghezza corda consigliata',sourceTag(r,'climbing:rope_length','climbing:rope'),
      'Visualizzata solo se esplicitamente riportata'),
    fact('Esposizione',sourceOrientation(r)),
    fact('Roccia dichiarata',sourceRock(r)),
    fact('Quota indicata da OSM',sourceBaseElevationM(r)!=null?fmt(sourceBaseElevationM(r)!)+' m s.l.m.':null,
      'Tag ele: quota di fonte, non quota della parete'),
  ];
}
/** Source facts for a crag/area; route-length aggregate is NOT wall height. */
export function climbingCragTechnicalFacts(r:Source,summary:ClimbingCragSummary,
  reportedRoutes:number|null):ClimbingTechnicalFact[]{
  return [
    fact('Vie censite con relazione OSM',fmt(summary.routesCensused),
      'Sono solo le vie direttamente attribuite dalla fonte'),
    fact('Vie totali dichiarate',reportedRoutes!=null?fmt(reportedRoutes):null,
      'Può differire dal numero di vie importate'),
    fact('Vie censite con grado',fmt(summary.routesGraded)),
    fact('Vie censite senza grado',fmt(summary.routesWithoutGrade)),
    fact('Gradi documentati',fmt(summary.gradeGroups.length)+' combinazioni',
      'Sono conteggi per scala originale, non un intervallo di gradi inventato'),
    fact('Intervalli di gradi dichiarati dalla fonte',sourceGradeRanges(r),
      'Non equivalgono necessariamente ai gradi delle vie realmente importate'),
    fact('Vie sportive dichiarate',sourceTag(r,'climbing:sport'),
      'Tag originale OSM: può indicare sì/no o un numero di vie'),
    fact('Vie trad dichiarate',sourceTag(r,'climbing:trad'),
      'Tag originale OSM: può indicare sì/no o un numero di vie'),
    fact('Vie top-rope dichiarate',sourceTag(r,'climbing:toprope'),
      'Tag originale OSM: può indicare sì/no o un numero di vie'),
    fact('Vie multipitch dichiarate',sourceTag(r,'climbing:multipitch'),
      'Tag originale: può essere sì/no o un numero di vie'),
    fact('Chiodatura segnalata',sourceTag(r,'climbing:bolted'),
      'Solo tag di fonte, non verifica della protezione in loco'),
    fact('Inclinazioni riportate',sourceInclination(r)),
    fact('Inclinazioni catalogate nella fonte',
      r.sourceInclinationsReported?.join(' · ')??null),
    fact('Tipologie di arrampicata catalogate',
      r.sourceClimbingTypesReported?.join(' · ')??null),
    // The upstream SQLite flags default to 0 for many crags: false is
    // absence of a positive source indication, NOT a certified exclusion.
    fact('Indicazione per famiglie (fonte)',
      r.sourceFamilyFriendlyReported===true?'Sì (fonte)':null,
      'Segnalazione di fonte, non verifica di idoneità per bambini'),
    fact('Vie con foto disegnata dichiarate',
      r.sourceRoutesWithPhotoReported!=null&&r.sourceRoutesWithPhotoReported>0
        ?String(r.sourceRoutesWithPhotoReported):null,
      'Conteggio OpenClimbing ricorsivo, non foto disponibili o licenza verificata'),
    fact('Presenza immagini nella fonte',
      r.sourceHasImagesReported===true?'Sì (fonte)':null,
      'La foto non viene ripubblicata senza verifica del soggetto e della licenza'),
    fact('Lunghezze delle vie censite',
      summary.shortestCensusedRouteM!=null&&summary.longestCensusedRouteM!=null
        ? summary.shortestCensusedRouteM===summary.longestCensusedRouteM
          ? fmt(summary.shortestCensusedRouteM)+' m'
          : fmt(summary.shortestCensusedRouteM)+'–'+fmt(summary.longestCensusedRouteM)+' m'
        : null,'Non è l’altezza della parete; solo vie con misure disponibili'),
    fact('Altezza della parete',sourceWallHeightM(r)!=null?fmt(sourceWallHeightM(r)!)+' m':null,
      'Misura OSM dichiarata, non derivata dalle vie'),
    fact('Quota indicata da OSM',sourceBaseElevationM(r)!=null?fmt(sourceBaseElevationM(r)!)+' m s.l.m.':null,
      'Il tag ele non verifica necessariamente la quota della base'),
    fact('Roccia / litologia',sourceRock(r)),
    fact('Esposizione / orientamento',sourceOrientation(r)),
    fact('Accesso secondo fonte',sourceTag(r,'access','climbing:access'),
      'Non conferma condizioni o apertura attuali'),
  ];
}
export function summarizeClimbingCragRoutes(
  routes:readonly Source[],
):ClimbingCragSummary{
  const groups=new Map<string,ClimbingGradeGroup>();
  const lengths:number[]=[];
  let routesGraded=0;
  for(const r of routes){
    if(r.gradeReported){
      routesGraded++;
      const scale=r.gradeSystemReported||'scala non specificata';
      const key=JSON.stringify([scale,r.gradeReported]);
      const existing=groups.get(key);
      if(existing)existing.count++;
      else groups.set(key,{scale,grade:r.gradeReported,count:1});
    }
    if(r.lengthMinReportedM!=null)lengths.push(r.lengthMinReportedM);
    if(r.lengthMaxReportedM!=null)lengths.push(r.lengthMaxReportedM);
  }
  return {
    routesCensused:routes.length,routesGraded,routesWithoutGrade:routes.length-routesGraded,
    shortestCensusedRouteM:lengths.length?Math.min(...lengths):null,
    longestCensusedRouteM:lengths.length?Math.max(...lengths):null,
    gradeGroups:[...groups.values()].sort((a,b)=>a.scale.localeCompare(b.scale,'it')||
      (compareClimbingGrades({grade:a.grade,scale:a.scale},{grade:b.grade,scale:b.scale})??
   a.grade.localeCompare(b.grade,'it',{numeric:true}))),
  };
}
