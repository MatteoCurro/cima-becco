import { readFile } from 'node:fs/promises';
import { describe,it,expect } from 'vitest';
import { trailTitleShape,suggestTrailTitle } from './trailTitleEvidence';
import { haversineM } from './elevation';

const directory=process.env.CB_TRAIL_SHAPE_SAMPLES;
const rows=[
  {id:'pietracamela',declared:'loop',start:'Pietracamela',via:'Prati di Tivo'},
  {id:'centocascate',declared:'loop'},
  {id:'cornogrande',declared:'loop'},
  {id:'fontevetica',declared:'return'},
  {id:'sangiuliano',declared:'return'},
  {id:'madonnafore',declared:'loop'},
  {id:'giro-del-lago-di-ledro_8175',declared:'loop'},
  {id:'trekking-al-rifugio-san-pietro_8482',declared:'return'},
] as const;
describe.skipIf(!directory)('read-only audit of public GPX samples, not a navigation gate',()=>{
  for(const row of rows)it(row.id,async()=>{
    const raw=await readFile(directory+'/'+row.id+'.gpx','utf8');
    expect(raw.toUpperCase()).not.toContain('<!DOCTYPE');
    const doc=new DOMParser().parseFromString(raw,'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const parts=Array.from(doc.getElementsByTagNameNS('*','trkseg'),seg=>
      Array.from(seg.getElementsByTagNameNS('*','trkpt'),n=>[Number(n.getAttribute('lon')),Number(n.getAttribute('lat'))] as const));
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every(part=>part.length>=2)).toBe(true);
    const d=(a:readonly [number,number],b:readonly [number,number])=>haversineM(a[0],a[1],b[0],b[1]);
    const distM=parts.reduce((sum,p)=>sum+p.slice(1).reduce((s,q,i)=>s+d(p[i],q),0),0);
    const maxJumpM=Math.max(...parts.flatMap(p=>p.slice(1).map((q,i)=>d(p[i],q))));
    const closureM=d(parts[0][0],parts.at(-1)!.at(-1)!);
    const geometry={scope:'complete' as const,parts};
    const observed=trailTitleShape(geometry);
    const preview=suggestTrailTitle({audience:'atlas',geometry,documentedShape:{value:row.declared,sourceId:row.id},places:[
      {sourceId:row.id+':start',name:'Punto di partenza documentato',role:'start',publicLabel:'general-area',witness:'reconciled'},
      {sourceId:row.id+':via',name:'Punto di passaggio documentato',role:'via',publicLabel:'general-area',witness:'reconciled'},
      {sourceId:row.id+':end',name:'Punto di arrivo documentato',role:'end',publicLabel:'general-area',witness:'reconciled'},
      {sourceId:row.id+':return',name:'Meta documentata',role:'turnaround',publicLabel:'general-area',witness:'reconciled'},
    ]});
    if(observed!==row.declared)expect(preview.kind).toBe('neutral');
    if(row.id.startsWith('giro-del-lago')||row.id.startsWith('trekking-al-rifugio'))expect(preview.kind).toBe(row.declared);
  });
});
