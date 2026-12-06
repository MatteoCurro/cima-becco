/**
 * Camera intents for the single Atlas/MapLibre engine.
 *
 * The camera key is made from geographic values, NEVER React object identity.
 * Hover, list focus, editorial rerenders and new-but-equal arrays must not
 * reset a person's zoom or pan. Changed filters, a different selected point
 * and an explicitly requested frame do remain navigational intents.
 */
import {prepareHomeFocusFrame,type HomeFocusFrameRequest} from './homeFocusFrame';

type Position={lat:number;lng:number};
type Bounds=[[number,number],[number,number]];
type Line={coordinates:readonly (readonly number[])[]};
type Polygon={slug:string;geometry:{coordinates:number[][][][]}};
export type AtlasCameraFrame=
  |{type:'point';center:[number,number];zoom:number;key:string}
  |{type:'bounds';bounds:Bounds;padding:number;maxZoom:number;key:string};
export interface AtlasCameraInputs {
  selected?:Position|null;
  selectedPoint?:Position|null;
  places:readonly (Position&{kind:string})[];
  kind:string;
  naturalPoints:readonly Position[];
  naturalSourceLines:readonly Line[];
  naturalPolygons:readonly Polygon[];
  selectedPolygonSlug?:string|null;
  routes:readonly Line[];
  fitNaturalSourceLines:boolean;
  fitNaturalPoints:boolean;
  maxFitNaturalZoom:number;
  initialPointZoom:number;
  /** Not populated by V1. Draft adapter used only when an editorial scene opts in. */
  focusProfile?:HomeFocusFrameRequest|null;
}

function valid(lng:number,lat:number):boolean{
  return Number.isFinite(lng)&&Number.isFinite(lat)&&
    Math.abs(lng)<=180&&Math.abs(lat)<=85;
}
function extent(points:Iterable<readonly [number,number]>):Bounds|null{
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  for(const [lng,lat] of points){
    if(!valid(lng,lat))continue;
    west=Math.min(west,lng);east=Math.max(east,lng);
    south=Math.min(south,lat);north=Math.max(north,lat);
  }
  return Number.isFinite(west)?[[west,south],[east,north]]:null;
}
function* points(rows:readonly Position[]):Generator<[number,number]>{
  for(const p of rows)yield [p.lng,p.lat];
}
function* lines(rows:readonly Line[]):Generator<[number,number]>{
  for(const row of rows)for(const p of row.coordinates)yield [p[0],p[1]];
}
function* polygons(rows:readonly Polygon[]):Generator<[number,number]>{
  for(const p of rows)for(const group of p.geometry.coordinates)
    for(const ring of group)for(const vertex of ring)yield [vertex[0],vertex[1]];
}
function boundsFrame(bounds:Bounds|null,padding:number,maxZoom:number):AtlasCameraFrame|null{
  if(!bounds)return null;
  return {type:'bounds',bounds,padding,maxZoom,
    key:['bounds',...bounds[0],...bounds[1],padding,maxZoom].join(':')};
}
export function atlasCameraFrame(input:AtlasCameraInputs):AtlasCameraFrame|null{
  const chosenPolygon=input.selectedPolygonSlug
    ?input.naturalPolygons.find(p=>p.slug===input.selectedPolygonSlug):null;
  if(chosenPolygon){
    const frame=boundsFrame(extent(polygons([chosenPolygon])),54,14);
    if(frame)return frame;
  }
  const focus=input.selected??input.selectedPoint;
  if(focus&&valid(focus.lng,focus.lat)){
    const grouped=input.fitNaturalPoints?input.naturalPoints.filter(p=>valid(p.lng,p.lat)):[];
    if(grouped.length>1){
      return boundsFrame(extent(points(grouped)),60,
        Math.max(8,Math.min(18,input.maxFitNaturalZoom)));
    }
    const zoom=input.initialPointZoom;
    return {type:'point',center:[focus.lng,focus.lat],zoom,
      key:['point',focus.lng,focus.lat,zoom].join(':')};
  }
  if(input.focusProfile){
    const focus=prepareHomeFocusFrame(input.focusProfile);
    if(focus.status==='ready'){
      const {frame}=focus;
      if(frame.type==='point')return {type:'point',center:frame.center,zoom:input.initialPointZoom,key:frame.key};
      return {type:'bounds',bounds:frame.bounds,padding:45,maxZoom:Math.max(8,Math.min(18,input.maxFitNaturalZoom)),key:frame.key};
    }
    // A caller without a complete Focus profile keeps the established frame.
  }
  if(input.fitNaturalSourceLines&&input.naturalSourceLines.length){
    const frame=boundsFrame(extent(lines(input.naturalSourceLines)),44,9);
    if(frame)return frame;
  }
  const placePositions=input.places.filter(p=>p.kind===input.kind);
  if(placePositions.length)return boundsFrame(extent(points(placePositions)),45,11);
  if(input.naturalPoints.length)return boundsFrame(extent(points(input.naturalPoints)),45,11);
  if(input.naturalPolygons.length)return boundsFrame(extent(polygons(input.naturalPolygons)),45,11);
  if(input.routes.length)return boundsFrame(extent(lines(input.routes)),45,11);
  return null;
}
