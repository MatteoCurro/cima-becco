/// <reference lib="webworker" />
export {};
type Job={id:number;rgba:Uint8ClampedArray;metres:number};
// Palette and lighting adapted from Cima Becco Mountain Engine v14.
const ramp: Array<[number,[number,number,number]]>=[[0,[170,194,155]],[650,[173,194,150]],[1200,[176,193,149]],[1700,[198,203,164]],[2100,[223,216,182]],[2550,[223,208,184]],[3000,[211,203,193]],[3700,[235,232,224]],[4600,[248,247,243]]];
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
self.onmessage=({data}:MessageEvent<Job>)=>{const {id,rgba,metres}=data,w=256,rad=Math.PI/180,out=new Uint8ClampedArray(w*w*4);
 const sample=(x:number,y:number)=>{const i=(clamp(y,0,255)*w+clamp(x,0,255))*4;return rgba[i]*256+rgba[i+1]+rgba[i+2]/256-32768;};
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){const h=sample(x,y),dx=(sample(x+1,y)-sample(x-1,y))/(metres*(x===0||x===255?1:2)),dy=(sample(x,y+1)-sample(x,y-1))/(metres*(y===0||y===255?1:2));
  const slope=Math.atan(Math.hypot(dx,dy))/rad,n=Math.hypot(dx,dy,1),diff=(az:number,alt:number)=>Math.max(0,(-dx*Math.sin(az*rad)*Math.cos(alt*rad)+dy*Math.cos(az*rad)*Math.cos(alt*rad)+Math.sin(alt*rad))/n);
  const concavity=clamp((sample(x+3,y)+sample(x-3,y)+sample(x,y+3)+sample(x,y-3)-4*h)/(Math.max(1,metres)*12),-.35,.35);
  const light=clamp(.56+.64*(.72*diff(315,38)+.18*diff(45,48)+.10*diff(135,22))-.24*concavity,.26,1.16);
  let j=1;while(j<ramp.length-1&&ramp[j][0]<h)j++;const [a,ac]=ramp[j-1],[b,bc]=ramp[j],t=clamp((h-a)/(b-a),0,1),rock=clamp((slope-35)/22,0,1)*clamp((h-1400)/800,0,1),k=(y*w+x)*4;
  for(let c=0;c<3;c++){const base=(ac[c]+(bc[c]-ac[c])*t)*(1-rock)+[189,180,167][c]*rock;out[k+c]=clamp(base*light+(c===2?Math.max(0,1-light)*14:0),0,255);}out[k+3]=255;
 }
 self.postMessage({id,rgba:out},[out.buffer]);
};
