import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {legacyPersonIdentity,legacyPersonIdentities,isLegacyPersonRequest} from '../supabase/functions/atlas-v2-private-queue-worker/legacy_person_catalog.mjs';
import {semanticPage} from './seo_semantics.mjs';
import {editorialSeedTag,readEditorialSeed} from '../src/lib/atlasEditorialSeed.mjs';
import {personPermalink} from '../src/lib/personPermalink.mjs';
import {catalogIdentity,editorialCatalogCategory} from '../src/lib/editorialCatalogRegistry.mjs';
import {selectPublicMountaineers,mountaineerRows,renderMountaineerDirectory} from './public_activity_directory.mjs';
const catalog=JSON.parse(readFileSync(new URL('../public/data/atlas/people-v1.json',import.meta.url),'utf8'));
const verified=selectPublicMountaineers(catalog.entities).filter(p=>legacyPersonIdentity('wikidata:'+p.qid));
test('exact existing public identity, minimal external payload, no structural source edits',()=>{
 assert.equal(verified.length,Object.keys(legacyPersonIdentities).length);
 assert.equal(verified.length,91);
 for(const p of verified){
  const id='wikidata:'+p.qid,identity=legacyPersonIdentity(id);
  assert.equal(identity.name,p.name);
  assert.equal(identity.path,personPermalink(p.name,p.qid));
  assert.equal(editorialCatalogCategory(identity.path),'person');
  assert.deepEqual(catalogIdentity('person','person',id),{kind:'person',id,aliases:[]});
  const q={kind:'person',atlas_id:id,payload:{id:'person:'+p.qid,name:p.name},queued_content:{description:'Testo editoriale'},queued_fields:{},external_fields:{}};
  assert(isLegacyPersonRequest(q));
  assert(!isLegacyPersonRequest({...q,atlas_id:'wikidata:Q1'}));
  assert(!isLegacyPersonRequest({...q,payload:{...q.payload,name:'Identità diversa'}}));
  assert(!isLegacyPersonRequest({...q,payload:{...q.payload,description:q.queued_content.description}}));
  assert(!isLegacyPersonRequest({...q,queued_fields:{'section:biography':'Non consentito'}}));
  assert(!isLegacyPersonRequest({...q,editorial_snapshot:{track:null,photos:[],relations:[{active:true}]}}));
  assert(!isLegacyPersonRequest({...q,editorial_snapshot:{track:null,photos:[{sha256:'private'}],relations:[]}}));
  assert(!isLegacyPersonRequest({...q,historical_public_path:'/alpinisti/altro-q1/'}));
 }
});
test('approved description reaches static intro, metadata and public projection; legacy content and noindex unchanged',()=>{
 const dist=mkdtempSync(join(tmpdir(),'person-editorial-release-'));
 try{
  const original=mountaineerRows(catalog.entities),pages=[];
  const approved=new Map(verified.map(p=>['wikidata:'+p.qid,'Testo editoriale originale per '+p.name]));
  assert.equal(renderMountaineerDirectory({people:catalog.entities,site:'https://example.test',page:p=>pages.push(p),crumbs:()=>'',dist,editorialDescription:id=>approved.get(id)}),original.length);
  const projection=JSON.parse(readFileSync(join(dist,'data/atlas/activity-alpinisti-v1.json'),'utf8')).rows;
  assert.equal(projection.filter(p=>p.editorialDescription).length,verified.length);
  for(const p of projection){
   const old=original.find(x=>x.id===p.id);
   assert.deepEqual(p.bio,old.bio);
   assert.equal(p.description,old.description);
   const html=pages.find(x=>x.atlas?.id==='wikidata:'+p.id),text=approved.get('wikidata:'+p.id);
   assert.equal(html.noindex,true);
   if(text){
    assert.equal(html.description,text);assert(html.body.includes(text));assert.equal(html.seo.approvedDescription,text);
    const metadata=semanticPage({...html,site:'https://example.test'});
    assert(metadata.description.includes(text));
    assert(metadata.description.length<=160);
    assert(metadata.jsonLd['@graph'].some(n=>n['@type']==='Person'&&n.name===p.name&&n.description===metadata.description));
    const path='/'+html.path,tag=editorialSeedTag(path,{description:text});
    const node={getAttribute:k=>k==='type'?'application/json':null,textContent:tag.match(/>(.*)<\/script>/s)?.[1]};
    assert.equal(readEditorialSeed(node,path)?.description,text);
    assert.equal(readEditorialSeed(node,'/alpinisti/wrong-q1/'),null);
   }
  }
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('expanded member paths admit only the 91 reconciled identities, excluding role holds and absent drafts',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20270102003000_atlas_v2_person_release_member_paths_91.sql',import.meta.url),'utf8');
 const pairs=[...sql.matchAll(/\('([^']*\/alpinisti\/[^']+)', '([^']*\/alpinisti\/[^']+)'\)/g)].map(m=>[m[1],m[2]]);
 const expected=Object.entries(legacyPersonIdentities).map(([id,p])=>[p.path,'/alpinisti/'+id.replace(':','-').toLowerCase()+'/']);
 assert.equal(pairs.length,91);
 assert.deepEqual(pairs.sort(),expected.sort());
 for(const id of ["wikidata:Q2926611", "wikidata:Q3665594", "wikidata:Q867862", "wikidata:Q16073361", "wikidata:Q938295", "wikidata:Q3935958", "wikidata:Q100662", "wikidata:Q1"]){
  assert.equal(legacyPersonIdentity(id),null);
  assert.equal(isLegacyPersonRequest({kind:'person',atlas_id:id,payload:{id:'person:'+id.split(':')[1],name:'Not approved'},queued_content:{description:'Testo originale'},queued_fields:{},external_fields:{}}),false);
 }
});
