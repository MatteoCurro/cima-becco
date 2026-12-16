import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {routeDataset,publicRouteRows,routePublicPath} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {gpxPath,routeGpx} from './c2c_route_pages.mjs';
const rows=publicRouteRows(JSON.parse(fs.readFileSync(join('dist/data',routeDataset),'utf8')));
const expected=process.env.C2C_ITINERARY_SHADOW==='1'?551:398;assert.equal(rows.length,expected);assert.equal(rows.filter(r=>r.kind==='itinerary').length,expected-398);assert.equal(rows.filter(r=>r.kind==='ski_tour').length,351);
const catalog=JSON.parse(fs.readFileSync('dist/data/atlas/editorial-catalog-v1.json','utf8'));
const credits=JSON.parse(fs.readFileSync('dist/data/atlas/credits-v1.json','utf8'));
const dossiers=JSON.parse(fs.readFileSync('dist/data/atlas/activity-dossiers-v1.json','utf8'));
assert.equal(dossiers.schema,'cimabecco.activity-dossiers.v1');assert.equal(dossiers.rows.length,expected);assert.equal(new Set(dossiers.rows.map(r=>r.path)).size,expected);
const byPath=new Map(dossiers.rows.map(r=>[r.path,r]));
for(const r of rows){
 const path=routePublicPath(r.kind,r.id,r.name),html=fs.readFileSync(join('dist',path.slice(1),'index.html'),'utf8');
 assert(html.includes('noindex,follow')&&html.includes('Scarica GPX')&&html.includes(gpxPath(r))&&html.includes('type="module"'));
 const detail=byPath.get(path);assert(detail);assert.equal(detail.id,r.id);assert.equal(detail.name,r.name);assert.equal(detail.gpxPath,'data/'+gpxPath(r));assert.equal(detail.distance,r.geometryFacts.distanceM);assert.equal(detail.gain,r.geometryFacts.elevationAvailable?r.geometryFacts.gainM:null);assert.equal(detail.loss,r.geometryFacts.elevationAvailable?r.geometryFacts.lossM:null);assert.deepEqual(detail.coordinate,r.segments[0][0].slice(0,2));assert(!('segments' in detail));
 assert.equal(fs.readFileSync(join('dist/data',gpxPath(r)),'utf8'),routeGpx(r));
 assert(catalog.rows.some(x=>x.path===path&&!x.archive&&x.identity?.kind===r.kind&&x.identity.id===r.id));
 assert(credits.textCredits.some(x=>x.sourceId===r.id&&x.entityUrl===path&&x.sourceUrl===r.source.historyUrl));
}
assert(fs.existsSync('dist/sci-alpinismo/index.html')&&fs.existsSync('dist/vie-alpinistiche/index.html'));
if(expected===551){assert(fs.existsSync('dist/itinerari/index.html'));const preview=rows.find(r=>r.id==='c2c:route:1341970');assert(preview);const target='build/itinerary-preview';fs.mkdirSync(target,{recursive:true});fs.copyFileSync(join('dist',routePublicPath(preview.kind,preview.id,preview.name).slice(1),'index.html'),join(target,'bocchetta-del-cantone.html'));fs.copyFileSync(join('dist/data',gpxPath(preview)),join(target,'bocchetta-del-cantone.gpx'));fs.writeFileSync(join(target,'README.txt'),'Anteprima privata del generatore del sito. Non pubblicata. Il link GPX nella pagina punta al futuro URL pubblico; il file GPX verificato è incluso separatamente. La mappa è una traccia schematica e non una certificazione di percorribilità.\n');fs.writeFileSync(join(target,'report.json'),JSON.stringify({published:false,itineraries:153,combinedDossiers:551,example:preview.id},null,2));}
assert(!fs.existsSync('dist/data/approved-delta.json')&&!fs.existsSync('dist/data/c2c-shadow-fixture.json'));
console.log(JSON.stringify({canonicalDossiers:rows.length,gpxVerified:rows.length,creditsVerified:rows.length,published:false}));
