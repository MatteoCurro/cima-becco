import test from 'node:test';
import assert from 'node:assert/strict';
import { brandedTitle, buildPageMetadata, snippet } from './page_metadata_v1.mjs';

test('normalizes only the site suffix, without repeating Cima Becco',()=>{
  assert.equal(brandedTitle('Monte Grappa · hillGPX'),'Monte Grappa · Cima Becco');
  assert.equal(brandedTitle('Monte Grappa | Cima Becco'),'Monte Grappa · Cima Becco');
  assert.equal(brandedTitle('Cima Becco'),'Cima Becco');
});
test('route metadata uses documented metrics only and avoids promising GPX without geometry',()=>{
  const base={path:'route/example/',title:'Esempio | Cima Becco',description:'Passaggio nell’abetaia.'};
  const known=buildPageMetadata({...base,seo:{kind:'route',name:'Sentiero del Bosco',hasGeometry:true,distanceM:2480,gainM:192}});
  assert.equal(known.title,'Sentiero del Bosco · GPX · Cima Becco');
  assert.match(known.description,/2,5 km/);
  assert.match(known.description,/192 m di dislivello positivo stimato/);
  const sparse=buildPageMetadata({...base,seo:{kind:'route',name:'Sentiero del Bosco',hasGeometry:false,distanceM:-1}});
  assert.doesNotMatch(sparse.title+' '+sparse.description,/GPX| km|dislivello/);
});
test('gym metadata distinguishes an actual boulder offering and does not invent price or facilities',()=>{
  const r=buildPageMetadata({path:'palestre/demo/',title:'Demo',description:'Percorsi su pannelli inclinati.',
    seo:{kind:'gym',name:'Demo',city:'Feltre',disciplines:['boulder']}});
  assert.equal(r.title,'Demo · Feltre · palestra boulder · Cima Becco');
  assert.match(r.description,/Demo a Feltre offre boulder/);
  assert.doesNotMatch(r.description,/tariffe|lead|corda/);
});
test('climbing routes disambiguate by actual parent/site and preserve original factual description',()=>{
  const a=buildPageMetadata({path:'falesie/andalo/vie/demo/',title:'Demo',description:'Una via di grado 6a.',
    seo:{kind:'climbing',name:'Demo',site:'Andalo',parent:'Settore Alto',recordKind:'route'}});
  assert.equal(a.title,'Via di arrampicata Demo · Andalo · Settore Alto · Cima Becco');
  assert.equal(a.description,'Una via di grado 6a.');
});
test('metadata engine cannot change page publication control',()=>{
  const r=buildPageMetadata({path:'laghi/identificati/lago-xy/',title:'Lago XY',description:'Posizione e fonte.',
    noindex:true,canonical:'https://example.com/canonical',
    jsonLd:{'@graph':[{'@type':'WebPage',name:'Lago XY'}]}});
  assert.deepEqual(Object.keys(r).sort(),['description','title']);
  assert.match(r.title,/Lago XY/);
});
test('snippets are clean and bounded, with intentional truncation',()=>{
  assert.equal(snippet('  Un <em>bosco</em>   alpino.  '),'Un bosco alpino.');
  const r=snippet('Una montagna con '+('una bella sequenza di cenge panoramiche e ricche di flora '.repeat(7)));
  assert(r.length<=162);
  assert(r.endsWith('…'));
  assert.doesNotMatch(r,/\s…/);
});

test('conflicting route names can be distinguished by true mapped length',()=>{
  const base={path:'route/example/',title:'Sentiero Italia',description:'Dati della fonte.',seo:{
    kind:'route',name:'Sentiero Italia',hasGeometry:true,duplicateName:true,distanceM:12540,loop:true}};
  assert.match(buildPageMetadata(base).title,/anello di 12,5 km/);
  assert.doesNotMatch(buildPageMetadata({...base,seo:{...base.seo,duplicateName:false}}).title,/12,5 km/);
});
