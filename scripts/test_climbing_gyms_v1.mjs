import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { verifyClimbingGyms, writeClimbingGymPages } from './climbing_gyms_v1.mjs';

const file = new URL('../public/data/atlas/climbing-gyms-v1.json',import.meta.url);
const fixture = JSON.parse(readFileSync(file,'utf8'));

test('public routes only for reviewed pilot, not for unverified candidates', () => {
  const pages = [];
  writeClimbingGymPages({ file, site:'https://example.com', page:x=>pages.push(x),
    escape:s=>String(s), crumbs:()=>'' });
  const gyms = verifyClimbingGyms(fixture);
  assert.ok(gyms.length >= 10);
  assert.equal(pages.length,gyms.length+1);
  assert.ok(pages.every(p=>p.noindex));
  assert.equal(pages.filter(p=>p.jsonLd.geo).length,gyms.filter(g=>g.position).length);
  const photoPages=pages.filter(p=>p.image);
  assert.equal(photoPages.length,1);
  assert.equal(photoPages[0].path,'palestre/salewa-cube-bolzano-sud/');
  assert.match(photoPages[0].body,/Emilio2005/);
  assert.match(photoPages[0].body,/creativecommons.org\/licenses\/by-sa\/3.0/);
  assert.match(pages.find(p=>p.path==='palestre/palaroccia-quarto/').body,/Via Viticella 98, Quarto/);
});

test('rejects duplicate IDs, unsafe URLs, unsupported media and guessed coordinates', () => {
  const duplicate = structuredClone(fixture); duplicate.gyms[1].id = duplicate.gyms[0].id;
  assert.throws(()=>verifyClimbingGyms(duplicate),/duplicato/);
  const unsafe = structuredClone(fixture); unsafe.gyms[0].sources[0] = 'javascript:alert(1)';
  assert.throws(()=>verifyClimbingGyms(unsafe),/fonti/);
  const fake = structuredClone(fixture); fake.gyms[0].position = {lat:45,lng:11};
  assert.throws(()=>verifyClimbingGyms(fake),/posizione/);
  const media = structuredClone(fixture); media.gyms[0].media = [{kind:'logo',url:'https://example.com/logo.png'}];
  assert.throws(()=>verifyClimbingGyms(media),/riuso/);
});
