export const GPX_SKETCH_WIDTH = 640;
export const GPX_SKETCH_HEIGHT = 260;
const W=GPX_SKETCH_WIDTH,H=GPX_SKETCH_HEIGHT,INSET=24;

export function fitGpxSketch(segments:ReadonlyArray<ReadonlyArray<readonly [number,number,...unknown[]]>>) {
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  for(const segment of segments)for(const [lng,lat] of segment){
    west=Math.min(west,lng);east=Math.max(east,lng);south=Math.min(south,lat);north=Math.max(north,lat);
  }
  const empty=!Number.isFinite(west);
  const midX=empty?0:(west+east)/2,midY=empty?0:(south+north)/2;
  const cos=Math.max(.01,Math.cos(midY*Math.PI/180));
  const scale=empty?1:Math.min((W-2*INSET)/Math.max((east-west)*cos,1e-6),(H-2*INSET)/Math.max(north-south,1e-6));
  const project=(lng:number,lat:number):[number,number]=>[W/2+(lng-midX)*cos*scale,H/2-(lat-midY)*scale];
  const unproject=(x:number,y:number):[number,number]=>[midX+(x-W/2)/(cos*scale),midY-(y-H/2)/scale];
  const lines=segments.filter(segment=>segment.length>1).map(segment=>segment
    .map(([lng,lat],i)=>(i?'L':'M')+project(lng,lat).map(x=>x.toFixed(2)).join(',')).join(' '));
  return {project,unproject,lines};
}
