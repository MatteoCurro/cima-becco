import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resolveVerifiedRouteAssociations,appendAssociationSections} from './atlas_v2_c2c_associations.mjs';
test('identity-only source links resolve both directions and never resurrect missing pages',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-c2c-association-'));
 try{
 const route={path:'/sci-alpinismo/test/',name:'Via <test>',identity:{kind:'ski_tour',id:'c2c:route:1'}};
 const target={path:'/cime/monte-test/',name:'Monte & Test',identity:{kind:'summit',id:'c2c:waypoint:1'}};
 for(const row of [route,target]){const dir=join(dist,row.path.slice(1));mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'index.html'),'<main><h1>Test</h1></main>');}
 const edge={route_kind:'ski_tour',route_id:'c2c:route:1',target_kind:'summit',target_id:'c2c:waypoint:1',type:'destination_summit'};
 const snapshot={schema:'cimabecco.c2c-verified-associations.v1',edges:[edge,{...edge,target_id:'c2c:waypoint:2',type:'related_to'}]};
 const resolved=resolveVerifiedRouteAssociations(snapshot,{rows:[route,target]},dist);
 assert.equal(resolved.pairs.length,1);assert.equal(resolved.missing,1);
 assert.equal(resolved.byPath.get(route.path)[0].path,target.path);
 assert.equal(resolved.byPath.get(target.path)[0].path,route.path);
 assert.equal(resolved.byPath.get(target.path)[0].direction,'in');
 appendAssociationSections(dist,resolved.byPath);appendAssociationSections(dist,resolved.byPath);
 const html=readFileSync(join(dist,route.path.slice(1),'index.html'),'utf8');
 assert.equal(html.split('c2c-source-associations:start').length,2);
 assert.match(html,/Monte &amp; Test/);assert.match(html,/Cima principale documentata/);
 assert.match(readFileSync(join(dist,target.path.slice(1),'index.html'),'utf8'),/Via &lt;test&gt;/);
 assert.throws(()=>resolveVerifiedRouteAssociations({...snapshot,edges:[edge,edge]},{rows:[route,target]},dist),/Duplicate/);
 const removed=resolveVerifiedRouteAssociations(snapshot,{rows:[route,{...target,archive:true}]},dist);
 assert.equal(removed.pairs.length,0);
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('import projection contains only unique public identities and verified association types',()=>{
 const snapshot=JSON.parse(readFileSync(new URL('./c2c_verified_route_associations_v1.json',import.meta.url),'utf8'));
 assert.equal(snapshot.edges.length,423);
 assert.equal(snapshot.edges.filter(e=>e.type==='destination_summit').length,78);
 assert.equal(new Set(snapshot.edges.map(e=>e.route_kind+':'+e.route_id+'|'+e.target_kind+':'+e.target_id)).size,423);
 for(const e of snapshot.edges)assert.deepEqual(Object.keys(e).sort(),['route_id','route_kind','target_id','target_kind','type']);
});

