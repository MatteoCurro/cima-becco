import {prepareHomeFocusFrame,type HomeFocusFrameRequest} from './homeFocusFrame';

/** Viewport coordinates given by the renderer, in CSS pixels. */
export type FocusPixelRect = Readonly<{left:number;top:number;right:number;bottom:number}>;
type Pixel = Readonly<{x:number;y:number}>;
type Result = 'fit'|'clipped'|'pending'|'unavailable';

/** Re-run after camera, terrain, viewport or geometry changes; a geographic
 * camera key is not a cache key for this check. Do not frame a partial scene.
 * `bounds` is the area left after the caller reserves space for the UI.
 * `pinMargin` protects the glyph around its anchor; tracks use point pixels.
 * This only verifies projected vertices, not occlusion behind a ridge.
 */
export function checkHomeFocusViewport(request:HomeFocusFrameRequest,bounds:FocusPixelRect,
  project:(lngLat:[number,number])=>Pixel,pinMargin=0):Result {
  const resolved=prepareHomeFocusFrame(request);
  if(resolved.status!=='ready')return resolved.status;
  const {left,top,right,bottom}=bounds;
  if(![left,top,right,bottom,pinMargin].every(Number.isFinite)||right<=left||bottom<=top||pinMargin<0)
    return 'unavailable';
  let clipped=false;
  try {
    for(const [coordinates,margin] of [
      [request.points,pinMargin] as const,
      ...request.routes.map(route=>[route.coordinates,0] as const),
    ]){
      for(const [lng,lat] of coordinates){
        const {x,y}=project([lng,lat]);
        if(!Number.isFinite(x)||!Number.isFinite(y))return 'unavailable';
        if(x<left+margin||x>right-margin||y<top+margin||y>bottom-margin)clipped=true;
      }
    }
  } catch { return 'unavailable'; }
  return clipped?'clipped':'fit';
}
