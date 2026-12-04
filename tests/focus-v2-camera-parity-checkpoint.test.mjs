import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { atlasCameraFrame } from '../src/map/atlasCamera.ts';

test('known Focus rollout blocker: the stock home frame ignores lines when POIs exist',()=>{
  const data=JSON.parse(readFileSync(new URL('../docs/data/home-territories-v2-pilot-calendar-20261204.json',import.meta.url)));
  const {scene}=data.days.find(x=>x.scene.id==='territory-v2-3b7732e0c2ad5286');
  const naturalPoints=scene.entities.filter(x=>x.kind!=='route').map(({point:[lng,lat]})=>({lng,lat}));
  const [west,south,east,north]=scene.bbox;
  // Minimal synthetic line across the reviewed extrema, not a catalog track.
  const routes=[{coordinates:[[west,south],[east,north]]}];
  const home={
    places:[],kind:'borgo',naturalPoints,routes,naturalSourceLines:[],naturalPolygons:[],
    fitNaturalSourceLines:false,fitNaturalPoints:true,maxFitNaturalZoom:13,initialPointZoom:11.5,
  };
  const actual=atlasCameraFrame(home);
  assert.equal(actual.type,'bounds');
  assert.deepEqual(actual.bounds,[[11.559685,46.5356],[11.627083,46.567843]]);
  assert.deepEqual(atlasCameraFrame({...home,routes:[]}),actual);
  assert.deepEqual([[west,south],[east,north]],[[11.552004,46.5356],[11.635903,46.57144]]);
  assert(west<actual.bounds[0][0]&&east>actual.bounds[1][0]&&north>actual.bounds[1][1]);
});
