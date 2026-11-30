import type {SVGProps} from 'react';

/** Single-colour technical pictograms; number of bolts is NOT recommended draws. */
export type ClimbingTechnicalIconName='length'|'bolts'|'pitches';
export function ClimbingTechnicalIcon({name,size=16,...props}:{
  name:ClimbingTechnicalIconName;size?:number;
} & Omit<SVGProps<SVGSVGElement>,'name'>){
  const path=name==='length'
    ? <><rect x="3" y="8" width="18" height="8" rx="1.6"/><path d="M7 8v4M11 8v3M15 8v4M19 8v3"/></>
    : name==='bolts'
    ? <><path d="m7 4 10-2 5 9-6 10-10 1L2 13z"/><circle cx="13" cy="10" r="2.5"/><path d="m8 17 3 2"/></>
    : <><path d="M5 20V4M5 5c4 0 4 5 8 5s4 5 8 5"/><circle cx="5" cy="4" r="2"/><circle cx="13" cy="10" r="2"/><circle cx="21" cy="15" r="2"/></>;
  return <svg {...props} width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true">{path}</svg>;
}
