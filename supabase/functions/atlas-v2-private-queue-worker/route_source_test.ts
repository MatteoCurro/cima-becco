import {assertRouteSourceMetadata,assertRouteSourceResponse,sourceArchiveKey,routeSourceHeader} from './route_source_contract.mjs';
import {resolveRouteSource,resolveRouteSources,routeSourceQuery} from './route_source.ts';
const sha='a'.repeat(64),stored='b'.repeat(64);
const p={kind:'ski_tour',atlas_id:'c2c:route:123',sha256:sha,stored_sha256:stored,key:sourceArchiveKey(sha),scope:'italy_geometry',points:100,parts:2,bytes:1000,stored_bytes:500};
const q={kind:p.kind,atlas_id:p.atlas_id,payload:{id:p.atlas_id,kind:p.kind,source:'camptocamp'},external_fields:{'/geometry':{source_id:'fixture',content_sha256:sha,source_pointer:'/geometry/geom_detail',crs:'EPSG:3857'}}};
function throws(f:()=>unknown){let ok=false;try{f()}catch{ok=true}if(!ok)throw Error('expected rejection')}
Deno.test('source archive requires exact approved route proof and bounded immutable key',()=>{
 assertRouteSourceResponse(q,p);
 for(const [k,v] of Object.entries({key:'arbitrary/private.gz',points:7,parts:51,bytes:17*1024*1024,stored_bytes:0,scope:'outside',kind:'ferrata',sha256:'c'.repeat(64)}))throws(()=>assertRouteSourceMetadata({...p,[k]:v}));
 throws(()=>assertRouteSourceResponse({...q,atlas_id:'c2c:route:124'},p));
 throws(()=>assertRouteSourceResponse({...q,external_fields:{}},p));
});
Deno.test('route source resolver is request-scoped and rejects missing or ambiguous proof',async()=>{
 const id='12345678-0000-4000-8000-000000000001';
 const db=(rows:unknown[])=>({unsafe:async(query:string,args:unknown[])=>{if(query!==routeSourceQuery||args.length!==1||JSON.stringify(args[0])!==JSON.stringify([id])||!query.includes('q.snapshot_valid')||!query.includes('b.state=\'sealed\'')||!query.includes('not bk.public'))throw Error('unscoped');return rows;}});
 if(await resolveRouteSource(db([]),id)!==null||await resolveRouteSource(db([p,p]),id)!==null)throw Error('ambiguous source allowed');
 if((await resolveRouteSource(db([p]),id))?.sha256!==sha)throw Error('valid proof missing');
});

Deno.test('route source headers omit non-ASCII title and internal IDs',()=>{
 const h=routeSourceHeader({...p,title:'Cima — salita Č',request_id:'private-request',entity_id:'private-entity'});
 if(h.includes('private-')||h.includes('title'))throw Error('Unexpected private header fields');
 if(new Headers({'X-Atlas-Route-Source':h}).get('X-Atlas-Route-Source')!==h)throw Error('Invalid wire header');
 assertRouteSourceResponse(q,JSON.parse(h));
});

Deno.test('effective source query is scoped before snapshot evaluation and preserves winner priority',()=>{
 for(const term of ['requested as materialized','request_id=any($1::uuid[])','cross join lateral','x.entity_id=input.entity_id',"x.state='ready_for_shadow'","x.state='exported'","rh.active_sha=m.export_sha256","order by (x.state='ready_for_shadow') desc,x.requested_at desc,x.request_id desc limit 1",'picked.request_id=input.request_id','picked.base_content_md5=md5','picked.revision_id is not distinct from h.revision_id','picked.projection_specs is not null','picked.editorial_snapshot=cima_atlas_v2_private.editorial_snapshot(picked.entity_id)'])if(!routeSourceQuery.includes(term))throw Error('Missing effective proof: '+term);
 if(routeSourceQuery.includes('from cima_atlas_v2_private.publication_queue_effective_v1'))throw Error('Unbounded cumulative view used');
});
Deno.test('batch route proof requires exact requested IDs',async()=>{
 const ids=['12345678-0000-4000-8000-000000000001','12345678-0000-4000-8000-000000000002'];
 const rows=ids.map(request_id=>({...p,request_id}));
 const db=(result:unknown[])=>({unsafe:async(query:string,args:unknown[])=>{if(query!==routeSourceQuery||JSON.stringify(args)!==JSON.stringify([ids]))throw Error('Invalid batch scope');return result;}});
 if((await resolveRouteSources(db(rows),ids)).length!==2)throw Error('Incomplete batch');
 for(const bad of [[rows[0]],[rows[0],rows[0]],[rows[0],{...rows[1],request_id:'other'}]]){
  let rejected=false;try{await resolveRouteSources(db(bad),ids)}catch{rejected=true}if(!rejected)throw Error('Unexpected proof accepted');
 }
});

Deno.test('itinerary uses same scoped proof, sealed hiking batch and mandatory track gate',()=>{
 assertRouteSourceMetadata({...p,kind:'itinerary'});
 for(const term of ["q.kind='itinerary' then 'route-itinerary-crosswalk-v1-20261215'","c.normalized_facts->'activities'='[\"hiking\"]'::jsonb","cima_atlas_v2_private.itinerary_track_ok(q.entity_id)"])if(!routeSourceQuery.includes(term))throw Error('Missing itinerary proof '+term);
});

Deno.test('old pilot requires exact sealed evidence and accepts only strict hiking payload',()=>{
 if(!routeSourceQuery.includes('itinerary_pilot_release_proof(q.entity_id,s.content_sha256)'))throw Error('Missing sealed pilot proof');
 const pilot={...q,kind:'itinerary',payload:{id:p.atlas_id,kind:'itinerary',activities:['hiking'],facts:{language:'it',geometry:{geometry_gate:'line_candidate'},reported:{hiking_rating:'T3'}}}};
 assertRouteSourceResponse(pilot,{...p,kind:'itinerary'});
 throws(()=>assertRouteSourceResponse({...pilot,payload:{...pilot.payload,activities:['hiking','via_ferrata']}},{...p,kind:'itinerary'}));
});

Deno.test('localized proof is ASCII, bounded, and source-scoped without private title text',()=>{
 const localization={locale_index:2,language:'fr',prefix_sha256:sha,original_sha256:sha,localized_sha256:sha};
 const h=routeSourceHeader({...p,title:'Titolo Č',localization});
 const proof=JSON.parse(h);assertRouteSourceResponse(q,proof);
 if(JSON.stringify(proof.localization)!==JSON.stringify(localization)||h.includes('Titolo')||!routeSourceQuery.includes('localized_route_release_proof(q.entity_id,s.content_sha256)'))throw Error('localized title not scoped');
 for(const bad of [{...localization,locale_index:-1},{...localization,language:'it'},{...localization,original_sha256:'x'},{...localization,original_title:'private'}])throws(()=>routeSourceHeader({...p,localization:bad}));
});
