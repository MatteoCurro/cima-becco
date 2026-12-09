/** Cima Becco M3: photo-local, versioned SVG topo editing.
 * Original implementation; no third-party GPL/AGPL editor source is used.
 * Photo x/y are normalized to [0,1] of the *original* image, NEVER GPS.
 * Legacy wikimedia_commons:path remains a lossless straight-line projection.
 */
import type {TopoMarker,TopoPoint} from './climbingPhotoTopos';
import {decodeTopoPath,encodeTopoPath} from './climbingTopoPath';

export const TOPO_V2_SCHEMA='cimabecco.climbing-photo-topo-draft.v2' as const;
export type TopoCrop={x:number;y:number;width:number;height:number};
export const FULL_TOPO_CROP:TopoCrop={x:0,y:0,width:1,height:1};
export type TopoPointV2=TopoPoint&{anchorId?:string;curveNext?:boolean;segmentId?:string};
export type PhotoTopoDraftV2={
  schema:typeof TOPO_V2_SCHEMA;
  routeId:string;commonsFile:string;
  /** Photo source revision is not a GPS revision, nor evidence of bolting. */
  assetVersion:string;
  /** Crop stays in original image coordinates; all saved points stay [0,1]. */
  crop:TopoCrop;
  /** Optional per-photo ordering, independent of the G1 catalogue. */
  displayOrder:number;
  points:TopoPointV2[];
};
export type PhotoTopoHistory={
  past:PhotoTopoDraftV2[];present:PhotoTopoDraftV2;future:PhotoTopoDraftV2[];
};
const valid=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const routeIdPattern=/^(?:cragguide:\S{3,190}|cimabecco:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const anchorsPattern=/^[a-zA-Z0-9:_-]{1,120}$/;
const markers=new Set<TopoMarker>([null,'A','B','P','S','U']);
export function isValidTopoCrop(crop:TopoCrop):boolean{
  return valid(crop.x)&&valid(crop.y)&&Number.isFinite(crop.width)&&
    Number.isFinite(crop.height)&&crop.width>0&&crop.height>0&&
    crop.x+crop.width<=1.0000001&&crop.y+crop.height<=1.0000001;
}
export function photoPointInCrop(p:Pick<TopoPointV2,'x'|'y'>,crop:TopoCrop){
  if(!isValidTopoCrop(crop))throw Error('Ritaglio fotografico non valido');
  return {x:(p.x-crop.x)/crop.width,y:(p.y-crop.y)/crop.height};
}
export function cropPointInPhoto(p:{x:number;y:number},crop:TopoCrop){
  if(!isValidTopoCrop(crop))throw Error('Ritaglio fotografico non valido');
  return {x:clamp(crop.x+p.x*crop.width),y:clamp(crop.y+p.y*crop.height)};
}
export function fromLegacyTopoPath(args:{
  routeId:string;commonsFile:string;path?:string|null;assetVersion?:string;
  crop?:TopoCrop;displayOrder?:number;
}):PhotoTopoDraftV2{
  return {schema:TOPO_V2_SCHEMA,routeId:args.routeId,commonsFile:args.commonsFile,
    assetVersion:args.assetVersion??'',crop:args.crop??{...FULL_TOPO_CROP},
    displayOrder:args.displayOrder??0,
    points:decodeTopoPath(args.path??'').map(p=>({...p}))};
}
export function validatePhotoTopoV2(value:unknown):PhotoTopoDraftV2{
  if(!value||typeof value!=='object')throw Error('Bozza topo v2 non valida');
  const doc=value as PhotoTopoDraftV2;
  if(doc.schema!==TOPO_V2_SCHEMA||!routeIdPattern.test(doc.routeId)||
    typeof doc.commonsFile!=='string'||doc.commonsFile.length<6||
    doc.commonsFile.length>240||/[\\/]/.test(doc.commonsFile)||
    typeof doc.assetVersion!=='string'||doc.assetVersion.length>128||
    !Number.isInteger(doc.displayOrder)||doc.displayOrder<0||doc.displayOrder>999||
    !doc.crop||!isValidTopoCrop(doc.crop)||!Array.isArray(doc.points)||
    doc.points.length>160)throw Error('Metadati topo v2 non validi');
  for(const p of doc.points){
    if(!p||!valid(p.x)||!valid(p.y)||!markers.has(p.marker)||
      typeof p.dottedNext!=='boolean'||(p.curveNext!==undefined&&
      typeof p.curveNext!=='boolean')||(p.anchorId!==undefined&&
      (!anchorsPattern.test(p.anchorId)||p.marker!=='A'))||
      (p.segmentId!==undefined&&!anchorsPattern.test(p.segmentId)))
      throw Error('Punto fotografico v2 non valido');
  }
  return {...doc,crop:{...doc.crop},points:doc.points.map(p=>({...p}))};
}
export function legacyTopoPathFromV2(doc:PhotoTopoDraftV2):string{
  validatePhotoTopoV2(doc);
  // The G1/OSM v1 string has no concept of curves/crop/anchor IDs.
  // Never publish the v2 metadata through this legacy read-only projection.
  return encodeTopoPath(doc.points.map(({x,y,marker,dottedNext})=>({
    x,y,marker,dottedNext,
  })));
}
const rounded=(n:number)=>Number((n*1000).toFixed(2));
const restrict=(n:number)=>Math.max(0,Math.min(1000,n));
export type TopoSvgSegment={index:number;segmentId:string;d:string;dotted:boolean};
/** Separate segments preserve OSM dotted runs; Catmull-Rom-derived cubic
 * handles are a *visual* curve in photo space, not invented geographic lines.
 */
export function topoSvgSegments(points:readonly TopoPointV2[]):TopoSvgSegment[]{
  const segments:TopoSvgSegment[]=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1];
    const start=`M ${rounded(a.x)} ${rounded(a.y)}`;
    let d:string;
    if(a.curveNext){
      const prev=points[i-1]??a,next=points[i+2]??b;
      const c1={x:restrict((a.x+(b.x-prev.x)/6)*1000),
        y:restrict((a.y+(b.y-prev.y)/6)*1000)};
      const c2={x:restrict((b.x-(next.x-a.x)/6)*1000),
        y:restrict((b.y-(next.y-a.y)/6)*1000)};
      d=`${start} C ${rounded(c1.x/1000)} ${rounded(c1.y/1000)} ${rounded(c2.x/1000)} ${rounded(c2.y/1000)} ${rounded(b.x)} ${rounded(b.y)}`;
    }else d=`${start} L ${rounded(b.x)} ${rounded(b.y)}`;
    segments.push({index:i,segmentId:a.segmentId??'legacy:'+i,d,dotted:!!a.dottedNext});
  }
  return segments;
}
export type TopoSnapAnchor={x:number;y:number;id:string};
/** Snap is an authoring convenience, NEVER an assertion about anchor safety. */
export function snapTopoPoint(p:TopoPointV2,anchors:readonly TopoSnapAnchor[],
  tolerance=0.022):TopoPointV2{
  if(p.marker!=='A')return {...p};
  let nearest:TopoSnapAnchor|undefined,min=tolerance*tolerance;
  for(const anchor of anchors){
    if(!valid(anchor.x)||!valid(anchor.y)||!anchorsPattern.test(anchor.id))continue;
    const dist=(p.x-anchor.x)**2+(p.y-anchor.y)**2;
    if(dist<min){min=dist;nearest=anchor;}
  }
  return nearest?{...p,x:nearest.x,y:nearest.y,anchorId:nearest.id}:{...p};
}
export function newTopoHistory(doc:PhotoTopoDraftV2):PhotoTopoHistory{
  return {past:[],present:validatePhotoTopoV2(doc),future:[]};
}
export function commitTopoHistory(h:PhotoTopoHistory,next:PhotoTopoDraftV2):PhotoTopoHistory{
  const validNext=validatePhotoTopoV2(next);
  if(JSON.stringify(h.present)===JSON.stringify(validNext))return h;
  return {past:[...h.past.slice(-59),h.present],present:validNext,future:[]};
}
export function undoTopoHistory(h:PhotoTopoHistory):PhotoTopoHistory{
  if(!h.past.length)return h;
  return {past:h.past.slice(0,-1),present:h.past[h.past.length-1],
    future:[h.present,...h.future]};
}
export function redoTopoHistory(h:PhotoTopoHistory):PhotoTopoHistory{
  if(!h.future.length)return h;
  return {past:[...h.past,h.present].slice(-60),present:h.future[0],
    future:h.future.slice(1)};
}
export function editTopoPoint(doc:PhotoTopoDraftV2,index:number,
  patch:Partial<TopoPointV2>):PhotoTopoDraftV2{
  if(index<0||index>=doc.points.length)throw Error('Punto non disponibile');
  const points=doc.points.map((p,i)=>i===index?{...p,...patch}:p);
  return validatePhotoTopoV2({...doc,points});
}
export function insertTopoPoint(doc:PhotoTopoDraftV2,
  point:TopoPointV2,index=doc.points.length):PhotoTopoDraftV2{
  if(doc.points.length>=160||index<0||index>doc.points.length)
    throw Error('Limite dei punti raggiunto');
  const points=[...doc.points];
  points.splice(index,0,point);
  return validatePhotoTopoV2({...doc,points});
}
