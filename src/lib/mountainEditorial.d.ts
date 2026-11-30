export type ClimbingNarrativeInput={
 id?:string;name:string;kind?:'site'|'sector'|'subsector'|'route';
 gradeReported?:string|null;gradeSystemReported?:string|null;
 lengthReportedM?:number;boltsCountReported?:number;pitchesReported?:number;
 rockTypeReported?:string|null;boltingTypeReported?:string|null;siteRock?:string|null;
 sectorName?:string|null;siteName?:string|null;routeCount?:number;sectorCount?:number;
 averageLength?:number;measuredLengthCount?:number;gradeRange?:[string,string]|null;
 nearbyTown?:string|null;nearbySummit?:string|null;nearbyRefuge?:string|null;
};
export function climbingNarrative(value:ClimbingNarrativeInput):string;
export function mountainSeoDescription(text:string,maxLength?:number):string;
export function trailNarrative(route:{
 id?:string;slug?:string;name?:string;activity?:string;loop?:boolean;
 gainM?:number;elevationAvailable?:boolean;trailRef?:string;
 viaFerrataScale?:string;caiDifficulty?:string;
},{name,area,lengthKm}?:{name?:string;area?:string;lengthKm?:number}):string;
