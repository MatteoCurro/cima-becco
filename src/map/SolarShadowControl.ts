import type {IControl, Map as MlMap, CanvasSource} from 'maplibre-gl';
import {solarPosition} from './solarPosition';

const SOURCE='cb-solar-shadow-source', LAYER='cb-solar-shadow';
const TILE=96, RADIUS=6000, MAX_TILES=49;
type Grid={values:Float32Array;width:number;height:number;outWidth:number;outHeight:number;offsetX:number;offsetY:number;metres:number;coordinates:[[number,number],[number,number],[number,number],[number,number]]};
const toTile=(lng:number,lat:number,z:number):[number,number]=>{const n=2**z,p=Math.max(-85,Math.min(85,lat))*Math.PI/180;return [(lng+180)/360*n,(1-Math.asinh(Math.tan(p))/Math.PI)/2*n];};
const tileLat=(y:number,z:number)=>Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))*180/Math.PI;
const tileLng=(x:number,z:number)=>x/2**z*360-180;
function calendarNow(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,minutes:Number(p.hour)*60+Number(p.minute)};}
function romeTime(day:string,minutes:number){let utc=new Date(`${day}T${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}:00Z`);for(let i=0;i<2;i++){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(utc).map(x=>[x.type,x.value]));const rendered=Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);const wanted=Date.parse(`${day}T${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}:00Z`);utc=new Date(utc.getTime()+wanted-rendered);}return utc;}
async function readTile(z:number,x:number,y:number,signal:AbortSignal){
  const response=await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,{signal});
  if(!response.ok)throw Error('Dati del rilievo non disponibili.');
  const bitmap=await createImageBitmap(await response.blob());
  const canvas=document.createElement('canvas');canvas.width=TILE;canvas.height=TILE;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx){bitmap.close();throw Error('Rilievo non disponibile.');}
  ctx.drawImage(bitmap,0,0,TILE,TILE);bitmap.close();const rgba=ctx.getImageData(0,0,TILE,TILE).data;
  const values=new Float32Array(TILE*TILE);for(let i=0;i<values.length;i++)values[i]=rgba[4*i]*256+rgba[4*i+1]+rgba[4*i+2]/256-32768;
  return values;
}
async function loadGrid(map:MlMap,signal:AbortSignal):Promise<Grid>{
  if(map.getZoom()<10.5)throw Error('Avvicinati alla montagna per mostrare le ombre.');
  const bounds=map.getBounds();let z=Math.min(12,Math.floor(map.getZoom())),x0=0,x1=0,y0=0,y1=0,halo=0,tileMetres=0;
  for(;z>=10;z--){const a=toTile(bounds.getWest(),bounds.getNorth(),z),b=toTile(bounds.getEast(),bounds.getSouth(),z);x0=Math.floor(a[0]);y0=Math.floor(a[1]);x1=Math.floor(b[0])+1;y1=Math.floor(b[1])+1;tileMetres=40075016.686*Math.cos(map.getCenter().lat*Math.PI/180)/2**z;halo=Math.ceil(RADIUS/tileMetres);if((x1-x0+2*halo)*(y1-y0+2*halo)<=MAX_TILES)break;}
  if(z<10||x1<=x0||y1<=y0)throw Error('Area troppo ampia: avvicinati per vedere le ombre.');
  const nx=x1-x0,ny=y1-y0,width=(nx+2*halo)*TILE,height=(ny+2*halo)*TILE;
  const values=new Float32Array(width*height),jobs:Array<[number,number]>=[];
  for(let y=y0-halo;y<y1+halo;y++)for(let x=x0-halo;x<x1+halo;x++)jobs.push([x,y]);
  let next=0;await Promise.all(Array.from({length:Math.min(6,jobs.length)},async()=>{while(next<jobs.length){const [x,y]=jobs[next++];const pixels=await readTile(z,x,y,signal);for(let row=0;row<TILE;row++)values.set(pixels.subarray(row*TILE,(row+1)*TILE),((y-y0+halo)*TILE+row)*width+(x-x0+halo)*TILE);}}));
  return {values,width,height,outWidth:nx*TILE,outHeight:ny*TILE,offsetX:halo*TILE,offsetY:halo*TILE,metres:tileMetres/TILE,coordinates:[[tileLng(x0,z),tileLat(y0,z)],[tileLng(x1,z),tileLat(y0,z)],[tileLng(x1,z),tileLat(y1,z)],[tileLng(x0,z),tileLat(y1,z)]]};
}
export class SolarShadowControl implements IControl {
  constructor(private readonly baseLayerIds:Set<string>){}
  private root!:HTMLDivElement;private map!:MlMap;private button!:HTMLButtonElement;private panel!:HTMLDivElement;
  private date!:HTMLInputElement;private hour!:HTMLInputElement;private label!:HTMLOutputElement;private status!:HTMLParagraphElement;
  private abort:AbortController|null=null;private worker:Worker|null=null;private timer=0;private generation=0;private playing=false;private active=false;private grid:Grid|null=null;private canvas:HTMLCanvasElement|null=null;
  onAdd(map:MlMap){this.map=map;const root=this.root=document.createElement('div');root.className='maplibregl-ctrl cb-solar-control';
    root.innerHTML='<button type="button" class="cb-solar-toggle" aria-expanded="false" aria-pressed="false">☀ Sole e ombra</button><div class="cb-solar-panel" hidden><label>Data <input type="date" aria-label="Data del sole"></label><label>Ora <output></output><input type="range" min="0" max="1435" step="5" aria-label="Ora del sole"></label><div class="cb-solar-actions"><button type="button" data-action="now">Adesso</button><button type="button" data-action="play" aria-pressed="false">▶ Anima</button></div><div class="cb-solar-actions"><button type="button" data-action="close">Riduci</button><button type="button" data-action="off">Disattiva</button></div><p role="status">Ombre del terreno stimate.</p></div>';
    this.button=root.querySelector('.cb-solar-toggle')!;this.panel=root.querySelector('.cb-solar-panel')!;this.date=root.querySelector('input[type=date]')!;this.hour=root.querySelector('input[type=range]')!;this.label=root.querySelector('output')!;this.status=root.querySelector('p')!;
    const now=calendarNow();this.date.value=now.date;this.hour.value=String(Math.floor(now.minutes/5)*5);this.updateLabel();
    this.button.onclick=()=>{this.panel.hidden=!this.panel.hidden;this.button.setAttribute('aria-expanded',String(!this.panel.hidden));if(this.panel.hidden)this.stopPlay();else if(!this.active){this.active=true;this.button.classList.add('is-active');this.button.setAttribute('aria-pressed','true');this.schedule(0);}};
    root.querySelector<HTMLButtonElement>('[data-action=close]')!.onclick=()=>{this.stopPlay();this.panel.hidden=true;this.button.setAttribute('aria-expanded','false');};
    root.querySelector<HTMLButtonElement>('[data-action=off]')!.onclick=()=>{this.clear();this.panel.hidden=true;this.button.setAttribute('aria-expanded','false');};
    this.hour.oninput=()=>{this.stopPlay();this.updateLabel();this.schedule(250);};this.date.onchange=()=>{this.stopPlay();this.schedule(0);};
    root.querySelector<HTMLButtonElement>('[data-action=now]')!.onclick=()=>{this.stopPlay();const current=calendarNow();this.date.value=current.date;this.hour.value=String(Math.floor(current.minutes/5)*5);this.updateLabel();this.schedule(0);};
    root.querySelector<HTMLButtonElement>('[data-action=play]')!.onclick=()=>{if(this.playing){this.stopPlay();return;}this.playing=true;this.syncPlay();this.schedule(0);};
    for(const event of ['click','mousedown','touchstart','dblclick'])root.addEventListener(event,e=>e.stopPropagation());
    map.on('moveend',this.move);return root;
  }
  onRemove(){this.clear();this.map.off('moveend',this.move);this.root.remove();}
  private move=(event:unknown)=>{if((event as {terrainReanchor?:boolean})?.terrainReanchor)return;if(this.active){const box=this.map.getBounds(),corners=this.grid?.coordinates;const covered=Boolean(corners&&box.getWest()>=corners[0][0]&&box.getEast()<=corners[1][0]&&box.getNorth()<=corners[0][1]&&box.getSouth()>=corners[2][1]);if(!covered)this.grid=null;this.stopPlay();if(!covered&&this.map.getLayer(LAYER))this.map.setLayoutProperty(LAYER,'visibility','none');this.schedule(350);}};
  private updateLabel(){const n=Number(this.hour.value);this.label.textContent=`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;}
  private syncPlay(){const b=this.root.querySelector<HTMLButtonElement>('[data-action=play]')!;b.textContent=this.playing?'■ Ferma':'▶ Anima';b.setAttribute('aria-pressed',String(this.playing));}
  private stopPlay(){this.playing=false;this.syncPlay();}
  private clear(){this.active=false;this.button.classList.remove('is-active');this.button.setAttribute('aria-pressed','false');this.stopPlay();this.generation++;window.clearTimeout(this.timer);this.abort?.abort();this.worker?.terminate();this.abort=null;this.worker=null;this.grid=null;this.canvas=null;if(this.map.getLayer(LAYER))this.map.removeLayer(LAYER);if(this.map.getSource(SOURCE))this.map.removeSource(SOURCE);}
  private schedule(delay:number){this.generation++;window.clearTimeout(this.timer);this.abort?.abort();this.worker?.terminate();this.worker=null;const generation=this.generation;this.timer=window.setTimeout(()=>void this.render(generation),delay);}
  private async render(generation:number){
    this.abort=new AbortController();const signal=this.abort.signal;this.status.textContent='Calcolo delle ombre…';
    try{
      if(!this.date.value)throw Error('Scegli una data.');
      const grid=this.grid??await loadGrid(this.map,signal);if(signal.aborted||generation!==this.generation)return;this.grid=grid;
      const centre=this.map.getCenter(),position=solarPosition(romeTime(this.date.value,Number(this.hour.value)),centre.lat,centre.lng);
      const worker=this.worker=new Worker(new URL('./solarShadow.worker.ts',import.meta.url),{type:'module'});
      const pixels=await new Promise<Uint8ClampedArray>((resolve,reject)=>{worker.onmessage=e=>resolve(e.data as Uint8ClampedArray);worker.onerror=()=>reject(Error('Calcolo ombre non disponibile.'));signal.addEventListener('abort',()=>reject(new DOMException('Annullato','AbortError')),{once:true});worker.postMessage({grid:grid.values,width:grid.width,height:grid.height,outWidth:grid.outWidth,outHeight:grid.outHeight,offsetX:grid.offsetX,offsetY:grid.offsetY,metres:grid.metres,...position});});
      worker.terminate();if(this.worker===worker)this.worker=null;if(signal.aborted||generation!==this.generation)return;
      if(!this.canvas){this.canvas=document.createElement('canvas');this.canvas.id='cb-solar-shadow-canvas-'+Math.random().toString(36).slice(2);this.canvas.width=grid.outWidth;this.canvas.height=grid.outHeight;
        this.map.addSource(SOURCE,{type:'canvas',canvas:this.canvas,coordinates:grid.coordinates,animate:false});
        const first=this.map.getStyle().layers.find(layer=>!this.baseLayerIds.has(layer.id)&&layer.id!==LAYER)?.id;
        this.map.addLayer({id:LAYER,type:'raster',source:SOURCE,paint:{'raster-fade-duration':0,'raster-opacity':.8}},first);
      }else if(this.canvas.width!==grid.outWidth||this.canvas.height!==grid.outHeight){this.canvas.width=grid.outWidth;this.canvas.height=grid.outHeight;}
      const ctx=this.canvas.getContext('2d')!;const image=ctx.createImageData(grid.outWidth,grid.outHeight);image.data.set(pixels);ctx.putImageData(image,0,0);
      this.map.setLayoutProperty(LAYER,'visibility','visible');
      const source=this.map.getSource(SOURCE) as CanvasSource;source.setCoordinates(grid.coordinates);source.play();source.pause();this.map.triggerRepaint();
      this.status.textContent=position.altitude<=0?'Sole sotto l’orizzonte.':'Ombra del terreno stimata · raggio 6 km';
      if(this.playing){this.hour.value=String((Number(this.hour.value)+30)%1440);this.updateLabel();this.schedule(350);}
    }catch(error){if(!signal.aborted&&generation===this.generation){this.stopPlay();this.status.textContent=error instanceof Error?error.message:'Ombre non disponibili.';}}
  }
}
