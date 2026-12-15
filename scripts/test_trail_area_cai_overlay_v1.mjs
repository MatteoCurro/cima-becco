import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { includeCaiOverlayInTrailPilot } from './trail_area_cai_overlay_v1.mjs';

test('CAI overlay fills only the scoped cells; no new starts, gaps, or duplicate rows', (t) => {
  const root=mkdtempSync(join(tmpdir(),'trail-area-overlay-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const put=(name,data)=>writeFileSync(join(root,name),JSON.stringify(data));
  const read=(name)=>JSON.parse(readFileSync(join(root,name),'utf8'));
  const pilot='trail-search-pilot-v1/';
  const path='routes-tiles/it_42_13_900.json';
  mkdirSync(join(root,pilot)); mkdirSync(join(root,'routes-tiles'));
  put(pilot+'manifest.json',{version:1,degrees:.125,cells:{'104:336':null,'105:336':null},starts:[{slug:'known-start'}]});
  const route={slug:'osm-hiking-1',name:'Sentiero di prova',activity:'hike',coordinates:[[13.05,42.01],[13.2,42.01],[13.28,42.01]]};
  const outside={...route,slug:'osm-hiking-2',coordinates:[[14.01,42.01],[14.05,42.01]]};
  put('routes-manifest.json',{tiles:[{id:'it_42_13',files:[path]}],lookup:{'osm-hiking-1':'it_42_13','osm-hiking-2':'it_42_13'}});
  put('cai-new-trails-v1.json',[route,outside].map(({slug,name})=>({slug,name})));
  put(path,{routes:[route,outside]});
  assert.deepEqual(includeCaiOverlayInTrailPilot(root),{candidates:2,intersecting:1,added:2,changedCells:2});
  const m=read(pilot+'manifest.json');
  assert.deepEqual(m.starts,[{slug:'known-start'}]); assert.deepEqual(Object.keys(m.cells),['104:336','105:336']);
  for(const file of Object.values(m.cells)){
    const bytes=readFileSync(join(root,pilot,file));
    assert.ok(file.endsWith(createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.json'));
    const [row]=JSON.parse(bytes); assert.equal(row[0],'cai:osm-hiking-1'); assert.equal(row[1],route.slug);
    assert.equal(row[3],'trail');assert.equal(row.length,5);
  }
  assert.equal(includeCaiOverlayInTrailPilot(root).changedCells,0);
});

test('disabled dataset is a no-op, incomplete added CAI source fails closed',(t)=>{
  const root=mkdtempSync(join(tmpdir(),'trail-area-overlay-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  assert.equal(includeCaiOverlayInTrailPilot(root).candidates,0);
  mkdirSync(join(root,'trail-search-pilot-v1'));
  const put=(name,data)=>writeFileSync(join(root,name),JSON.stringify(data));
  put('trail-search-pilot-v1/manifest.json',{version:1,degrees:.125,cells:{'104:336':null}});
  put('routes-manifest.json',{tiles:[],lookup:{}});
  put('cai-new-trails-v1.json',[{slug:'osm-hiking-3'}]);
  assert.throws(()=>includeCaiOverlayInTrailPilot(root),/Incomplete CAI search overlay/);
});

test('rolling OSM overlap in a legacy shard remains searchable, preserving the existing pilot identity and geometry', (t) => {
  const root=mkdtempSync(join(tmpdir(),'trail-area-overlay-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const put=(name,data)=>writeFileSync(join(root,name),JSON.stringify(data));
  const read=(name)=>JSON.parse(readFileSync(join(root,name),'utf8'));
  const pilot='trail-search-pilot-v1/';
  const legacy='routes-tiles/it_42_13_000.json', fresh='routes-tiles/it_42_13_900.json';
  mkdirSync(join(root,pilot)); mkdirSync(join(root,'routes-tiles'));
  const route={slug:'osm-hiking-10579820',name:'Da Forca di Presta a Monte Vettore · 101',activity:'hike',coordinates:[[13.05,42.01],[13.2,42.01],[13.28,42.01]]};
  const other={...route,slug:'osm-hiking-2',name:'Nuovo sentiero'};
  const previous=['old:10579820',route.slug,'Sentiero 101','trail',[[[13.05,42.01],[13.1,42.01]]]];
  const oldFile='cell-104_336-000000000000.json';
  put(pilot+oldFile,[previous]);
  put(pilot+'manifest.json',{version:1,degrees:.125,cells:{'104:336':oldFile,'105:336':null},starts:[]});
  put('routes-manifest.json',{tiles:[{id:'it_42_13',files:[legacy,fresh]}],lookup:{[route.slug]:'it_42_13',[other.slug]:'it_42_13'}});
  put('cai-new-trails-v1.json',[route,other].map(({slug,name})=>({slug,name})));
  put(legacy,{routes:[route]}); put(fresh,{routes:[other]});
  assert.deepEqual(includeCaiOverlayInTrailPilot(root),{candidates:2,intersecting:2,added:3,changedCells:2});
  const m=read(pilot+'manifest.json');
  const rows=read(pilot+m.cells['104:336']);
  assert.equal(rows.filter(row=>row[1]===route.slug).length,1);
  assert.deepEqual(rows.find(row=>row[1]===route.slug),[previous[0],previous[1],route.name,previous[3],previous[4]]);
  assert.equal(includeCaiOverlayInTrailPilot(root).changedCells,0);
});
