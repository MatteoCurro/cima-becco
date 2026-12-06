import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { localParts } from './trail_area_local_geometry_v1.mjs';

const ns='http://www.topografix.com/GPX/1/1';
const role='provincial_named_ferrata_alignment';
export const colodriCenter=[10.8913925,45.9272553];

export function readPilotFerrata(root, registryPath='src/data/ferrataPatMappedGpxV1.json'){
  const registry=JSON.parse(readFileSync(registryPath,'utf8'));
  const entry=registry.entries.find(row=>row.id==='cb-ferrata-0014'&&row.slug==='colodri-colt');
  if(registry.sourceRole!==role||registry.license!=='CC0-1.0'||registry.sourceAccuracyM!==50||
     entry?.filename!=='colodri-colt-o431b.gpx'||entry.number!=='O431B')throw new Error('GPX pilota non riconciliato');
  const bytes=readFileSync(join(root,'ferrata-gpx/pat-trentino-v1',entry.filename));
  if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('GPX pilota: verifica del file non riuscita');
  const dom=new JSDOM(bytes.toString('utf8'),{contentType:'application/xml'});
  try {
    const doc=dom.window.document;
    const tracks=[...doc.getElementsByTagNameNS(ns,'trk')];
    if(tracks.length!==1||tracks[0].getElementsByTagNameNS(ns,'type')[0]?.textContent!==role)throw new Error('Ruolo GPX pilota non valido');
    const parts=[...tracks[0].getElementsByTagNameNS(ns,'trkseg')].map(seg=>[...seg.getElementsByTagNameNS(ns,'trkpt')].map(node=>{
      const attrs=[node.getAttribute('lon'),node.getAttribute('lat')];
      const p=attrs.map(Number);
      if(attrs.some(a=>a===null||a.trim()==='')||!p.every(Number.isFinite)||p[0]<5||p[0]>20||p[1]<35||p[1]>48)
        throw new Error('Coordinate GPX pilota non valide');
      return p;
    }));
    if(!parts.length||parts.some(part=>part.length<2)||parts.reduce((n,part)=>n+part.length,0)!==entry.pointCount)
      throw new Error('Segmenti GPX pilota non validi');
    return {entry,parts};
  } finally {dom.window.close();}
}

export function ferrataPilotRow({entry,parts}, x, y){
  const found=localParts({segments:parts},x,y);
  return found.length?[entry.id,entry.slug,'Via ferrata dei Colodri','ferrata',found,role]:null;
}
