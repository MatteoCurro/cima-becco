export interface ClimbingPermalinkInput {id:string;kind:'site'|'sector'|'subsector'|'route';name:string;parentId:string|null;permalinkName?:string}
export interface ClimbingPermalink {id:string;kind:ClimbingPermalinkInput['kind'];siteId:string;slug:string;path:string;name:string;parentId:string|null}
export function climbingSlug(name:string):string;
export function buildClimbingPermalinks(records:readonly ClimbingPermalinkInput[]):{
  rows:ClimbingPermalink[];
  byPath:Map<string,ClimbingPermalink>;
  byRecord:Map<string,ClimbingPermalink>;
};
