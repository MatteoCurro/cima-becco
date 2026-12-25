import jpeg from 'npm:jpeg-js@0.4.4';
import {normalizeImage} from './image.ts';
Deno.test('ricodifica il JPEG e rimuove EXIF',()=>{
 const raw=jpeg.encode({data:new Uint8Array([0,80,40,255]),width:1,height:1},80).data;
 const marker=new Uint8Array([255,225,0,10,69,120,105,102,0,0,1,2]);
 const input=new Uint8Array(raw.length+marker.length);input.set(raw.subarray(0,2));input.set(marker,2);input.set(raw.subarray(2),2+marker.length);
 let binary='';for(const byte of input)binary+=String.fromCharCode(byte);
 const result=normalizeImage(btoa(binary));
 if(new TextDecoder().decode(result).includes('Exif'))throw Error('EXIF presente');
 const decoded=jpeg.decode(result);if(decoded.width!==1||decoded.height!==1)throw Error('Dimensioni alterate');
});
Deno.test('rifiuta dati non JPEG',()=>{let rejected=false;try{normalizeImage(btoa('not an image'));}catch{rejected=true;}if(!rejected)throw Error('Dati non JPEG accettati');});
