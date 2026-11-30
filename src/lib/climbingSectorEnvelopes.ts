/** Source-backed, deliberately illustrative sector envelope.
 * Never draw an area unless THREE distinct, independently verified route
 * coordinates exist. This is not a cadastral boundary, access path or wall.
 */
export type VerifiedRoutePoint={routeId:string;sectorId:string;lat:number;lng:number;verified:true};
export type IllustrativeSectorRegion={
  slug:string;name:string;color:string;
  geometry:{type:'Polygon';coordinates:number[][][]};
};
const PALETTE=['#e2a44d','#6a9f89','#91afd8','#ba8dab','#d28b7a','#b7ac65','#63a9aa'];
export function sectorColor(index:number):string{return PALETTE[Math.abs(index)%PALETTE.length];}
const cross=(o:number[],a:number[],b:number[])=>
  (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
function convexHull(coords:number[][]):number[][]{
  const p=coords.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  if(p.length<3)return [];
  const lower:number[][]=[],upper:number[][]=[];
  for(const x of p){
    while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],x)<=0)lower.pop();
    lower.push(x);
  }
  for(const x of p.slice().reverse()){
    while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],x)<=0)upper.pop();
    upper.push(x);
  }
  lower.pop();upper.pop();
  return [...lower,...upper];
}
export function verifiedSectorEnvelope(
  id:string,name:string,points:readonly VerifiedRoutePoint[],color:string,
):IllustrativeSectorRegion|null {
  const verified=points.filter(p=>p.verified===true&&p.sectorId===id&&
    Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&
    p.lat>=35&&p.lat<=49&&p.lng>=5&&p.lng<=20);
  const distinct=new Map(verified.map(p=>[p.lat+','+p.lng,p]));
  if(distinct.size<3)return null;
  const all=[...distinct.values()];
  const avgLat=all.reduce((n,p)=>n+p.lat,0)/all.length;
  const avgLon=all.reduce((n,p)=>n+p.lng,0)/all.length;
  const lonScale=111200*Math.max(.1,Math.cos(avgLat*Math.PI/180));
  const flat=all.map(p=>[(p.lng-avgLon)*lonScale,(p.lat-avgLat)*111200]);
  if(flat.some(p=>Math.hypot(p[0],p[1])>1500))return null; // ambiguous geographic outliers
  const hull=convexHull(flat);
  if(hull.length<3)return null;
  const polygonArea=Math.abs(hull.reduce((s,p,i)=>{
    const next=hull[(i+1)%hull.length];return s+p[0]*next[1]-next[0]*p[1];
  },0))/2;
  if(polygonArea<8)return null;
  const center=[hull.reduce((n,p)=>n+p[0],0)/hull.length,
    hull.reduce((n,p)=>n+p[1],0)/hull.length];
  const expanded=hull.map(p=>{
    const dx=p[0]-center[0],dy=p[1]-center[1];
    const dist=Math.max(1,Math.hypot(dx,dy));
    return [p[0]+dx/dist*12,p[1]+dy/dist*12];
  });
  // Chaikin subdivision, a visually organic edge. Not a spatial claim.
  let ring=expanded;
  for(let n=0;n<2;n++){
    const out:number[][]=[];
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      out.push([.75*a[0]+.25*b[0],.75*a[1]+.25*b[1]]);
      out.push([.25*a[0]+.75*b[0],.25*a[1]+.75*b[1]]);
    }
    ring=out;
  }
  const coords=ring.map(p=>[avgLon+p[0]/lonScale,avgLat+p[1]/111200]);
  coords.push(coords[0]);
  return {slug:id,name,color,geometry:{type:'Polygon',coordinates:[coords]}};
}
