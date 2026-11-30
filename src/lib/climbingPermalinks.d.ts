export interface ClimbingPermalinkRow {id:string;name:string;kind:'site'|'sector'|'subsector'|'route'}
export function climbingSlugPart(value:string):string;
export function climbingSiteSlug(row:ClimbingPermalinkRow):string;
export function climbingRecordPath(row:ClimbingPermalinkRow):string;
export function climbingIdFromPath(rows:ClimbingPermalinkRow[],pathname:string,base?:string):string|null;

export function climbingRecordToken(row:Pick<ClimbingPermalinkRow,'id'>):string;
export function climbingIdFromRecordParam(rows:ClimbingPermalinkRow[],value:string|null):string|null;
