import type {CuratedClimbingKind} from './climbingCurated';

/**
 * Read-only screening of possible duplicate climbing entities.
 * A geographic proximity or a matching name is NEVER proof of identity.
 * Only matching, explicitly documented IDs/crosswalks can be marked certain.
 */
export type ClimbingDuplicateSubject={
  id:string;kind:CuratedClimbingKind;name:string;
  parentId?:string|null;point?:{lat:number;lng:number}|null;
  href?:string;sourceIds?:readonly string[];
};
export type ClimbingDuplicateQuery=Omit<ClimbingDuplicateSubject,'id'|'href'> & {
  id?:string;sourceIds?:readonly string[];
};
export type ClimbingDuplicateMatch={
  subject:ClimbingDuplicateSubject;
  classification:'certain'|'candidate';
  reason:'documented-id'|'same-name'|'nearby-name'|'same-location';
  distanceKm:number|null;
};

export function normalizeClimbingIdentityName(value:string):string{
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLocaleLowerCase('it-IT').replace(/[^a-z0-9]+/g,' ').trim()
    .replace(/\s+/g,' ');
}
function pointDistanceKm(a:ClimbingDuplicateSubject['point'],b:ClimbingDuplicateSubject['point']){
  if(!a||!b||![a.lat,a.lng,b.lat,b.lng].every(Number.isFinite))return null;
  const rad=Math.PI/180;
  const dLat=(b.lat-a.lat)*rad,dLng=(b.lng-a.lng)*rad;
  const v=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(v)));
}
function sharesDocumentedId(input:ClimbingDuplicateQuery,item:ClimbingDuplicateSubject){
  if(input.id&&input.id===item.id)return true;
  return Boolean(input.sourceIds?.length&&item.sourceIds?.length&&
    input.sourceIds.some(id=>id.length>0&&item.sourceIds?.includes(id)));
}
export function findPotentialClimbingDuplicates(
  input:ClimbingDuplicateQuery,
  subjects:readonly ClimbingDuplicateSubject[],
  limit=6,
):ClimbingDuplicateMatch[]{
  const name=normalizeClimbingIdentityName(input.name);
  if(name.length<2)return [];
  const matches:ClimbingDuplicateMatch[]=[];
  for(const item of subjects){
    if(item.kind!==input.kind)continue;
    const certainty=sharesDocumentedId(input,item);
    const candidateName=normalizeClimbingIdentityName(item.name);
    const sameName=name===candidateName;
    const sameParent=Boolean(input.parentId&&item.parentId===input.parentId);
    // Sector/route names are not globally unique: compare only siblings unless IDs are exact.
    if(input.kind!=='site'&&!certainty&&!sameParent)continue;
    const km=pointDistanceKm(input.point,item.point);
    const close=km!==null&&km<=0.08;
    const similar=name.length>=5&&candidateName.length>=5&&
      (name.includes(candidateName)||candidateName.includes(name));
    let reason:ClimbingDuplicateMatch['reason']|null=null;
    if(certainty)reason='documented-id';
    else if(sameName&&(sameParent||km===null||km<=15))reason='same-name';
    else if(close)reason='same-location';
    else if(km!==null&&km<=0.7&&similar)reason='nearby-name';
    if(reason)matches.push({subject:item,classification:certainty?'certain':'candidate',
      reason,distanceKm:km});
  }
  return matches.sort((a,b)=>
    Number(b.classification==='certain')-Number(a.classification==='certain')||
    Number(b.reason==='same-name')-Number(a.reason==='same-name')||
    (a.distanceKm??Infinity)-(b.distanceKm??Infinity)||
    a.subject.name.localeCompare(b.subject.name,'it-IT')).slice(0,Math.max(0,limit));
}
