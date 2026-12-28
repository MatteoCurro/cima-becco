import {addProtocol} from 'maplibre-gl';
const PROTOCOL='cb-hybrid';let installed=false,worker:Worker|null=null,sequence=0;
const waiters=new Map<number,{resolve:(value:Uint8ClampedArray)=>void;reject:(reason:Error)=>void}>();
const demCache=new Map<string,Promise<ArrayBuffer>>(),skinCache=new Map<string,ArrayBuffer>();
function remember<T>(map:Map<string,T>,key:string,value:T,limit:number){map.delete(key);map.set(key,value);while(map.size>limit)map.delete(map.keys().next().value!);return value;}
function dem(z:number,x:number,y:number){const key=`${z}/${x}/${y}`,existing=demCache.get(key);if(existing)return existing;
 const result=fetch(`https://tiles.mapterhorn.com/${key}.webp`,{signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)throw Error('Rilievo non disponibile');return r.arrayBuffer();}).catch(error=>{demCache.delete(key);throw error;});return remember(demCache,key,result,32);}
function render(rgba:Uint8ClampedArray,metres:number):Promise<Uint8ClampedArray>{
 if(!worker){worker=new Worker(new URL('./hybridSkin.worker.ts',import.meta.url),{type:'module'});worker.onmessage=e=>{const pending=waiters.get(e.data.id);if(pending){waiters.delete(e.data.id);pending.resolve(e.data.rgba as Uint8ClampedArray);}};worker.onerror=()=>{for(const pending of waiters.values())pending.reject(Error('Carta del rilievo non disponibile'));waiters.clear();worker?.terminate();worker=null;};}
 const id=++sequence;return new Promise((resolve,reject)=>{waiters.set(id,{resolve,reject});worker!.postMessage({id,rgba,metres},[rgba.buffer]);});
}
async function compose(z:number,x:number,y:number,signal:AbortSignal){
 const nativeZ=Math.min(z,13),factor=2**(z-nativeZ),nativeX=Math.floor(x/factor),nativeY=Math.floor(y/factor);
 const [bytes,photo]=await Promise.all([dem(nativeZ,nativeX,nativeY),z>=10?fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,{signal}).then(r=>{if(!r.ok)throw Error('Immagine satellitare non disponibile');return r.blob();}):Promise.resolve(null)]);
 if(signal.aborted)throw new DOMException('Annullato','AbortError');
 const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/webp'})),canvas=document.createElement('canvas');canvas.width=canvas.height=256;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx){bitmap.close();throw Error('Carta del rilievo non disponibile');}
 const size=bitmap.width/factor;ctx.drawImage(bitmap,(x%factor)*size,(y%factor)*size,size,size,0,0,256,256);bitmap.close();
 const rgba=ctx.getImageData(0,0,256,256).data,lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/2**z))),metres=40075016.686*Math.cos(lat)/(2**z*256);
 const shaded=await render(rgba,metres);if(signal.aborted)throw new DOMException('Annullato','AbortError');
 const image=ctx.createImageData(256,256);image.data.set(shaded);ctx.putImageData(image,0,0);
 if(photo){const image=await createImageBitmap(photo);ctx.globalAlpha=.6;ctx.filter='saturate(.78) contrast(.96)';ctx.drawImage(image,0,0,256,256);image.close();ctx.globalAlpha=1;ctx.filter='none';}
 return await new Promise<ArrayBuffer>((resolve,reject)=>canvas.toBlob(blob=>blob?blob.arrayBuffer().then(resolve,reject):reject(Error('Carta non disponibile')),'image/webp',.88));
}
export function installHybridSkin(){if(installed)return;installed=true;addProtocol(PROTOCOL,async(request,controller)=>{
 const match=request.url.match(/^cb-hybrid:\/\/(\d+)\/(\d+)\/(\d+)\.webp$/);if(!match)throw Error('Tessera non valida');const key=request.url,cached=skinCache.get(key);if(cached)return {data:cached.slice(0)};
 const result=await compose(+match[1],+match[2],+match[3],controller.signal);remember(skinCache,key,result,96);return {data:result.slice(0)};
 });}
