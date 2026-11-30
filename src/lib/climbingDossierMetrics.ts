/** Climbing dossier derived facts — never infer identity or GPS points. */
import type {CuratedClimbingRow} from './climbingCurated';
import {parseClimbingGrade,normalizeClimbingGradeScale,climbingGradeScaleLabel,
 type ClimbingGradeScale} from './climbingGradeAdapter';
export type ClimbingGradeBin={grade:string;count:number};
export function gradeDistribution(routes:readonly CuratedClimbingRow[]):ClimbingGradeBin[]{
  const grades=new Map<string,number>();
  for(const route of routes){
    const grade=route.gradeReported?.trim();
    if(grade)grades.set(grade,(grades.get(grade)||0)+1);
  }
  return [...grades].sort((a,b)=>a[0].localeCompare(b[0],'it',{numeric:true}))
    .map(([grade,count])=>({grade,count}));
}

/** A histogram never treats equal-looking grades from distinct scales as one. */
export type ClimbingGradeBucket={key:string;grade:string;scale:ClimbingGradeScale|null;
 scaleLabel:string;count:number;sortScore:number|null};
export function climbingGradeBucketKey(grade:string|null|undefined,scaleRaw:string|null|undefined):string{
 const raw=grade?.trim();if(!raw)return '';
 const scale=normalizeClimbingGradeScale(scaleRaw);
 const label=scale?climbingGradeScaleLabel(scale):scaleRaw?.trim()||'Scala non dichiarata';
 return JSON.stringify([label.toLowerCase(),raw.toLowerCase()]);
}
export function gradeDistributionByScale(routes:readonly CuratedClimbingRow[]):ClimbingGradeBucket[]{
 const groups=new Map<string,ClimbingGradeBucket>();
 for(const route of routes){
  const grade=route.gradeReported?.trim();if(!grade)continue;
  const scale=normalizeClimbingGradeScale(route.gradeSystemReported);
  const scaleLabel=scale?climbingGradeScaleLabel(scale):
   route.gradeSystemReported?.trim()||'Scala non dichiarata';
  const key=climbingGradeBucketKey(grade,route.gradeSystemReported);
  const existing=groups.get(key);
  if(existing){existing.count++;continue;}
  const parsed=parseClimbingGrade({grade,scale:route.gradeSystemReported});
  groups.set(key,{key,grade,scale,scaleLabel,count:1,
   sortScore:parsed.status==='valid'?(parsed.minScore+parsed.maxScore)/2:null});
 }
 return [...groups.values()].sort((a,b)=>a.scaleLabel.localeCompare(b.scaleLabel,'it')||
  (a.sortScore!=null&&b.sortScore!=null?a.sortScore-b.sortScore:0)||
  a.grade.localeCompare(b.grade,'it',{numeric:true}));
}

export function gradeProfile(routes:readonly CuratedClimbingRow[]):string {
  // The thresholds only describe French sport climbing levels where the
  // French grading system is explicitly sourced. Never mix UIAA, YDS or Font.
  const graded=routes.filter(r=>r.gradeReported&&
    /^(?:french|francese|fr)$/i.test(r.gradeSystemReported||'')&&
    /^[3-9][abc]?[+]?$/i.test(r.gradeReported));
  if(graded.length<3)return 'I gradi sono riportati nella scala originale delle fonti. I dati non bastano per classificare il livello medio delle vie.';
  const values=graded.map(r=>Number(r.gradeReported![0]));
  const easy=values.filter(x=>x<=5).length/values.length;
  const hard=values.filter(x=>x>=7).length/values.length;
  const coverage=graded.length===routes.length?'':' Per le altre vie il livello non è stato confrontato.';
  if(easy>=0.55)return 'Prevalgono i gradi francesi fino al 5: il catalogo include numerose vie accessibili a chi sta sviluppando la tecnica, fermo restando che la difficoltà dichiarata non equivale a sicurezza o idoneità per principianti.'+coverage;
  if(hard>=0.5)return 'Tra le vie con grado francese documentato prevalgono le difficoltà dal 7 in su, più adatte ad arrampicatori esperti.'+coverage;
  return 'Il repertorio con gradi francesi documentati copre prevalentemente livelli intermedi e diversi gradi di impegno: usa il filtro per scegliere le singole vie.'+coverage;
}
export function routeLengthSummary(routes:readonly CuratedClimbingRow[]){
  const lengths=routes.map(r=>r.lengthReportedM).filter((n):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0);
  if(!lengths.length)return null;
  const average=Math.round(lengths.reduce((a,b)=>a+b,0)/lengths.length);
  return {average,measured:lengths.length,total:routes.length};
}
/** Identity-first parent chain: exact source-backed hierarchy only. */
export function climbingChildren(parentId:string,rows:readonly CuratedClimbingRow[]):CuratedClimbingRow[]{
  const byId=new Map(rows.map(r=>[r.id,r]));
  return rows.filter(r=>{
    let p=r.parentId;
    const seen=new Set<string>();
    while(p&&!seen.has(p)){
      if(p===parentId)return true;
      seen.add(p);
      p=byId.get(p)?.parentId||null;
    }
    return false;
  });
}
/** A shared parent's coordinate is NOT an individual route or sector point. */
export function independentlyMapped(row:CuratedClimbingRow):boolean {
  return Boolean(row.point&&row.point.role!=='site_reference_not_sector'&&
    row.point.method!=='source_parent_site_reference'&&
    Number.isFinite(row.point.lat)&&Number.isFinite(row.point.lon));
}
