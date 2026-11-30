import type {ClimbingPatch} from './climbingContributions';

export type ClimbingDiffRow={
  key:string;before:string|null;after:string|null;change:'added'|'changed'|'removed';
};
const equality=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function formatClimbingFact(value:unknown):string|null{
  if(value===undefined||value===null||value==='')return null;
  if(typeof value==='number')return value.toLocaleString('it-IT',{maximumFractionDigits:7});
  if(typeof value==='string')return value;
  return JSON.stringify(value);
}
/** Compare a proposed sparse patch to the currently published overlay+source.
 * Omitted fields never appear as deletions; a literal null explicitly removes a fact.
 */
export function diffClimbingProposal(
  current:Record<string,unknown>,patch:ClimbingPatch
):ClimbingDiffRow[]{
  const output:ClimbingDiffRow[]=[];
  for(const [key,afterValue] of Object.entries(patch)){
    const beforeValue=current[key];
    if(equality(beforeValue,afterValue))continue;
    const before=formatClimbingFact(beforeValue),after=formatClimbingFact(afterValue);
    if(before===after)continue;
    output.push({key,before,after,change:after===null?'removed':before===null?'added':'changed'});
  }
  return output.sort((a,b)=>a.key.localeCompare(b.key,'it'));
}
export function diffClimbingVersions(
  before:Record<string,unknown>,after:Record<string,unknown>
):ClimbingDiffRow[]{
  const keys=new Set([...Object.keys(before),...Object.keys(after)]);
  const patch:ClimbingPatch={};
  for(const key of keys){
    if(key in after)patch[key as keyof ClimbingPatch]=after[key as keyof typeof after] as string|number|null;
    else patch[key as keyof ClimbingPatch]=null;
  }
  return diffClimbingProposal(before,patch);
}
