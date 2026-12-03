import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gymPositionCredit, verifyClimbingGyms, writeClimbingGymPages } from './climbing_gyms_v1.mjs';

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
  assert.equal(pages.filter(p=>p.jsonLd.geo).length,gyms.filter(g=>g.position && g.position.provider !== 'anncsu').length);
  const photoPages=pages.filter(p=>p.image);
  assert.equal(photoPages.length,gyms.filter(g=>g.media.some(m=>m.kind==='photo')).length);
  const salewa=photoPages.find(p=>p.path==='palestre/salewa-cube-bolzano-sud/');
  assert.match(salewa.body,/Emilio2005/);
  assert.match(salewa.body,/creativecommons.org\/licenses\/by-sa\/3.0/);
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

test('opening hours keep seasonal cases, split shifts, explicit closure and source', () => {
  const pages=[];
  writeClimbingGymPages({file,site:'https://example.com',page:x=>pages.push(x),escape:s=>String(s),crumbs:()=>''});
  assert.match(pages.find(p=>p.path==='palestre/b-side-torino/').body,/Sabato \(ottobre–maggio\): 12:30–19:00/);
  assert.match(pages.find(p=>p.path==='palestre/double-dyno-cagliari/').body,/Domenica: Chiuso/);
  assert.doesNotMatch(pages.find(p=>p.path==='palestre/arena-boulder-arco/').body,/Orari di apertura/);
  const copy=structuredClone(fixture);
  const gym=copy.gyms.find(x=>x.slug==='double-dyno-cagliari');
  gym.openingHours.week[0].intervals=[{opens:'09:00',closes:'12:00'},{opens:'14:00',closes:'19:00'}];
  assert.doesNotThrow(()=>verifyClimbingGyms(copy));
  gym.openingHours.week[0].intervals[1].opens='11:00';
  assert.throws(()=>verifyClimbingGyms(copy),/orari/);
  gym.openingHours.week[0].intervals[1].opens='14:00';
  gym.openingHours.source='https://example.com/not-the-gym';
  assert.throws(()=>verifyClimbingGyms(copy),/orari/);
});

test('explicit split shift is retained on a published draft dossier',()=>{
  const pages=[];
  writeClimbingGymPages({file,site:'https://example.com',page:x=>pages.push(x),escape:s=>String(s),crumbs:()=>''});
  assert.match(pages.find(p=>p.path==='palestre/lacrux-climbing-siderno/').body,/Sabato: 10:00–13:00 · 17:00–20:00/);
});

test('position sources remain distinct; ANNCSU requires a dated original snapshot and civic ID', () => {
  const copy = structuredClone(fixture);
  const position = {
    lat: 45.4056962, lng: 11.0215392, provider: 'anncsu', precision: 'address',
    release: '2026-11-02', source: 'https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json',
    accessId: '12345', surveyMethod: 4, license: 'CC BY 4.0',
  };
  copy.gyms[0].position = position;
  assert.doesNotThrow(() => verifyClimbingGyms(copy));
  assert.match(gymPositionCredit(position), /Posizione del civico/);
  assert.match(gymPositionCredit(position), /ANNCSU/);
  assert.match(gymPositionCredit(position), /creativecommons\.org\/licenses\/by\/4\.0/);
  assert.doesNotMatch(gymPositionCredit(position), /OpenStreetMap/);
  assert.match(gymPositionCredit(fixture.gyms.find(g => g.position && g.position.provider !== 'anncsu').position), /OpenStreetMap/);
  for (const patch of [
    {release: '2026-09-15'}, {provider:'google'}, {source:'https://example.com/any'},
    {license:'ODbL'}, {precision:'entrance'}, {accessId:''}, {surveyMethod:6}, {lat:12,lng:43},
  ]) {
    copy.gyms[0].position = {...position,...patch};
    assert.throws(() => verifyClimbingGyms(copy), /posizione/);
  }
});

test('preview integrates all 28 verified civic addresses without replacing venue pins', () => {
  const gyms=verifyClimbingGyms(fixture);
  assert.equal(gyms.length,213);
  assert.equal(gyms.filter(g=>g.position?.provider==='anncsu').length,28);
  assert.equal(gyms.filter(g=>g.position&&g.position.provider!=='anncsu').length,4);
});
