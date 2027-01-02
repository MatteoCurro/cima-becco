import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fetchApprovedRouteSource} from './atlas_v2_route_source_retry.mjs';
import {assertRouteSourceResponse} from '../supabase/functions/atlas-v2-private-queue-worker/route_source_contract.mjs';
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


// 502/504 must not throw away a successful, authorized cumulative route export.
test('route-source retries only bounded transient HTTP responses and refreshes OIDC on 401',async()=>{
 const statuses=[504,502,429,503,200],sleeps=[];let calls=0,refreshes=0;
 const result=await fetchApprovedRouteSource(async()=>{const status=statuses[calls++];return {status,ok:status===200};},()=>refreshes++,{sleep:async ms=>sleeps.push(ms),random:()=>0.5});
 assert.equal(result.status,200);assert.equal(calls,5);assert.equal(refreshes,0);assert.deepEqual(sleeps,[2250,4250,8250,8250]);
 const auth=[401,504,200];calls=0;refreshes=0;sleeps.length=0;
 await fetchApprovedRouteSource(async()=>{const status=auth[calls++];return {status,ok:status===200};},()=>refreshes++,{sleep:async ms=>sleeps.push(ms),random:()=>0});
 assert.equal(calls,3);assert.equal(refreshes,1);assert.deepEqual(sleeps,[4000]);
});
test('route-source persistent 504 fails after five attempts; other 4xx/5xx fail closed immediately',async()=>{
 let calls=0,sleeps=0;
 await assert.rejects(fetchApprovedRouteSource(async()=>{calls++;return {status:504,ok:false};},()=>assert.fail('unexpected refresh'),{sleep:async()=>sleeps++,random:()=>0}),/504/);
 assert.equal(calls,5);assert.equal(sleeps,4);
 for(const status of [400,403,404,409,422,500]){
  calls=0;await assert.rejects(fetchApprovedRouteSource(async()=>{calls++;return {status,ok:false};},()=>assert.fail('unexpected refresh'),{sleep:async()=>assert.fail('unexpected retry')}),new RegExp(String(status)));
  assert.equal(calls,1);
 }
 calls=0;let refreshes=0;
 await assert.rejects(fetchApprovedRouteSource(async()=>{calls++;return {status:401,ok:false};},()=>refreshes++,{sleep:async()=>assert.fail('unexpected delay')}),/401/);
 assert.equal(calls,5);assert.equal(refreshes,5);
});

test('route-source retries a terminated worker (546), refreshes expired OIDC, and still validates source metadata',async()=>{
 const statuses=[546,401,200],sleeps=[];let calls=0,refreshes=0;
 const result=await fetchApprovedRouteSource(async()=>{const status=statuses[calls++];return {status,ok:status===200,headers:new Map([['X-Atlas-Route-Source','null']])};},()=>refreshes++,{sleep:async ms=>sleeps.push(ms),random:()=>0.5});
 assert.equal(calls,3);assert.equal(refreshes,1);assert.deepEqual(sleeps,[2250]);
 assert.throws(()=>assertRouteSourceResponse({},JSON.parse(result.headers.get('X-Atlas-Route-Source'))),/Invalid approved route source metadata/);
});
test('persistent route-source 546 exhausts exactly five attempts and never bypasses a following 404 or 409',async()=>{
 let calls=0;const delays=[];
 await assert.rejects(fetchApprovedRouteSource(async()=>{calls++;return {status:546,ok:false};},()=>assert.fail('unexpected refresh'),{sleep:async ms=>delays.push(ms),random:()=>0}),/546/);
 assert.equal(calls,5);assert.deepEqual(delays,[2000,4000,8000,8000]);
 for(const fatal of [404,409]){
  const statuses=[546,fatal,200];calls=0;
  await assert.rejects(fetchApprovedRouteSource(async()=>({status:statuses[calls++],ok:false}),()=>assert.fail('unexpected refresh'),{sleep:async()=>{},random:()=>0}),new RegExp(String(fatal)));
  assert.equal(calls,2);
 }
});
