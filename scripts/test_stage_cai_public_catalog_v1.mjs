import test from 'node:test';
import assert from 'node:assert/strict';
import {publicTrail,publicPilotRow,stageCaiPublicCatalog,validCaiBatchCount,reconcileCaiOverlap} from './stage_cai_public_catalog_v1.mjs';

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

test('rolling OSM and CAI batch overlap preserves identity and geometry while recovering an official name',()=>{
  const existing={...route(10579820),name:'Sentiero 101',coordinates:[[13.2,42.8,1800],[13.3,42.9,1900]],distanceM:2000};
  const incoming={...route(10579820),name:'Da Forca di Presta a Monte Vettore · 101',officialDescriptionUrl:'https://osm2cai.cai.it/api/v2/hiking-route-osm/10579820',coordinates:[[13.4,42.7,1700]],distanceM:1000};
  const scope=new Set([10579820]);
  const result=reconcileCaiOverlap(existing,incoming,scope);
  assert.equal(result.name,incoming.name);
  assert.equal(result.officialDescriptionUrl,incoming.officialDescriptionUrl);
  assert.equal(result.slug,existing.slug);
  assert.equal(result.coordinates,existing.coordinates);
  assert.equal(result.distanceM,existing.distanceM);
  const named={...existing,name:'Existing documented name'};
  assert.equal(reconcileCaiOverlap(named,incoming,scope),named);
  assert.equal(reconcileCaiOverlap(existing,incoming,new Set()),existing);
  assert.equal(reconcileCaiOverlap(existing,{...incoming,slug:'osm-hiking-123'},scope),existing);
  assert.equal(reconcileCaiOverlap(existing,{...incoming,officialDescriptionUrl:'https://example.com'},scope),existing);
});
