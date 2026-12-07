import test from 'node:test';
import assert from 'node:assert/strict';
import {publicTrail,publicPilotRow,stageCaiPublicCatalog} from './stage_cai_public_catalog_v1.mjs';

const route=(id)=>({slug:'osm-hiking-'+id,sourceUrl:'https://www.openstreetmap.org/relation/'+id});
const confirmed=new Set([7064261]);
test('only exact CAI-confirmed legacy trail identities are visible',()=>{
  assert.equal(publicTrail(route(7064261),confirmed),true);
  assert.equal(publicTrail(route(42),confirmed),false);
  assert.equal(publicTrail({...route(7064261),sourceUrl:route(42).sourceUrl},confirmed),false);
});
test('dedicated ferrata and editorial paths are not reclassified',()=>{
  for(const slug of ['osm-ferrata-15','colodri-colt','tappa-si-p11'])
    assert.equal(publicTrail({slug},confirmed),true);
});
test('topographic pilot keeps the same CAI decision, with ferrata data untouched',()=>{
  assert.equal(publicPilotRow(['old','osm-hiking-42'],confirmed),false);
  assert.equal(publicPilotRow(['cai','osm-hiking-7064261'],confirmed),true);
  assert.equal(publicPilotRow(['pat','colodri-colt'],confirmed),true);
});
test('no change when no release is configured',()=>{
  assert.equal(stageCaiPublicCatalog({release:'/tmp/__no_cai_release__.json'}),null);
});
