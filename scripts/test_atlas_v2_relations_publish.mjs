import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateRelationReadModel,relationShard,SHARDS} from './atlas_v2_relations_publish.mjs';

const uid=(n)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(from,to,type,extras={})=>({
 source_entity_id:uid(1),target_entity_id:uid(2),source_id:from.identity.id,
 target_id:to.identity.id,source_kind:from.identity.kind,target_kind:to.identity.kind,
 source_path:from.path,target_path:to.path,
 source_publication_state:'published',target_publication_state:'published',
 review_state:type==='related_to'?'published_source_context_not_access':
  type==='destination_summit'?'destination_candidate_review':'published_structural_or_service',
 relation_type:type,evidence_method:'exact_record_identity',...extras
});
function fixture(){
 const dist=mkdtempSync(join(tmpdir(),'cb-graph-v2-'));
 const make=(path,name,kind,id)=>{
  const o={path,name,identity:{kind,id,aliases:[]},archive:false};
  const dir=join(dist,path.slice(1));mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'index.html'),'<html><main><h1>Test</h1></main></html>');
  return o;
 };
 return {dist,make};
}
test('publish all approved edges in both directions, merge mirrors, block drafts, reuse climbing',()=>{
 const {dist,make}=fixture();
 try{
  const a=make('/itinerari/sentiero-test/','Percorso <documentato>','itinerary','c2c:route:1');
  const b=make('/cime/vetta-test/','Vetta & cima','summit','wikidata:Q2');
  const t1=make('/trekking/alto/tappa-1/','Tappa 1','trekking','stage:1');
  const t2=make('/trekking/alto/tappa-2/','Tappa 2','trekking','stage:2');
  const sector=make('/falesie/test/settori/a/','Settore','climbing_sector','sector:test');
  const cragRoute=make('/falesie/test/vie/a/','Via','climbing_route','route:test');
  const person=make('/alpinisti/persona-test/','Persona privata','person','wikidata:Q111');
  const edges=[
   row(a,b,'related_to'),
   row(b,a,'related_to'),
   row(t1,t2,'next_stage'),
   row(cragRoute,sector,'part_of'),
   row(person,b,'born_in',{source_publication_state:'draft',review_state:'hold_draft_endpoint'}),
  ];
  const privateSnapshot={schema:'cimabecco.atlas-relations-private.v1',
   sourceFingerprint:'0123456789abcdef0123456789abcdef',expectedEdges:edges.length,rows:edges};
  const catalog={version:1,rows:[a,b,t1,t2,sector,cragRoute,person]};
  const result=generateRelationReadModel(privateSnapshot,catalog,dist);
  assert.equal(result.projectedPairs,2);
  assert.equal(result.readDirections,4);
  assert.equal(result.affectedDossiers,4);
  assert.equal(result.skipped.duplicate_symmetric,1);
  assert.equal(result.skipped.native_hierarchy,1);
  assert.equal(result.skipped.draft_endpoint,1);
  const aLink=JSON.parse(readFileSync(join(dist,'data/atlas/relations-v1/'+
   String(relationShard(a.path)).padStart(2,'0')+'.json'),'utf8')).entries[a.path];
  const bLink=JSON.parse(readFileSync(join(dist,'data/atlas/relations-v1/'+
   String(relationShard(b.path)).padStart(2,'0')+'.json'),'utf8')).entries[b.path];
  assert.deepEqual(aLink.map(x=>x.p),[b.path]);
  assert.deepEqual(bLink.map(x=>x.p),[a.path]);
  assert.equal(aLink[0].d,'both');
  assert.match(readFileSync(join(dist,a.path.slice(1),'index.html'),'utf8'),/Vetta &amp; cima/);
  assert.match(readFileSync(join(dist,b.path.slice(1),'index.html'),'utf8'),/Percorso &lt;documentato&gt;/);
  const before=readFileSync(join(dist,'data/atlas/relations-v1/index.json'),'utf8');
  const again=generateRelationReadModel(privateSnapshot,catalog,dist);
  assert.equal(again.projectedPairs,2);
  assert.equal(before,readFileSync(join(dist,'data/atlas/relations-v1/index.json'),'utf8'));
  assert.equal(readFileSync(join(dist,a.path.slice(1),'index.html'),'utf8').split('atlas-relations-v1:start').length,2);
  assert(!JSON.stringify(bLink).includes('00000000-0000-4000'));
  assert(!JSON.stringify(bLink).includes('evidence_method'));
  assert.equal(SHARDS,32);
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('missing, aliased or archived destinations are never invented',()=>{
 const {dist,make}=fixture();
 try{
  const r=make('/itinerari/route/','Itinerario','itinerary','c2c:route:3');
  const s=make('/cime/summit/','Vetta','summit','geonames:42');
  const q=make('/cime/second/','Altra','summit','geonames:43');
  const catalog={version:1,rows:[r,s,{...q,archive:true}]};
  const rows=[row(r,s,'destination_summit'),row(r,q,'related_to')];
  const snap={schema:'cimabecco.atlas-relations-private.v1',
   sourceFingerprint:'0123456789abcdef0123456789abcdef',expectedEdges:rows.length,rows};
  const result=generateRelationReadModel(snap,catalog,dist);
  assert.equal(result.projectedPairs,1);
  assert.equal(result.skipped.unpublished_path,1);
  assert.throws(()=>generateRelationReadModel({...snap,expectedEdges:3},catalog,dist),/Unverified/);
  assert.throws(()=>relationShard('/unsafe/../../'),/Unsafe/);
  assert.equal(result.htmlUpdated,2);
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('UI projection retains safe canonical media and precise labels, groups and collapses links',async()=>{
 const {groupRelations,normalizeRelation,relationImage}=await import('../src/lib/atlasRelations.mjs');
 const path='/cime/monte-test/';
 const p={p:path,n:'Monte Test',t:'related_to',d:'both',k:'summit',i:'https://upload.wikimedia.org/example.jpg',a:'Veneto'};
 const groups=groupRelations([p,{...p,t:'destination_summit',d:'out',i:undefined},{...p,p:'/trekking/trek/tappa-1/',t:'next_stage',d:'out'}, {...p,p:'/../private/'}]);
 assert.deepEqual(groups.map(g=>g.id),['sequence','destination']);
 assert.equal(groups[1].cards.length,1);
 assert.equal(groups[1].cards[0].i,p.i);
 assert.deepEqual(groups[1].cards[0].labels,['Cima richiamata nel titolo della fonte']);
 assert.equal(relationImage('https://www.cimabecco.it/og-image.png'),undefined);
 assert.equal(relationImage('javascript:alert(1)'),undefined);
 assert.equal(normalizeRelation({...p,t:'unknown'}),null);
 const {dist,make}=fixture();
 try{
  const a=make('/itinerari/itinerario/','Itinerario','itinerary','c2c:route:4');
  const b={...make(path,'Monte Test','summit','wikidata:Q2'),previewImage:p.i,territory:'Veneto'};
  const rows=[row(a,b,'destination_summit')];
  generateRelationReadModel({schema:'cimabecco.atlas-relations-private.v1',sourceFingerprint:'0123456789abcdef0123456789abcdef',expectedEdges:1,rows},{version:1,rows:[a,b]},dist);
  const links=JSON.parse(readFileSync(join(dist,'data/atlas/relations-v1/'+String(relationShard(a.path)).padStart(2,'0')+'.json'),'utf8')).entries[a.path];
  assert.equal(links[0].i,p.i);assert.equal(links[0].a,'Veneto');
  const html=readFileSync(join(dist,a.path.slice(1),'index.html'),'utf8');
  assert.match(html,/loading="lazy"/);assert.match(html,/Cima richiamata nel titolo della fonte/);
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('computed geography merges into the same public shards and is clearly distinct from access',()=>{
 const {dist,make}=fixture();
 try{
  const a=make('/borghi/localita/','Località','settlement','osm:node:1');
  const b=make('/itinerari/route/','Percorso','itinerary','c2c:route:4');
  const catalog={version:1,rows:[a,b]};
  const snapshot={schema:'cimabecco.atlas-relations-private.v1',sourceFingerprint:'0123456789abcdef0123456789abcdef',expectedEdges:0,rows:[]};
  const geographic={schema:'cimabecco.seo-geographic-context.v1',maxKm:8,maxDegree:8,pairs:[{from:a.path,to:b.path,kind:'nearby_route_start',km:1.2}]};
  const report=generateRelationReadModel(snapshot,catalog,dist,geographic);
  assert.equal(report.geographicPairs,1);assert.equal(report.readDirections,2);
  assert.match(readFileSync(join(dist,a.path.slice(1),'index.html'),'utf8'),/Partenza della traccia nei dintorni \(in linea d’aria\)/);
  assert.match(readFileSync(join(dist,b.path.slice(1),'index.html'),'utf8'),/Luogo vicino alla partenza/);
  assert.equal(report.projectedPairs,0);
 }finally{rmSync(dist,{recursive:true,force:true});}
});
