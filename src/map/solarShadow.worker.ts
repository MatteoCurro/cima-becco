/// <reference lib="webworker" />
export {};
type Request = {grid: Float32Array; width:number; height:number; outWidth:number; outHeight:number; offsetX:number; offsetY:number; metres:number; azimuth:number; altitude:number};
// Adapted from the Cima Becco Mountain Engine v14: estimate terrain occlusion
// by sampling elevations towards the sun, up to 6 km from each ground point.
export function computeShadow(data:Request) {
  const {grid,width,height,outWidth,outHeight,offsetX,offsetY,metres,azimuth,altitude}=data;
  const pixels=new Uint8ClampedArray(outWidth*outHeight*4);
  const direction=azimuth*Math.PI/180, slope=Math.tan(altitude*Math.PI/180);
  const sx=Math.sin(direction), sy=-Math.cos(direction);
  const sample=(x:number,y:number)=>{
    const u=Math.floor(x),v=Math.floor(y);
    if(u<0||v<0||u+1>=width||v+1>=height)return NaN;
    const f=x-u,g=y-v;
    return (grid[v*width+u]*(1-f)+grid[v*width+u+1]*f)*(1-g)+
      (grid[(v+1)*width+u]*(1-f)+grid[(v+1)*width+u+1]*f)*g;
  };
  for(let y=0;y<outHeight;y++)for(let x=0;x<outWidth;x++){
    const px=x+offsetX,py=y+offsetY,ground=sample(px,py);
    let strength=altitude<=0?1:0;
    if(altitude>0&&Number.isFinite(ground)){
      let clearance=-Infinity;
      for(let d=metres;d<=6000;d+=Math.max(metres,Math.min(120,d*.07))){
        const h=sample(px+sx*d/metres,py+sy*d/metres);
        if(Number.isFinite(h))clearance=Math.max(clearance,(h-ground-1)/d-slope);
        if(clearance>.05)break;
      }
      strength=Math.max(0,Math.min(1,.5+clearance/.012));
    }
    const i=(y*outWidth+x)*4;
    pixels[i]=27;pixels[i+1]=45;pixels[i+2]=77;pixels[i+3]=Math.round(165*strength);
  }
  return pixels;
}
if(typeof self!=='undefined')self.onmessage=({data}:MessageEvent<Request>)=>{const pixels=computeShadow(data);self.postMessage(pixels,[pixels.buffer]);};
