import jpeg from 'npm:jpeg-js@0.4.4';
export const MAX_IMAGE_BYTES=2*1024*1024;
/** Decode and re-encode on the trusted server, dropping EXIF and other metadata. */
export function normalizeImage(input:unknown):Uint8Array{
 if(typeof input!=='string'||input.length>Math.ceil(MAX_IMAGE_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input))throw Error('Invalid');
 const raw=Uint8Array.from(atob(input),c=>c.charCodeAt(0));if(raw.length>MAX_IMAGE_BYTES||raw[0]!==255||raw[1]!==216)throw Error('JPEG required');
 const decoded=jpeg.decode(raw,{useTArray:true,maxResolutionInMP:3,maxMemoryUsageInMB:48});if(decoded.width<1||decoded.height<1||Math.max(decoded.width,decoded.height)>1600)throw Error('Dimensions');
 // jpeg-js exposes exifBuffer on the decoded object. Pass pixels and dimensions
 // explicitly: handing the decoded object back to encode would retain EXIF.
 const bytes=new Uint8Array(jpeg.encode({data:decoded.data,width:decoded.width,height:decoded.height},82).data);if(bytes.byteLength>MAX_IMAGE_BYTES)throw Error('Size');return bytes;
}
