/** Verified GPX replacement keeps canonical identity and source metadata.
 * Old POIs, GPX URL and derived elevation are not valid for a changed geometry. */
const licenses=new Set(['own-authorized','CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0','ODbL-1.0']);
export function projectTrack(original,projection,track){
 if(!track||!licenses.has(track.license)||typeof track.author!=='string'||!track.author.trim()||track.author.length>200||!/^[a-f0-9]{64}$/.test(track.sha256)||!Number.isInteger(track.revision)||track.revision<1)throw Error('Missing track attribution');
 const p=projection;
 if(!p||!Array.isArray(p.coordinates)||p.coordinates.length<2||p.coordinates.length>250000||p.coordinates.some(c=>!Array.isArray(c)||c.length!==3||!c.every(Number.isFinite)||c[0]<5||c[0]>20||c[1]<35||c[1]>49)||![p.distanceM,p.gainM,p.lossM].every(n=>Number.isInteger(n)&&n>=0)||typeof p.elevationAvailable!=='boolean'||typeof p.loop!=='boolean')throw Error('Invalid verified track projection');
 if(original.proposalKind)throw Error('A proposed composite loop requires a new route identity, not GPX replacement');
 const result={...original,coordinates:p.coordinates,distanceM:p.distanceM,gainM:p.gainM,lossM:p.lossM,elevationAvailable:p.elevationAvailable,loop:p.loop,venueSlugs:[],editorialTrack:{author:track.author,license:track.license,sha256:track.sha256,revision:track.revision,caption:typeof track.caption==='string'?track.caption.slice(0,600):''}};
 for(const k of ['stops','waterSources','titleLandmark','elevationEstimatedAt','elevationSource','recordedAt','gpxUrl','downloads','photos'])delete result[k];
 return result;
}
export function extendTrackTile(manifest,slug,coordinates){
 const id=manifest.lookup[slug],tile=manifest.tiles.find(x=>x.id===id);
 if(!tile||!Array.isArray(tile.bbox)||tile.bbox.length!==4)throw Error('Route tile identity missing');
 for(const [lon,lat] of coordinates){
  tile.bbox[0]=Math.min(tile.bbox[0],lat);tile.bbox[1]=Math.min(tile.bbox[1],lon);
  tile.bbox[2]=Math.max(tile.bbox[2],lat);tile.bbox[3]=Math.max(tile.bbox[3],lon);
 }
}
