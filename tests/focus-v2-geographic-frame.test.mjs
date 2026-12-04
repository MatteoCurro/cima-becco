import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { focusGeographicFrame } from '../src/map/focusGeographicFrame.ts';

const json = file => JSON.parse(readFileSync(new URL(file,import.meta.url)));
const calendar = json('../docs/data/home-territories-v2-pilot-calendar-20261204.json');
const published = json('../public/data/routes.json').routes;
const scene = id => calendar.days.find(item=>item.scene.id===id).scene;
const contains = ([[w,s],[e,n]],[x,y])=>w<=x&&x<=e&&s<=y&&y<=n;

test('Siusi: approved public routes are fully contained with the POI, with no geographic padding',()=>{
  const siusi=scene('territory-v2-3b7732e0c2ad5286');
  const points=siusi.entities.filter(e=>e.kind!=='route').map(e=>e.point);
  const routes=siusi.entities.filter(e=>e.kind==='route');
  const lines=routes.map(entity=>{
    const route=published.find(r=>r.slug===entity.geometryRef.slug);
    assert.equal(route.source,'curated');
    assert.equal(route.coordinates.length,entity.geometryVertices);
    assert.equal(createHash('sha256').update(JSON.stringify(route.coordinates)).digest('hex'),entity.geometrySha256);
    return {coordinates:route.coordinates};
  });
  const result=focusGeographicFrame({points,lines,fallbackCenter:siusi.point});
  assert.deepEqual(result,{type:'bounds',bounds:[[11.552004,46.5356],[11.635903,46.57144]],pointCount:5,vertexCount:74});
  for(const p of [...points,...lines.flatMap(l=>l.coordinates)]) assert.ok(contains(result.bounds,p));
  assert.deepEqual(focusGeographicFrame({points:points.toReversed(),lines:lines.map(({coordinates})=>({coordinates:coordinates.toReversed()})).toReversed()}),result);
  const oldBounds=[[11.559685,46.5356],[11.627083,46.567843]];
  assert.deepEqual(lines.map(l=>l.coordinates.filter(p=>!contains(oldBounds,p)).length),[14,36]);
});

test('Rifugio Puez: a scene without curated routes keeps its exact POI extent, ignoring an unused anchor',()=>{
  const puez=scene('territory-v2-02fa4200a5239042');
  assert.equal(puez.entities.filter(e=>e.kind==='route').length,0);
  const points=puez.entities.map(e=>e.point);
  const [w,s,e,n]=puez.bbox;
  assert.deepEqual(focusGeographicFrame({points,lines:[],fallbackCenter:[1,1]}),
    {type:'bounds',bounds:[[w,s],[e,n]],pointCount:points.length,vertexCount:0});
  assert.deepEqual(focusGeographicFrame({points:[],lines:[],fallbackCenter:[11,46]}),
    {type:'point',center:[11,46],source:'anchor',pointCount:0,vertexCount:0});
});

test('empty or invalid inputs explicitly fall back without inventing distance or clipping a route',()=>{
  assert.deepEqual(focusGeographicFrame({points:[],lines:[],fallbackCenter:[200,46]}),
    {type:'unavailable',reason:'empty'});
  assert.deepEqual(focusGeographicFrame({points:[[11,46],[11,46,99]],lines:[]}),
    {type:'point',center:[11,46],source:'content',pointCount:2,vertexCount:0});
  assert.deepEqual(focusGeographicFrame({points:[],lines:[{coordinates:[[11,46],[11,47]]}]}),
    {type:'bounds',bounds:[[11,46],[11,47]],pointCount:0,vertexCount:2});
  assert.deepEqual(focusGeographicFrame({points:[[11,46]],lines:[{coordinates:[[11,46],[NaN,47],[12,48]]}]}),
    {type:'unavailable',reason:'invalid-line'});
  assert.deepEqual(focusGeographicFrame({points:[],lines:[{coordinates:[[11,46]]}]}),
    {type:'unavailable',reason:'invalid-line'});
  assert.deepEqual(focusGeographicFrame({points:[[12,91]],lines:[]}),
    {type:'unavailable',reason:'invalid-point'});
  assert.deepEqual(focusGeographicFrame({points:[[179,1],[-179,2]],lines:[]}),
    {type:'unavailable',reason:'wrapped-longitudes'});
});
