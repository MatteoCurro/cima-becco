import { readFile } from 'node:fs/promises';
import { describe,it,expect } from 'vitest';
import { trailTitleShape,suggestTrailTitle } from '../../src/lib/trailTitleEvidence';

const directory=process.env.CB_TRAIL_SHAPE_SAMPLES;
if(!directory)throw new Error('Set CB_TRAIL_SHAPE_SAMPLES to the directory of the eight GPX samples.');
const rows=[
  {id:'pietracamela',declared:'loop'},
  {id:'centocascate',declared:'loop'},
  {id:'cornogrande',declared:'loop'},
  {id:'fontevetica',declared:'return'},
  {id:'sangiuliano',declared:'return'},
  {id:'madonnafore',declared:'loop'},
  {id:'giro-del-lago-di-ledro_8175',declared:'loop'},
  {id:'trekking-al-rifugio-san-pietro_8482',declared:'return'},
] as const;
describe('read-only audit of public GPX samples, not a navigation gate',()=>{
  for(const row of rows)it(row.id,async()=>{
    const raw=await readFile(directory+'/'+row.id+'.gpx','utf8');
    expect(raw.toUpperCase()).not.toContain('<!DOCTYPE');
    const doc=new DOMParser().parseFromString(raw,'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const parts=Array.from(doc.getElementsByTagNameNS('*','trkseg'),seg=>
      Array.from(seg.getElementsByTagNameNS('*','trkpt'),n=>{
        const lon=n.getAttribute('lon'),lat=n.getAttribute('lat');
        expect(lon?.trim()).toBeTruthy();
        expect(lat?.trim()).toBeTruthy();
        const point=[Number(lon),Number(lat)] as const;
        expect(point.every(Number.isFinite)).toBe(true);
        return point;
      }));
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every(part=>part.length>=2)).toBe(true);
    const geometry={scope:'complete' as const,parts};
    const observed=trailTitleShape(geometry);
    const preview=suggestTrailTitle({audience:'atlas',geometry,documentedShape:{value:row.declared,sourceId:row.id},places:[
      {sourceId:row.id+':start',name:'Punto di partenza documentato',role:'start',publicLabel:'general-area',witness:'reconciled'},
      {sourceId:row.id+':via',name:'Punto di passaggio documentato',role:'via',publicLabel:'general-area',witness:'reconciled'},
      {sourceId:row.id+':end',name:'Punto di arrivo documentato',role:'end',publicLabel:'general-area',witness:'reconciled'},
      {sourceId:row.id+':return',name:'Meta documentata',role:'turnaround',publicLabel:'general-area',witness:'reconciled'},
    ]});
    const accepted=row.id.startsWith('giro-del-lago')||row.id.startsWith('trekking-al-rifugio');
    expect(preview.kind).toBe(accepted?row.declared:'neutral');
    if(accepted)expect(observed).toBe(row.declared);
    else expect(observed).not.toBe(row.declared);
  });
});
