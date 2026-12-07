import './test_gym_gallery_presentation_v1.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gymPositionCredit, verifyClimbingGyms, writeClimbingGymPages } from './climbing_gyms_v1.mjs';

const file = new URL('../public/data/atlas/climbing-gyms-v1.json',import.meta.url);
const fixture = JSON.parse(readFileSync(file,'utf8'));

test('public routes only for reviewed pilot, not for unverified candidates', () => {
  const pages = [];
  writeClimbingGymPages({dynamicGallery:true, file, site:'https://example.com', page:x=>pages.push(x),
    escape:s=>String(s), crumbs:()=>'' });
  const gyms = verifyClimbingGyms(fixture);
  assert.ok(gyms.length >= 10);
  assert.equal(pages.length,gyms.length+1);
  assert.ok(pages.every(p=>p.noindex));
  assert.equal(pages.filter(p=>p.jsonLd.geo).length,gyms.filter(g=>g.position && g.position.provider !== 'anncsu').length);
  assert.ok(pages.every(p=>!p.image), 'Use the neutral site image in social cards');
  const salewa=pages.find(p=>p.path==='palestre/salewa-cube-bolzano-sud/');
  assert.doesNotMatch(salewa.body,/parete-archivio-2012-01|Emilio2005/);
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
  writeClimbingGymPages({dynamicGallery:true,file,site:'https://example.com',page:x=>pages.push(x),escape:s=>String(s),crumbs:()=>''});
  assert.match(pages.find(p=>p.path==='palestre/b-side-torino/').body,/Sabato \(ottobre–maggio\): 12:30–19:00/);
  assert.match(pages.find(p=>p.path==='palestre/double-dyno-cagliari/').body,/Domenica: Chiuso/);
  assert.doesNotMatch(pages.find(p=>p.path==='palestre/block3-rovereto/').body,/Orari di apertura/);
  assert.match(pages.find(p=>p.path==='palestre/arena-boulder-arco/').body,/Domenica: 10:30–19:30/);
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
  writeClimbingGymPages({dynamicGallery:true,file,site:'https://example.com',page:x=>pages.push(x),escape:s=>String(s),crumbs:()=>''});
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

test('verified launch guarantees reviewed coverage and preserves distinct map attribution', () => {
  const gyms=verifyClimbingGyms(fixture);
  assert.ok(gyms.length>=255);
  assert.ok(gyms.filter(g=>g.position?.provider==='anncsu').length>=91);
  assert.ok(gyms.filter(g=>g.position&&g.position.provider!=='anncsu').length>=4);
});

test('admission prices are optional, source-checked, expressed in cents and rendered without inventing media', () => {
  const copy = structuredClone(fixture);
  const gym = copy.gyms.find(g => g.slug === 'salewa-cube-bolzano-sud');
  const source = gym.sources[0];
  gym.admissionPrices = {currency:'EUR',checkedOn:'2026-12-03',source,options:[
    {type:'single',label:'Ingresso intero',amountCents:1250},
    {type:'child',label:'Bambini',amountCents:0,notes:'Solo nella fascia dichiarata'},
  ]};
  gym.media.push({kind:'logo',url:'https://example.test/logo.png',source:'https://example.test/provenienza',author:'Logo test',
    license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',subjectVerified:true,reuseAllowed:true});
  assert.doesNotThrow(()=>verifyClimbingGyms(copy));
  for (const patch of [
    {source:'https://example.test/senza-fonte'}, {currency:'USD'}, {checkedOn:'2026-02-31'}, {options:[]},
    {options:[{type:'single',label:'Ingresso',amountCents:12.5}]},
    {options:[{type:'single',label:'Ingresso',amountCents:-10}]},
    {options:[{type:'unknown',label:'Ingresso',amountCents:1250}]},
  ]) {
    const bad=structuredClone(copy);
    const row=bad.gyms.find(g=>g.id===gym.id);
    row.admissionPrices={...row.admissionPrices,...patch};
    assert.throws(()=>verifyClimbingGyms(bad),/tariffe/);
  }
  const temp=mkdtempSync(join(tmpdir(),'cima-gym-admission-'));
  try {
    const path=join(temp,'data.json');
    writeFileSync(path,JSON.stringify(copy));
    const pages=[];
    writeClimbingGymPages({dynamicGallery:true,file:path,site:'https://example.test',page:x=>pages.push(x),
      escape:s=>String(s),crumbs:()=>''});
    const result=pages.find(p=>p.path==='palestre/'+gym.slug+'/');
    assert.match(result.body,/Logo di Salewa/);
    assert.equal(result.image, null);
    assert.match(result.body,/Ingresso intero: 12,50\s*€/);
    assert.match(result.body,/Bambini: 0,00\s*€/);
    assert.match(result.body,/Tariffe ufficiali/);
    const other=pages.find(p=>p.path==='palestre/arena-boulder-arco/');
    if (!copy.gyms.find(g=>g.slug==='arena-boulder-arco').admissionPrices) assert.doesNotMatch(other.body,/Ingressi e prezzi/);
    assert.ok(pages.every(p=>!p.body.includes('openstreetmap.org/search?')&&!p.body.includes('openstreetmap.org/?mlat=')));
    assert.ok(pages.every(p=>p.noindex));
  } finally { rmSync(temp,{recursive:true,force:true}); }
});

test('MoveLab retains old public permalink and typed official price data',()=>{
  const moving=verifyClimbingGyms(fixture).find(g=>g.id==='it-gym-0075');
  assert.equal(moving.slug,'sportler-climbing-center-silea');
  assert.equal(moving.name,'MoveLab Climbing');
  assert.equal(moving.position.license,'ODbL');
  assert.deepEqual(moving.admissionPrices.options.find(o=>o.label==='Giornaliero adulti'),
    {type:'single',label:'Giornaliero adulti',amountCents:1600});
  assert.equal(moving.admissionPrices.source,'https://movelab-climbing.it/');
});

test('verified self-hosted gym photos stay in their own folder and share the cover/gallery ordering', () => {
  const copy = structuredClone(fixture);
  const gym = copy.gyms.find(g => g.slug === 'salewa-cube-bolzano-sud');
  const cover = gym.media.find(m => m.kind === 'photo');
  copy.gyms.find(g => g.slug === 'double-dyno-cagliari').media = [];
  const venuePhoto = { ...cover, url: '/media/gyms/' + gym.slug + '/parete-nord.webp',
    author: 'Credito seconda foto', caption: 'Parete nord' };
  gym.media = [cover, { ...cover }, venuePhoto];
  const dir = mkdtempSync(join(tmpdir(), 'gym-gallery-'));
  try {
    const dataFile = join(dir,'catalog.json');
    writeFileSync(dataFile, JSON.stringify(copy));
    const pages = [];
    writeClimbingGymPages({dynamicGallery:true,file:dataFile, site:'https://example.com', page:x=>pages.push(x), escape:String, crumbs:()=>''});
    const dossier = pages.find(x=>x.path==='palestre/'+gym.slug+'/');
    assert.equal(dossier.image, null);
    assert.ok(!dossier.body.includes(cover.url));
    assert.doesNotMatch(dossier.body, /Galleria fotografica|parete-nord\.webp|Credito seconda foto/);
    assert.doesNotMatch(pages.find(x=>x.path==='palestre/double-dyno-cagliari/').body, /Galleria fotografica/);
    gym.media = [venuePhoto];
    writeFileSync(dataFile, JSON.stringify(copy));
    const localPages = [];
    writeClimbingGymPages({dynamicGallery:true,file:dataFile, site:'https://example.com', page:x=>localPages.push(x), escape:String, crumbs:()=>''});
    assert.equal(localPages.find(x=>x.path===dossier.path).image, null);
    for (const patch of [
      {url:'/media/gyms/another-gym/parete.webp'}, {url:'/media/gyms/'+gym.slug+'/../parete.webp'},
      {url:'/media/gyms/'+gym.slug+'/%2E%2E.webp'}, {url:'/media/gyms/'+gym.slug+'/parete.webp?x=1'},
      {url:'/media/gyms/'+gym.slug+'/parete.webp\n'}, {url:'/media/gyms/'+gym.slug+'/parete.svg'}, {url:'//external.invalid/photo.webp'},
      {url:'https://user:pass@example.com/parete.webp'}, {kind:'logo'}, {source:'javascript:alert(1)'},
      {licenseUrl:'http://example.com'}, {reuseAllowed:false}, {subjectVerified:false},
    ]) {
      gym.media = [{...venuePhoto, ...patch}];
      assert.throws(()=>verifyClimbingGyms(copy), /riuso/);
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('local brand assets use only the logo slot and cannot become the cover', () => {
  const copy = structuredClone(fixture);
  const gym = copy.gyms.find(g => g.slug === 'salewa-cube-bolzano-sud');
  const cover = gym.media.find(m => m.kind === 'photo');
  const logo = {...cover, kind:'logo', url:'/media/gyms/'+gym.slug+'/logo.webp',
    license:'Uso su Cima Becco autorizzato', licenseUrl:'https://www.cimabecco.it/media/gyms/diritti.html',
    author:'Credito del marchio', caption:'Logo ufficiale'};
  gym.media.unshift(logo);
  assert.equal(verifyClimbingGyms(copy).length, copy.gyms.length);
  const dir = mkdtempSync(join(tmpdir(), 'gym-local-logo-'));
  try {
    const dataFile = join(dir,'catalog.json');
    writeFileSync(dataFile, JSON.stringify(copy));
    const pages = [];
    writeClimbingGymPages({dynamicGallery:true,file:dataFile, site:'https://example.com', page:x=>pages.push(x), escape:String, crumbs:()=>''});
    const dossier = pages.find(x=>x.path==='palestre/'+gym.slug+'/');
    assert.equal(dossier.image, null);
    assert.ok(dossier.body.includes(logo.url));
    assert.match(dossier.body, /Credito del marchio/);
    gym.media[0]={...logo,kind:'photo'};
    assert.throws(()=>verifyClimbingGyms(copy), /riuso/);
    gym.media[0]={...logo,url:'/media/gyms/altro/logo.webp'};
    assert.throws(()=>verifyClimbingGyms(copy), /riuso/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('approved self-hosted gym files exist, are WebP, and preserve the photo credit', () => {
  const sourceProof=JSON.parse(readFileSync(new URL('../docs/data/palestre-media-locali-commons.json',import.meta.url), 'utf8'));
  const localPhotos=fixture.gyms.flatMap(gym => gym.media.filter(item => item.url.startsWith('/media/gyms/')));
  assert.ok(localPhotos.length>=6);
  assert.ok(fixture.gyms.find(g=>g.slug==='salewa-cube-bolzano-sud').media.filter(item=>item.kind==='photo'&&item.url.startsWith('/media/gyms/')).length>=3);
  assert.equal(new Set(localPhotos.map(item=>item.url)).size,localPhotos.length);
  for (const expected of sourceProof.records) {
    const item=localPhotos.find(photo=>photo.url===expected.url);
    assert.ok(item,expected.url);
    for(const field of ['source','author','license','licenseUrl','changes','subjectVerified','reuseAllowed']) {
      assert.equal(item[field],expected[field],expected.url);
    }
    const bytes=readFileSync(new URL('../public'+item.url,import.meta.url));
    assert.equal(bytes.length,expected.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected.sha256);
  }
  for (const item of localPhotos) {
    const bytes=readFileSync(new URL('../public'+item.url,import.meta.url));
    assert.equal(bytes.toString('ascii',0,4),'RIFF',item.url);
    assert.equal(bytes.toString('ascii',8,12),'WEBP',item.url);
    assert.ok(item.author.trim().length && item.license.trim().length && item.licenseUrl.startsWith('https://'),item.url);
  }
});

test('editorial OFF preserves catalog gym cover, static photos and their credit (default)',()=>{
  const pages=[];
  writeClimbingGymPages({file: new URL('../public/data/atlas/climbing-gyms-v1.json',import.meta.url),
    site:'https://example.test',page:x=>pages.push(x),escape:String,crumbs:()=>''});
  const king=pages.find(p=>p.path==='palestre/king-rock-verona/');
  assert.match(king.image,/^https:\/\/example\.test\/media\/gyms\/king-rock-verona\//);
  assert.match(king.body,/Galleria fotografica/);
  assert.match(king.body,/Uso su Cima Becco autorizzato/);
});
