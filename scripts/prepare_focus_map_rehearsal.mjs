/** Offline bridge for already-reviewed Focus scenes. No activation or file writes. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function prepareFocusMapRehearsal(calendar,sourceRoutes){
  if(calendar?.schemaVersion!=='home-territory-pilot-calendar-v2'||
    calendar.policy!=='offline-preview-only-not-approved-for-publication'||!Array.isArray(calendar.days)||
    !Array.isArray(sourceRoutes?.routes))throw Error('Servono calendario Focus revisionato e archivio itinerari.');
  const source=new Map();
  for(const row of sourceRoutes.routes){
    if(source.has(row.slug))throw Error('Slug sorgente duplicato: '+row.slug);
    source.set(row.slug,row.coordinates);
  }
  return {...calendar,days:calendar.days.map(day=>({...day,scene:{...day.scene,entities:day.scene.entities.map(e=>{
    if(e.kind!=='route')return e;
    const slug=e.geometryRef?.slug, coordinates=source.get(slug);
    if(e.geometryRef?.kind!=='published_route_coordinates'||e.id!=='route:'+slug||
      !coordinates||coordinates.length!==e.geometryVertices||hash(coordinates)!==e.geometrySha256)
      throw Error('La geometria esatta approvata non corrisponde: '+String(slug));
    return {...e,mapGeometrySha256:hash(coordinates.map(([lng,lat])=>[lng,lat]))};
  })}}))};
}

export function focusRehearsalBrowserPayload(rehearsal){
  const scenes=rehearsal.days.map(day=>day.scene);
  if(rehearsal.timezone!=='Europe/Rome'||scenes.length!==9||
    new Set(scenes.map(scene=>scene?.id)).size!==9||
    !scenes.every(scene=>typeof scene?.id==='string'))
    throw Error('Il pacchetto Focus richiede nove scene distinte in Europe/Rome.');
  return {schemaVersion:'home-focus-pilot-map-v2',timezone:'Europe/Rome',scenes};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [calendar,routes,option,...extra]=process.argv.slice(2);
  if(!calendar||!routes||extra.length||(option&&option!=='--browser'))
    throw Error('Uso: node scripts/prepare_focus_map_rehearsal.mjs <calendario> <routes.json> [--browser]');
  const read=p=>JSON.parse(readFileSync(p,'utf8'));
  const prepared=prepareFocusMapRehearsal(read(calendar),read(routes));
  console.log(JSON.stringify(option==='--browser'?focusRehearsalBrowserPayload(prepared):prepared,null,2));
}

