import type {CustomLayerInterface, Map as MlMap} from 'maplibre-gl';
import type {HomeMapWeather} from '../lib/homeMapWeather';

export const HOME_ATMOSPHERE='cbv1-home-satellite-atmosphere';
type Tone=[number,number,number,number];
type Mix={tone:Tone;rain:number;snow:number;fog:number};
const clear:Mix={tone:[0,0,0,0],rain:0,snow:0,fog:0};
const tones:Record<HomeMapWeather['light'],Tone>={
 neutral:[0,0,0,0],day:[0,0,0,0],dawn:[.97*.21,.69*.21,.49*.21,.21],
 dusk:[.95*.24,.42*.24,.25*.24,.24],night:[.035*.31,.10*.31,.24*.31,.31],
};
function visual(data:HomeMapWeather|null):Mix{
 if(!data)return clear;
 const mix=data.lightMix;
 const tone=mix?tones.dawn.map((x,i)=>x*mix.dawn+tones.dusk[i]*mix.dusk+tones.night[i]*mix.night) as Tone:tones[data.light];
 return {tone,rain:+(data.mode==='rain'),snow:+(data.mode==='snow'),fog:+(data.mode==='fog')};
}
function tween(a:Mix,b:Mix,f:number):Mix{
 const mix=(x:number,y:number)=>x+(y-x)*f;
 return {tone:a.tone.map((x,i)=>mix(x,b.tone[i])) as Tone,rain:mix(a.rain,b.rain),snow:mix(a.snow,b.snow),fog:mix(a.fog,b.fog)};
}

const vertex=`#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
uniform float time;
uniform int drawMode;
out vec2 uv;
out float seed;
float hash(float n){return fract(sin(n*72.13)*3498.491);}
void main(){
 if(drawMode==0){
   uv=vec2(float((gl_VertexID << 1) & 2),float(gl_VertexID & 2));
   gl_Position=vec4(uv*2.-1.,0.,1.); seed=0.; return;
 }
 float i=float(gl_VertexID+1);seed=hash(i+503.);
 float depth=hash(i+43.);
 float snow=float(drawMode==2);
 float speed=mix(.72, .12, snow)*mix(.6,1.4,depth);
 vec2 p=vec2(fract(hash(i+5.) + time*mix(.09,.023,snow)+sin(time*.7+i)*.013*snow),
      fract(hash(i+25.)-time*speed));
 uv=p; gl_Position=vec4(p*2.-1.,0.,1.);
 gl_PointSize=mix(mix(12.,23.,depth),mix(2.5,6.6,depth),snow)*clamp(size.x/565.,.8,1.65);
}`;
const fragment=`#version 300 es
precision highp float;
precision highp int;
uniform vec4 tone;
uniform vec3 weather;
uniform int drawMode;
in vec2 uv;
in float seed;
out vec4 color;
void main(){
 if(drawMode==0){
   float veil=smoothstep(.04,1.,uv.y);
   float light=tone.a*mix(.45,1.,veil);
   float fog=weather.z*veil*veil*.31;
   color=vec4(tone.rgb*mix(.45,1.,veil)*(1.-fog)+vec3(.75,.82,.83)*fog, light*(1.-fog)+fog);
 }else{
   vec2 p=gl_PointCoord-.5;
   float mask=drawMode==2?1.-smoothstep(.17,.5,length(p)):
      (1.-smoothstep(.008,.066,abs(p.x+p.y*.23)))*(1.-smoothstep(.12,.5,abs(p.y)));
   float weight=drawMode==2?weather.y:weather.x;
   float opacity=mask*weight*mix(.24,.56,seed)*smoothstep(0.,.65,uv.y);
   color=vec4(vec3(.84,.92,.98)*opacity,opacity);
 }
}`;

function programFor(gl:WebGL2RenderingContext):WebGLProgram|null{
 const shaders:[number,string][]=[[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]];
 const program=gl.createProgram();
 if(!program)return null;
 for(const [kind,source] of shaders){
   const shader=gl.createShader(kind);
   if(!shader){gl.deleteProgram(program);return null;}
   gl.shaderSource(shader,source);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);gl.deleteProgram(program);return null;}
   gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null;}
 return program;
}

/** One native 2D layer between the terrain base and editorial stack, using
 * the map's own WebGL context. Only one veil draw and sparse GPU point sprites.
 * No frame updates while idle, invisible or in reduced-motion mode. */
export class HomeSatelliteAtmosphere implements CustomLayerInterface{
 readonly id=HOME_ATMOSPHERE;
 readonly type='custom' as const;
 readonly renderingMode='2d' as const;
 private map:MlMap|null=null;
 private program:WebGLProgram|null=null;
 private vao:WebGLVertexArrayObject|null=null;
 private uniforms:Record<string,WebGLUniformLocation|null>={};
 private from:Mix=clear;
 private target:Mix=clear;
 private elapsed=0;
 private firstFrame=0;
 private fadeFrames=0;
 private duration=0;
 private animationTime=0;
 private previous=0;
 private timer:number|undefined;
 private active=true;
 private observer:IntersectionObserver|null=null;
 private motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 private stateKey='';
 private requestedAt=0;
 private slowFrames=0;
 private quality:'full'|'limited'|'static'='full';
 private coolUntil=0;
 private retryFrame=false;
 private inView=true;
 private cssWidth=390;
 private measure=()=>{this.cssWidth=this.map?.getCanvas().clientWidth||390;};
 private wake=()=>{
   this.previous=0;
   this.requestedAt=0;
   if(this.timer!==undefined){clearTimeout(this.timer);this.timer=undefined;}
   if(this.active&&this.inView&&!document.hidden)this.map?.triggerRepaint();
 };
 private motionWake=()=>{this.publishQuality();this.wake();};
 setObservation(data:HomeMapWeather|null,active:boolean){
   const key=active?(data?data.light+':'+data.mode:'neutral'):'off';
   const target=active?visual(data):clear;
   const identity=key+':'+target.tone.map(n=>n.toFixed(3)).join(',');
   if(identity===this.stateKey)return;
   this.stateKey=identity;
   this.active=active;
   this.from=active?this.current():clear;
   this.target=target;
   this.elapsed=0;
   this.firstFrame=0;
   this.fadeFrames=0;
   this.duration=active?(data?650:420):0;
   this.map?.getContainer().setAttribute('data-home-atmosphere',key);
   this.publishQuality();
   this.wake();
   if(!active)this.map?.triggerRepaint(); // Remove the previous frame immediately.
 }
 private publishQuality(){
   this.map?.getContainer().setAttribute('data-home-atmosphere-quality',
     !this.active?'off':this.motion.matches?'reduced':this.quality);
 }
 private recordLatency(now:number){
   const start=this.requestedAt;
   this.requestedAt=0;
   if(!start||this.map?.isMoving()||this.elapsed<this.duration)return;
   const late=now-start>90;
   if(this.quality==='static'){
     if(now<this.coolUntil)return;
     // Keep the static frame on slow hardware; only a deliberately
     // infrequent repaint can re-enable the lower animation budget.
     this.coolUntil=now+28_000;
     if(!late&&this.retryFrame){
       this.quality='limited';
       this.slowFrames=0;
       this.publishQuality();
     }
     this.retryFrame=!late;
     return;
   }
   this.slowFrames=late?this.slowFrames+1:Math.max(0,this.slowFrames-1);
   if(this.slowFrames<3)return;
   this.slowFrames=0;
   this.quality=this.quality==='full'?'limited':'static';
   this.coolUntil=now+22_000;
   this.retryFrame=false;
   this.publishQuality();
 }
 private current(){
   const t=this.duration?Math.min(1,this.elapsed/this.duration):1;
   return this.motion.matches||t>=1?this.target:tween(this.from,this.target,t*t*(3-2*t));
 }
 onAdd(map:MlMap,gl:WebGLRenderingContext|WebGL2RenderingContext){
   this.map=map;
   this.measure();
   map.on('resize',this.measure);
   if(!('createVertexArray' in gl))return;
   this.program=programFor(gl);this.vao=gl.createVertexArray();
   if(this.program)for(const key of ['size','time','drawMode','tone','weather'])this.uniforms[key]=gl.getUniformLocation(this.program,key);
   document.addEventListener('visibilitychange',this.wake);
   this.motion.addEventListener('change',this.motionWake);
   if(typeof IntersectionObserver!=='undefined'){
     this.observer=new IntersectionObserver(rows=>{this.inView=rows.some(row=>row.isIntersecting);this.wake();});
     this.observer.observe(map.getContainer());
   }
 }
 onRemove(map:MlMap,gl:WebGLRenderingContext|WebGL2RenderingContext){
   if(this.timer!==undefined)clearTimeout(this.timer);
   document.removeEventListener('visibilitychange',this.wake);
   this.motion.removeEventListener('change',this.motionWake);
   this.observer?.disconnect();
   map.off('resize',this.measure);
   this.map?.getContainer().removeAttribute('data-home-atmosphere');
   this.map?.getContainer().removeAttribute('data-home-atmosphere-quality');
   if(this.program)gl.deleteProgram(this.program);
   if(this.vao&&'deleteVertexArray' in gl)gl.deleteVertexArray(this.vao);
   this.map=null;this.program=null;this.vao=null;this.timer=undefined;
 }
 render(gl:WebGLRenderingContext|WebGL2RenderingContext){
   if(!this.active||!this.program||!this.vao||!('bindVertexArray' in gl))return;
   const now=performance.now();
   this.recordLatency(now);
   const moving=!this.motion.matches&&this.inView&&!document.hidden;
   if(moving&&this.previous){
     // Count only frames the renderer can actually show. A slow terrain
     // paint or background tab must not skip the entire transition.
     const step=Math.min(65,Math.max(0,now-this.previous));
     if(this.elapsed<this.duration){
       if(!this.firstFrame)this.firstFrame=now;
       this.fadeFrames++;
       // Give at least one intermediate presentation to a throttled renderer,
       // then catch up after a long frame instead of keeping a stale scene.
       this.elapsed=this.fadeFrames>1&&now-this.firstFrame>1150
         ?this.duration:Math.min(this.duration,this.elapsed+step);
     }
     if(this.quality!=='static')this.animationTime=(this.animationTime+step/1000)%3600;
   }else if(this.motion.matches)this.elapsed=this.duration;
   this.previous=now;
   const w=this.current(),precip=w.rain>.001||w.snow>.001;
   if(moving&&!this.map?.isMoving()&&(precip||this.elapsed<this.duration)&&this.timer===undefined){
     const blending=this.elapsed<this.duration;
     const delay=blending?42:this.quality==='static'?Math.max(42,this.coolUntil-now):
       this.quality==='limited'?85:42;
     const expectedAt=now+delay;
     this.timer=window.setTimeout(()=>{
       this.timer=undefined;
       if(!this.active||!this.inView||document.hidden||this.motion.matches||this.map?.isMoving())return;
       this.requestedAt=expectedAt;
       this.map?.triggerRepaint();
     },delay);
   }
   if(!precip&&w.tone[3]<.001&&w.fog<.001)return;
   const previousVao=gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject|null;
   const depth=gl.isEnabled(gl.DEPTH_TEST);
   gl.disable(gl.DEPTH_TEST);
   gl.bindVertexArray(this.vao);gl.useProgram(this.program);
   gl.uniform2f(this.uniforms.size,gl.drawingBufferWidth,gl.drawingBufferHeight);
   gl.uniform1f(this.uniforms.time,this.motion.matches?0:this.animationTime);
   gl.uniform4fv(this.uniforms.tone,w.tone);gl.uniform3f(this.uniforms.weather,w.rain,w.snow,w.fog);
   if(w.tone[3]>.001||w.fog>.001){gl.uniform1i(this.uniforms.drawMode,0);gl.drawArrays(gl.TRIANGLES,0,3);}
   const count=this.cssWidth<700?74:125;
   if(w.rain>.001){gl.uniform1i(this.uniforms.drawMode,1);gl.drawArrays(gl.POINTS,0,count);}
   if(w.snow>.001){gl.uniform1i(this.uniforms.drawMode,2);gl.drawArrays(gl.POINTS,0,Math.round(count*.72));}
   gl.bindVertexArray(previousVao);
   if(depth)gl.enable(gl.DEPTH_TEST);
 }
}
