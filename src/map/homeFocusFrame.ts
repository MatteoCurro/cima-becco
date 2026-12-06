import {focusGeographicFrame,type FocusCoordinate} from './focusGeographicFrame';

export type HomeFocusFrameRequest = {
  /** Stable selected editorial identity, not a cursor or object reference. */
  readonly sceneId: string;
  readonly points: readonly FocusCoordinate[];
  readonly routeSlugs: readonly string[];
  /** A snapshot containing *only* fully loaded tracks of the current selection. */
  readonly routes: readonly { readonly slug:string; readonly coordinates:readonly FocusCoordinate[] }[];
};

export type FocusFrameIntent =
  | {type:'bounds';bounds:[[number,number],[number,number]];key:string;pointCount:number;vertexCount:number}
  | {type:'point';center:[number,number];key:string;pointCount:number;vertexCount:number};

export type FocusFrameResult =
  | {status:'ready';frame:FocusFrameIntent}
  | {status:'pending'|'unavailable'};

/**
 * Assemble an atomic camera intent. Do not frame the pins alone while a selected
 * trail is loading, nor keep a previous scene's trail. Calling code can retain V1
 * as a fallback and must still prove that the rendered content fits the viewport.
 */
export function prepareHomeFocusFrame(request:HomeFocusFrameRequest):FocusFrameResult {
  const {sceneId,points,routeSlugs,routes}=request;
  if (!sceneId.trim()) return {status:'unavailable'};
  const requested=new Set(routeSlugs);
  if (requested.size!==routeSlugs.length || routeSlugs.some(slug=>!slug.trim())) return {status:'unavailable'};
  const loaded=new Map(routes.map(route=>[route.slug,route]));
  if (loaded.size!==routes.length || routes.some(route=>!requested.has(route.slug))) return {status:'unavailable'};
  if (requested.size!==loaded.size) return {status:'pending'};
  const bounds=focusGeographicFrame({points,lines:routeSlugs.map(slug=>loaded.get(slug)!)});
  if (bounds.type==='unavailable') return {status:'unavailable'};
  const fields={pointCount:bounds.pointCount,vertexCount:bounds.vertexCount};
  if(bounds.type==='point'){
    const center:[number,number]=[...bounds.center];
    return {status:'ready',frame:{type:'point',center,key:JSON.stringify(['focus',sceneId,'point',center]),...fields}};
  }
  const rectangle:[[number,number],[number,number]]=[[...bounds.bounds[0]],[...bounds.bounds[1]]];
  return {status:'ready',frame:{type:'bounds',bounds:rectangle,
    key:JSON.stringify(['focus',sceneId,'bounds',rectangle]),...fields}};
}
