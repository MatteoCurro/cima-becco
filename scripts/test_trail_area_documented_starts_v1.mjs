import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { documentedStageStarts, readDocumentedStageStarts } from './trail_area_documented_starts_v1.mjs';

const root='public/data';
const json=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
const c=()=>json('trekking-projects.json');
const a=json('alpine-places.json');
const b04=data=>data.projects.find(p=>p.slug==='sentiero-italia').documentedStages.find(s=>s.slug==='tappa-si-b04');
test('seleziona 4 partenze; il punto arriva dal rifugio, non dal primo vertice',()=>{
  const results=readDocumentedStageStarts(root);
  assert.deepEqual(results.map(r=>r.code),['SI B04','SI C18N','SI C19N','SI C21N']);
  assert.deepEqual([results[0].lng,results[0].lat],[12.008133,46.527734]);
  assert.notDeepEqual([results[0].lng,results[0].lat],json('trekking-tracks/sentiero-italia/tappa-si-b04.json').parts[0][0].slice(0,2));
});
test('un rifugio nominato senza ruolo di partenza non promuove la tappa',()=>{
  const data=c(); b04(data).accommodations[0].role='source_named_accommodation';
  assert.throws(()=>documentedStageStarts(data,a,json),/Partenza non riconciliata/);
});
test('tracciato in direzione inversa respinto anche con identità e fonte corrette',()=>{
  assert.throws(()=>documentedStageStarts(c(),a,path=>{
    const v=json(path); if(path.endsWith('tappa-si-b04.json'))v.parts.reverse().forEach(p=>p.reverse());
    return v;
  }),/Direzione della tappa/);
});
