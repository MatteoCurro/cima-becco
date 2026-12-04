/** Offline editorial rehearsal, never consumed by production. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bounds, collect } from './audit_home_territories_v2.mjs';
import { romeDay } from '../src/lib/homeEditorial.ts';

const samplePath='docs/data/home-territories-v2-visual-sample-20261204.json';
const sourceSha='714c37e15dd94a931af777404d27e4db79ff8aea';
const rehearsalStart='2026-12-05'; // Rehearsal slot, not a launch date.
const sequence=[
  'territory-v2-02fa4200a5239042', // first three match the private preview
  'territory-v2-4812f1c855383b40',
  'territory-v2-3b7732e0c2ad5286',
  'territory-v2-07ff03e47d7f53f8',
  'territory-v2-0ae43b57db30fbd8',
  'territory-v2-adb99994f90830a4',
  'territory-v2-2a8dbcc291c116ac',
  'territory-v2-40e07a5bfc735f80',
  'territory-v2-dc21ca64cdcac37e',
];
const holds={
  'territory-v2-03f1b48b1d461f8d':'Due allineamenti tecnici PAT interi; il renderer approvato non ne conserva ancora tipo e semantica. Non sostituire con pin o sentieri.',
  'territory-v2-163590557adf029c':'Il poligono originale del Lago di Landro non è supportato dalla preview congelata. Non sostituire con un pin.',
  'territory-v2-4b202732a1cc5df3':'Nella prova Chromium 390 px precedente il pin Brumano cadeva sotto i controlli zoom. Manca una nuova prova sulla camera ravvicinata approvata.',
};

function proveCanonical(dist,href) {
  if(!/^\/(?:[a-z0-9._%-]+\/){2}$/i.test(href) || /\.\.|%(?:00|2e|2f|5c)/i.test(href))
    throw new Error('Percorso dossier non ammesso: '+href);
  const html=readFileSync(join(dist,href.slice(1),'index.html'),'utf8');
  const canonical=html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["'][^>]*>/i)?.[1];
  if(!canonical || new URL(canonical).origin!=='https://www.cimabecco.it' || new URL(canonical).pathname!==href)
    throw new Error('Il dossier non dichiara il proprio permalink: '+href);
}
const sameNumber=(a,b)=>Math.abs(a-b)<1e-7;
const hash=data=>createHash('sha256').update(data).digest('hex');
const caseAudit = (t,status,reason)=>({id:t.id,title:t.title,status,reason});

export function reconcile(review,rows,canonical) {
  const sources=new Map();
  for(const row of rows) {
    const key=row.kind+'\0'+row.id+'\0'+row.href;
    if(sources.has(key)) throw new Error('Fonte ambigua: '+row.href);
    sources.set(key,row);
  }
  const verified=new Map();
  const hold=[];
  for(const t of review) {
    if(t.decision!=='candidate') {
      hold.push(caseAudit(t,t.decision,t.reason));
      continue;
    }
    const records=t.entities.map(member=>{
      const source=sources.get(member.kind+'\0'+member.id+'\0'+member.href);
      if(!source || source.tier!==member.tier || source.name!==member.name)
        throw new Error('Rivedere identità, nome o stato di '+t.title+' / '+member.href);
      canonical(source.href);
      if((source.geometry?.length??0)!==member.geometryVertices)
        throw new Error('Rivedere la geometria integrale di '+member.href);
      return source;
    });
    const independent=new Set(records.filter(r=>!['gym','cai'].includes(r.kind)).map(r=>r.groupId||r.id));
    if(independent.size<3 || records.length>7 || new Set(records.map(r=>r.id)).size!==records.length)
      throw new Error('Composizione non ammessa: '+t.title);
    const frame=bounds(records.flatMap(r=>[r.point,...(r.geometry??[])]));
    if(!frame.bbox.every((v,i)=>sameNumber(v,t.bbox[i])) || !sameNumber(t.diameterKm,frame.diameterKm) || frame.diameterKm>8)
      throw new Error('Inquadratura o soglia cambiata, nuova revisione obbligatoria: '+t.title);
    const anchor=records[0];
    if(hash(anchor.id).slice(0,16)!==t.id.slice('territory-v2-'.length))
      throw new Error('Ancora diversa da quella votata: '+t.title);
    const tRecord={
      id:t.id,anchorId:anchor.id,title:t.title,type:t.type,region:t.region,
      point:anchor.point,bbox:frame.bbox,diameterKm:frame.diameterKm,independentEntities:independent.size,
      entities:records.map(({id,name,kind,href,point,tier,geometry,geometryRef})=>({
        id,name,kind,href,point,tier,...(geometry?{geometryVertices:geometry.length,
          geometrySha256:hash(JSON.stringify(geometry)),...(geometryRef?{geometryRef}:{})}:{}),
      })),
    };
    verified.set(t.id,tRecord);
    if(holds[t.id]) hold.push({...caseAudit(t,'hold_preview',holds[t.id]),diameterKm:frame.diameterKm,entities:tRecord.entities});
  }
  if(verified.size!==12 || verified.size!==sequence.length+Object.keys(holds).length ||
    sequence.some(id=>!verified.has(id) || holds[id]) || new Set(sequence).size!==sequence.length)
    throw new Error('I 12 casi e i relativi hold richiedono un nuovo riesame editoriale.');
  return {ordered:sequence.map(id=>verified.get(id)),hold};
}

function civilDayNumber(day) {
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
  const value=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(value)||new Date(value).toISOString().slice(0,10)!==day)return null;
  return value/86400000;
}

/** Pure planning selector. Null means use the existing V1 home, never cycle. */
export function pilotSceneForInstant(calendar,instant,startDate=null) {
  const start=civilDayNumber(startDate);
  if(start===null||!(instant instanceof Date)||!Number.isFinite(instant.getTime())||
      calendar?.timezone!=='Europe/Rome'||calendar.days?.length!==sequence.length)return null;
  // Convert the Rome local date to a day number, not elapsed 24h windows.
  const day=civilDayNumber(romeDay(instant).key);
  if(day===null)return null;
  const index=day-start;
  return index>=0&&index<calendar.days.length?calendar.days[index]?.scene??null:null;
}

export function previewSceneForInstant(calendar,instant) {
  return pilotSceneForInstant(calendar,instant,calendar?.days?.[0]?.date);
}

export async function makeCalendar(root,dist) {
  const raw=readFileSync(join(root,samplePath));
  const sample=JSON.parse(raw);
  const {rows}=await collect(root,dist);
  const {ordered,hold}=reconcile(sample.review,rows,href=>proveCanonical(dist,href));
  const start=Date.parse(rehearsalStart+'T12:00:00Z');
  return {
    schemaVersion:'home-territory-pilot-calendar-v2',
    policy:'offline-preview-only-not-approved-for-publication',
    timezone:'Europe/Rome',
    source:{auditSha:sourceSha,reviewPath:samplePath,reviewSha256:hash(raw)},
    checkedCandidates:12,
    days:ordered.map((scene,i)=>({date:romeDay(new Date(start+i*86400000)).key,scene})),
    excluded:hold,
  };
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [root,dist,mode,instant,option,explicitStart,...extra]=process.argv.slice(2);
  const isPilot=mode==='--pilot-at';
  if(!root||!dist||extra.length||
      (mode&&(!['--at','--pilot-at'].includes(mode)||!Number.isFinite(Date.parse(instant))))||
      (isPilot&&!/(?:Z|[+-]\d{2}:\d{2})$/.test(instant??''))||
      (option&&(option!=='--start-date'||!isPilot||!explicitStart)))
    throw new Error('Uso: node scripts/prepare_home_territory_calendar_v2.mjs <checkout> <dist completo> '
      +'[--at <ISO instant> | --pilot-at <ISO instant con fuso> [--start-date YYYY-MM-DD]]');
  const calendar=await makeCalendar(resolve(root),resolve(dist));
  const result=isPilot?pilotSceneForInstant(calendar,new Date(instant),explicitStart)
    :mode?previewSceneForInstant(calendar,new Date(instant)):calendar;
  console.log(JSON.stringify(result,null,2));
}
