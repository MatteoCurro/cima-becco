import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {editorialSeedId,readEditorialSeed} from '../src/lib/atlasEditorialSeed.mjs';
import {projectEditorialSupplements} from './atlas_v2_editorial_supplements.mjs';
import {editorialPhotoCredit,mergeEditorialPhotoCredits,writeEditorialPhotoCredits} from './atlas_v2_photo_credits.mjs';
const raw='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=';
const bytes=Buffer.from(raw,'base64'),sha=createHash('sha256').update(bytes).digest('hex');
const entity={path:'/borghi/fixture/',name:'Fixture & place',kind:'settlement',id:'osm:node:1'};
const source='https://commons.wikimedia.org/wiki/File:Fixture.jpg';
const license='https://creativecommons.org/licenses/by/4.0/';
const photo=()=>({sha256:sha,mime:'image/png',bytes:bytes.length,role:'cover',author:'Author <name>',license:'CC-BY-4.0',caption:'Independent caption only',topos:[],credit:{source_url:source,license_url:license,original_name:'Fixture.jpg',changes:'Resized'}});
const media='/media/atlas-editorial/'+sha+'.png';
const base={schemaVersion:'1.0',generatedAt:'2027-01-01',photoCredits:[{kind:'gym',name:'Existing gym',entityUrl:'/palestre/example/',sourceUrl:'https://example.test/',mediaUrl:'/existing.jpg',author:'Existing author',licence:'own-authorized'}],textCredits:[{sourceId:'existing'}],counts:{total:1,textTotal:1,byType:{gym:1}}};
test('real editorial projection writes photo, exact structured credit and distinct caption, then updates both central credit outputs',()=>{
 const root=mkdtempSync(join(tmpdir(),'editorial-credit-test-'));
 try{
  mkdirSync(join(root,'data/atlas'),{recursive:true});mkdirSync(join(root,'fonti-e-crediti'),{recursive:true});
  writeFileSync(join(root,'data/atlas/editorial-catalog-v1.json'),JSON.stringify({rows:[{identity:{kind:entity.kind,id:entity.id},path:entity.path,name:entity.name}]}));
  writeFileSync(join(root,'data/atlas/credits-v1.json'),JSON.stringify(base));
  writeFileSync(join(root,'fonti-e-crediti/index.html'),'<main><span data-editorial-credit-total>1</span><!-- cb-editorial-photo-credits --></main>');
  mkdirSync(join(root,entity.path.slice(1)),{recursive:true});
  const dossier=join(root,entity.path.slice(1),'index.html');
  writeFileSync(dossier,'<head><title>Fixture</title></head><body><main>Prerender</main></body>');
  const description='Pubblicato </script><script>window.injected=true</script>';
  const plan={requests:[{entity_id:'fixture',kind:entity.kind,atlas_id:entity.id,legacy_content:{description,draft_only:'MAI PUBBLICO'},editorial_snapshot:{relations:[],photos:[photo(),{...photo(),role:'gallery'}]}}]};
  const projection=projectEditorialSupplements(plan,[{entity_id:'fixture',kind:entity.kind,atlas_id:entity.id}],{[sha]:raw},root);
  assert.equal(projection.photos,1);
  const dossierHtml=readFileSync(dossier,'utf8');
  assert.match(dossierHtml,/<main>Prerender<\/main>/);
  assert.doesNotMatch(dossierHtml,/<script>window.injected|MAI PUBBLICO/);
  const seed=dossierHtml.match(new RegExp('<script id="'+editorialSeedId+'" type="application/json">([^<]+)</script>'))[1];
  const node={getAttribute:()=> 'application/json',textContent:seed};
  assert.equal(readEditorialSeed(node,entity.path).description,description);
  assert.equal(readEditorialSeed(node,'/borghi/another/'),null);
  assert.deepEqual(readFileSync(join(root,media.slice(1))),bytes);
  const shardDir=join(root,'data/atlas/editorial-v2'),shard=JSON.parse(readFileSync(join(shardDir,readdirSync(shardDir)[0]),'utf8'));
  const published=shard.rows[entity.path].photos[0];
  assert.equal(published.caption,'Independent caption only');
  assert.equal(published.credit.sourceUrl,source);assert.equal(published.credit.licenseUrl,license);
  assert.equal(writeEditorialPhotoCredits(root,projection.photoCredits),1);
  const manifest=JSON.parse(readFileSync(join(root,'data/atlas/credits-v1.json'),'utf8'));
  assert.equal(manifest.counts.total,2);assert.equal(manifest.counts.textTotal,1);assert.deepEqual(manifest.textCredits,base.textCredits);
  assert.equal(manifest.photoCredits.filter(p=>p.editorialPhoto).length,1);
  const credit=manifest.photoCredits.find(p=>p.editorialPhoto);
  assert.equal(credit.photoTitle,'Fixture.jpg');assert.equal(credit.mediaUrl,media);assert.equal(credit.sourceUrl,source);assert.equal(credit.licenceUrl,license);
  const html=readFileSync(join(root,'fonti-e-crediti/index.html'),'utf8');
  assert.ok(html.includes('data-editorial-credit-total>2</span>'));assert.ok(html.includes('Author &lt;name&gt;'));assert.ok(html.includes(source));assert.ok(html.includes(media));assert.ok(html.includes(license));
  assert.ok(!html.includes('Independent caption only'));
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('reject inconsistent structured provenance and do not invent legacy source URLs',()=>{
 for(const patch of [{source_url:'https://other.example/file'},{license_url:'https://creativecommons.org/licenses/by-sa/4.0/'},{original_name:''}]){
  const p=photo();Object.assign(p.credit,patch);assert.throws(()=>editorialPhotoCredit(entity,p,media));
 }
 const p=photo();delete p.credit;
 const credit=editorialPhotoCredit(entity,p,media);
 assert.equal(credit.sourceUrl,null);assert.equal(credit.licenceUrl,license);assert.equal(credit.mediaUrl,media);
 assert.throws(()=>mergeEditorialPhotoCredits(base,[credit,{...credit,author:'Different author'}]));
});
test('not-yet-materialized media must never receive central photo attribution',()=>{
 const root=mkdtempSync(join(tmpdir(),'editorial-credit-missing-'));
 try{
  mkdirSync(join(root,'data/atlas'),{recursive:true});mkdirSync(join(root,'fonti-e-crediti'),{recursive:true});
  writeFileSync(join(root,'data/atlas/credits-v1.json'),JSON.stringify(base));
  writeFileSync(join(root,'fonti-e-crediti/index.html'),'<span data-editorial-credit-total>1</span><!-- cb-editorial-photo-credits -->');
  assert.throws(()=>writeEditorialPhotoCredits(root,[editorialPhotoCredit(entity,photo(),media)]),/not materialized/);
  assert.deepEqual(JSON.parse(readFileSync(join(root,'data/atlas/credits-v1.json'),'utf8')),base);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('C2C credit stays in central register with exact history link and unchanged photo licence',()=>{
 const s={...entity,kind:'summit',path:'/cime/fixture/',id:'c2c:waypoint:11'};
 const p=photo();p.license='CC-BY-SA-3.0';p.credit={source_url:'https://www.camptocamp.org/images/123/fr/',license_url:'https://creativecommons.org/licenses/by-sa/3.0/',original_name:'Peak view',changes:null};
 const c=editorialPhotoCredit(s,p,media);assert.equal(c.attributionUrl,'https://www.camptocamp.org/images/history/123/fr');assert.equal(c.photoTitle,'Peak view');assert.equal(c.licence,'CC-BY-SA-3.0');
 assert.throws(()=>editorialPhotoCredit(entity,p,media));assert.throws(()=>editorialPhotoCredit(s,{...p,credit:{...p.credit,source_url:'https://evil.test/image.jpg'}},media));
});

test('C2C frozen snapshot without structured credit fails closed; complete snapshot materializes with central attribution',()=>{
 const root=mkdtempSync(join(tmpdir(),'editorial-c2c-snapshot-'));
 try{
  const path='/cime/fixture/',id='c2c:waypoint:11',sourceUrl='https://www.camptocamp.org/images/123/fr/';
  const p={...photo(),license:'CC-BY-SA-3.0',caption:''};
  p.credit={source_url:sourceUrl,license_url:'https://creativecommons.org/licenses/by-sa/3.0/',original_name:'Peak view',changes:null};
  mkdirSync(join(root,'data/atlas'),{recursive:true});mkdirSync(join(root,'fonti-e-crediti'),{recursive:true});mkdirSync(join(root,path.slice(1)),{recursive:true});
  writeFileSync(join(root,'data/atlas/editorial-catalog-v1.json'),JSON.stringify({rows:[{identity:{kind:'summit',id},path,name:'Fixture peak'}]}));
  writeFileSync(join(root,'data/atlas/credits-v1.json'),JSON.stringify(base));
  writeFileSync(join(root,'fonti-e-crediti/index.html'),'<span data-editorial-credit-total>1</span><!-- cb-editorial-photo-credits -->');
  const dossier=join(root,path.slice(1),'index.html');
  writeFileSync(dossier,'<head><title>Fixture peak</title></head><body><main>Prerender</main></body>');
  const request={entity_id:'fixture',kind:'summit',atlas_id:id,legacy_content:{description:'Public peak'},editorial_snapshot:{track:null,relations:[],photos:[p]}};
  const incomplete={...p};delete incomplete.credit;
  assert.throws(()=>projectEditorialSupplements({requests:[{...request,editorial_snapshot:{...request.editorial_snapshot,photos:[incomplete]}}]},[request],{[sha]:raw},root),/Missing original licence evidence/);
  const projected=projectEditorialSupplements({requests:[request]},[request],{[sha]:raw},root);
  assert.deepEqual(readFileSync(join(root,media.slice(1))),bytes);
  assert.equal(writeEditorialPhotoCredits(root,projected.photoCredits),1);
  const credit=JSON.parse(readFileSync(join(root,'data/atlas/credits-v1.json'),'utf8')).photoCredits.find(c=>c.editorialPhoto);
  assert.equal(credit.sourceUrl,sourceUrl);assert.equal(credit.attributionUrl,'https://www.camptocamp.org/images/history/123/fr');assert.equal(credit.photoTitle,'Peak view');assert.equal(credit.licence,'CC-BY-SA-3.0');assert.equal(credit.author,p.author);
  const seed=readFileSync(dossier,'utf8').match(new RegExp('<script id="'+editorialSeedId+'" type="application/json">([^<]+)</script>'))[1];
  const published=readEditorialSeed({getAttribute:()=> 'application/json',textContent:seed},path).photos[0];
  assert.equal(published.caption,'');assert.equal(published.credit.sourceUrl,sourceUrl);
 }finally{rmSync(root,{recursive:true,force:true});}
});
