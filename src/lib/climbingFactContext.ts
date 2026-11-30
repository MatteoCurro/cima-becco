/** M4 — source-qualified, scope-safe climbing facts.
 * Inherited context is NOT a physical measurement of a specific route.
 * All G1 facts retain their original immutable record and field provenance.
 */
import type {CuratedClimbingRow,CuratedClimbingFactName,
  CuratedFactProvenance} from './climbingCurated';

export type ClimbingContextFactKey='rockTypeReported'|'boltingTypeReported'|
  'orientationReported'|'accessReported';
export type ClimbingFactStatus='explicit'|'inherited_context'|'unknown';
export type ResolvedClimbingFact={
  key:CuratedClimbingFactName;value:string|number|null;
  status:ClimbingFactStatus;
  source:CuratedFactProvenance|null;
  ownerId:string|null;ownerName:string|null;
  ownerKind:CuratedClimbingRow['kind']|null;
  inheritedFrom:string|null;
  /** Never use a parent-context fact as route-specific/safety evidence. */
  scope:'entity'|'area_context'|'unknown';
};
const contextKeys=new Set<ClimbingContextFactKey>([
  'rockTypeReported','boltingTypeReported','orientationReported','accessReported']);
const inheritableFor=(key:CuratedClimbingFactName,kind:CuratedClimbingRow['kind'])=>
  key==='rockTypeReported'||key==='orientationReported'||
  (key==='boltingTypeReported'&&kind!=='route');
const factValue=(record:CuratedClimbingRow,key:CuratedClimbingFactName)=>{
  const raw=record[key];
  return typeof raw==='string'&&raw.trim().length?raw.trim():
    typeof raw==='number'&&Number.isFinite(raw)?raw:null;
};
const unknown=(key:CuratedClimbingFactName):ResolvedClimbingFact=>({
  key,value:null,status:'unknown',source:null,ownerId:null,ownerName:null,
  ownerKind:null,inheritedFrom:null,scope:'unknown',
});
/** Only an explicitly sourced parent may supply context. G1 does not copy
 * grade/length/bolts/pitches from other records. No cyclic ancestry.
 */
export function resolveCuratedClimbingFact(
  row:CuratedClimbingRow,records:readonly CuratedClimbingRow[],
  key:CuratedClimbingFactName,
):ResolvedClimbingFact{
  const origin=factValue(row,key);
  const ownSource=row.factProvenance?.[key];
  if(origin!==null&&ownSource)
    return {key,value:origin,status:'explicit',source:ownSource,
      ownerId:row.id,ownerName:row.name,ownerKind:row.kind,
      inheritedFrom:null,scope:'entity'};
  if(!contextKeys.has(key as ClimbingContextFactKey)||
     !inheritableFor(key,row.kind))return unknown(key);
  const byId=new Map(records.map(r=>[r.id,r]));
  const visited=new Set([row.id]);
  let ancestor=row.parentId;
  let depth=0;
  while(ancestor&&depth++<12&&!visited.has(ancestor)){
    visited.add(ancestor);
    const parent=byId.get(ancestor);
    if(!parent)break;
    const value=factValue(parent,key);
    const source=parent.factProvenance?.[key];
    if(value!==null&&source){
      return {key,value,status:'inherited_context',source,
        ownerId:parent.id,ownerName:parent.name,ownerKind:parent.kind,
        inheritedFrom:parent.id,scope:'area_context'};
    }
    ancestor=parent.parentId;
  }
  return unknown(key);
}
export function resolveCuratedClimbingContext(
  row:CuratedClimbingRow,records:readonly CuratedClimbingRow[],
):Readonly<Partial<Record<ClimbingContextFactKey,ResolvedClimbingFact>>>{
  return Object.fromEntries([...contextKeys].map(key=>[
    key,resolveCuratedClimbingFact(row,records,key),
  ])) as Readonly<Partial<Record<ClimbingContextFactKey,ResolvedClimbingFact>>>;
}
/** Output a string only if the caller explicitly acknowledges the origin. */
export function climbingContextHint(fact:ResolvedClimbingFact):string{
  if(fact.status==='unknown')return 'Non censito';
  if(fact.status==='explicit')return 'Dato riferito a questa entità';
  return 'Contesto di '+(fact.ownerKind==='site'?'falesia':
    fact.ownerKind==='sector'?'settore':'sottosettore')+' «'+fact.ownerName+
    '» — non verificato per la via';
}
