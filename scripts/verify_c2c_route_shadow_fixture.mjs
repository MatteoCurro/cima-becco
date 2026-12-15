import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {routeDataset,publicRouteRows,routePublicPath} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {gpxPath,routeGpx} from './c2c_route_pages.mjs';
const rows=publicRouteRows(JSON.parse(fs.readFileSync(join('dist/data',routeDataset),'utf8')));
assert.equal(rows.length,398);assert.equal(rows.filter(r=>r.kind==='ski_tour').length,351);
const catalog=JSON.parse(fs.readFileSync('dist/data/atlas/editorial-catalog-v1.json','utf8'));
const credits=JSON.parse(fs.readFileSync('dist/data/atlas/credits-v1.json','utf8'));
for(const r of rows){
 const path=routePublicPath(r.kind,r.id,r.name),html=fs.readFileSync(join('dist',path.slice(1),'index.html'),'utf8');
 assert(html.includes('noindex,follow')&&html.includes('Scarica GPX')&&html.includes(gpxPath(r))&&!html.includes('type="module"'));
 assert.equal(fs.readFileSync(join('dist/data',gpxPath(r)),'utf8'),routeGpx(r));
 assert(catalog.rows.some(x=>x.path===path&&!x.archive&&x.identity?.kind===r.kind&&x.identity.id===r.id));
 assert(credits.textCredits.some(x=>x.sourceId===r.id&&x.entityUrl===path&&x.sourceUrl===r.source.historyUrl));
}
assert(fs.existsSync('dist/sci-alpinismo/index.html')&&fs.existsSync('dist/vie-alpinistiche/index.html'));
assert(!fs.existsSync('dist/data/approved-delta.json')&&!fs.existsSync('dist/data/c2c-shadow-fixture.json'));
console.log(JSON.stringify({canonicalDossiers:rows.length,gpxVerified:rows.length,creditsVerified:rows.length,published:false}));
