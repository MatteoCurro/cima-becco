import test from 'node:test';
import assert from 'node:assert/strict';
import {publicTrail,publicPilotRow,stageCaiPublicCatalog,validCaiBatchCount} from './stage_cai_public_catalog_v1.mjs';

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
test('new catalog overlay has independent, positively confirmed trail identities', async()=>{
  const {readFile}=await import('node:fs/promises');
  const data=(name)=>readFile(new URL('../data/osm2cai/'+name,import.meta.url),'utf8').then(JSON.parse);
  const scope=new Set(await data('confirmed-ids-v1.json'));
  const {gunzipSync}=await import('node:zlib');
  const first=await data('new-routes-v1.json');
  const followup=JSON.parse(gunzipSync(await readFile(new URL('../data/osm2cai/new-routes-v2.json.gz',import.meta.url))));
  assert.equal(first.length,19);
  assert.equal(followup.length,111);
  const added=[...first,...followup];
  assert.equal(new Set(added.map(r=>r.slug)).size,added.length);
  for(const route of added){
    assert.ok(publicTrail(route,scope));
    assert.equal(route.activity,'hike');
    assert.match(route.licence,/INFOMONT.*OpenStreetMap/);
    assert.ok(route.distanceM>=1000);
  }
});

test('bulk CAI publication accepts 400+ but refuses mini batches',()=>{
  for(const n of [0,19,111,250,399,400.5,'400',1201])assert.equal(validCaiBatchCount(n),false);
  for(const n of [400,499,500,700])assert.equal(validCaiBatchCount(n),true);
});
