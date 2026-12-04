import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { makeCalendar, previewSceneForInstant, reconcile } from '../scripts/prepare_home_territory_calendar_v2.mjs';
import { collect } from '../scripts/audit_home_territories_v2.mjs';

const root=resolve(import.meta.dirname,'..');
const output=JSON.parse(readFileSync(new URL('../docs/data/home-territories-v2-pilot-calendar-20261204.json',import.meta.url)));
const review=JSON.parse(readFileSync(new URL('../docs/data/home-territories-v2-visual-sample-20261204.json',import.meta.url))).review;
const dist=process.env.CB_PILOT_DIST;

test('inert preview has nine distinct days; holds never rotate in, no hidden grade boost',()=>{
  assert.equal(output.checkedCandidates,12);
  assert.equal(output.days.length,9);
  assert.equal(new Set(output.days.map(x=>x.scene.id)).size,9);
  assert.deepEqual(Object.fromEntries(['hold','hold_preview','review'].map(s=>[s,output.excluded.filter(x=>x.status===s).length])),
    {hold:3,hold_preview:3,review:5});
  const excluded=new Set(output.excluded.map(x=>x.id));
  for (const {scene} of output.days) {
    assert.ok(!excluded.has(scene.id));
    const original=review.find(x=>x.id===scene.id);
    assert.deepEqual(scene.entities.map(({id,href,tier})=>({id,href,tier})),original.entities.map(({id,href,tier})=>({id,href,tier})));
    assert.ok(scene.independentEntities>=3 && scene.entities.length<=7 && scene.diameterKm<=8);
  }
  assert.equal(output.days[0].scene.entities.find(x=>x.kind==='gym').name,'Boulder Center Corvara');
  assert.equal(review.find(x=>x.id===output.days[1].scene.id).photoObserved,false);
  assert.deepEqual(output.days[2].scene.entities.filter(x=>x.kind==='route').map(x=>x.geometryVertices),[14,60]);
});
test('date selection uses Rome calendar boundaries and never wraps or invents a fallback',()=>{
  const pick=date=>previewSceneForInstant(output,new Date(date))?.title??null;
  assert.equal(pick('2026-12-04T22:59:59Z'),null);
  assert.equal(pick('2026-12-04T23:00:00Z'),'Rifugio Puez');
  assert.equal(pick('2026-12-05T23:00:00Z'),'SAN NICOLA');
  assert.equal(pick('2026-12-13T23:00:00Z'),null);
});
test('repeat the exact calendar using admitted rows and canonical HTML in an existing build',{skip:!dist},async()=>{
  assert.deepEqual(await makeCalendar(root,dist),output);
});
test('reject route truncation, changed tiers/dates and stale path evidence',{skip:!dist},async()=>{
  const {rows}=await collect(root,dist);
  const scene=output.days[2].scene;
  const route=scene.entities.find(e=>e.kind==='route');
  const held=output.days[0].scene.entities[0];
  assert.throws(()=>reconcile(review,rows.map(r=>r.id===route.id?{...r,geometry:r.geometry.slice(1)}:r),()=>{}),/geometria integrale/);
  assert.throws(()=>reconcile(review,rows.map(r=>r.id===held.id?{...r,tier:'G0'}:r),()=>{}),/stato/);
  assert.throws(()=>reconcile(review,rows,href=>{if(href===held.href)throw Error('dossier non disponibile');}),/dossier non disponibile/);
});
