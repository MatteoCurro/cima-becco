import test from 'node:test';
import assert from 'node:assert/strict';
import {approvedOverlay,previewRouteName} from '../scripts/stage_osm2cai_name_overlay_v1.mjs';
const a={osmId:32024,caiId:123,slug:'osm-hiking-32024',previous:'Sentiero 406',
  proposed:'Da Nervi a Monte Cordona · 406',sda:4,source:'https://osm2cai.cai.it/api/v2/hiking-route-osm/32024'};
const draft=(titleSuggestions)=>({schema:'atlas.osm2cai.crosswalk.audit.v1',published:false,titleSuggestions});
const old={slug:a.slug,activity:'hike',name:a.previous,coordinates:[[12,45],[12.1,45.1]],
  sourceUrl:'https://www.openstreetmap.org/relation/32024'};
test('only name changes; coordinates and URL are preserved',()=>{
  const next=previewRouteName(old,approvedOverlay(draft([a])));
  assert.deepEqual(next,{...old,name:a.proposed});assert.equal(next.coordinates,old.coordinates);
});
test('source mismatch, newly renamed route and different category remain unchanged',()=>{
  for(const record of [{...old,name:'Nuovo nome manuale'},{...old,sourceUrl:'https://www.openstreetmap.org/relation/1'},{...old,activity:'ferrata'}])
    assert.equal(previewRouteName(record,approvedOverlay(draft([a]))),record);
});
test('fails on unvalidated, duplicate or unsafe title evidence',()=>{
  for(const entries of [[{...a,sda:3}],[a,a],[{...a,proposed:'<img>'}]])
    assert.throws(()=>approvedOverlay(draft(entries)));
});
test('a very long title remains in review without truncation',()=>{
  assert.equal(approvedOverlay(draft([{...a,proposed:'x'.repeat(101)}])).size,0);
});
