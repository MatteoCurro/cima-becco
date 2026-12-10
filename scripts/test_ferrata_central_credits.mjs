import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCentralCredits} from './build_source_credits.mjs';
import {readFileSync} from 'node:fs';
const approved=JSON.parse(readFileSync(new URL('../data/editorial/approved-source-credits-v1.json',import.meta.url))).entries;
const a=approved[0];
const reviewed=[{canonicalId:a.atlasId,slug:a.slug,name:'Via ferrata Simone Contessi',status:'published',qualityGate:'G2',seoIndexable:true,sourceId:'vieferrate:article:fixture',sourceUrl:'https://www.vieferrate.it/pag-relazioni/test.html',attribution:{sourceUrl:'https://www.vieferrate.it/pag-relazioni/test.html',author:'VieFerrate.it / autore indicato',licenceNote:'Rielaborazione editoriale'}}];
const build=s=>makeCentralCredits([],[],{},'',[],[],[],[],[],[],[],null,s);
test('attribuzioni puntuali centralizzate, licenza e cronologia conservate',()=>{
 const c=build({reviewed,approved});
 assert.equal(c.counts.textTotal,2);
 const row=c.textCredits.find(t=>t.sourceId===a.sourceId);
 assert.equal(row.entityUrl,'/ferrate/'+a.slug+'/');
 assert.equal(row.sourceUrl,a.attributionUrl);
 assert.equal(row.originalUrl,a.sourceUrl);
 assert.equal(row.licence,'CC BY-SA 3.0');
 assert.equal(row.licenceUrl,a.licenceUrl);
 assert.ok(row.adaptation);
 assert.ok(c.providers.some(p=>p.id==='vieferrate'));
 assert.ok(c.providers.some(p=>p.id==='camptocamp'));
});
test('attribuzione errata non deve essere pubblicata',()=>{
 assert.throws(()=>build({reviewed,approved:[{...a,sourceId:'camptocamp:route:42'}]}));
 assert.throws(()=>build({reviewed:[],approved}));
});
