import {assertRouteSourceMetadata,assertRouteSourceResponse,sourceArchiveKey,routeSourceHeader} from './route_source_contract.mjs';
import {resolveRouteSource,routeSourceQuery} from './route_source.ts';
const sha='a'.repeat(64),stored='b'.repeat(64);
const p={kind:'ski_tour',atlas_id:'c2c:route:123',sha256:sha,stored_sha256:stored,key:sourceArchiveKey(sha),scope:'italy_geometry',points:100,parts:2,bytes:1000,stored_bytes:500};
const q={kind:p.kind,atlas_id:p.atlas_id,payload:{id:p.atlas_id,kind:p.kind,source:'camptocamp'},external_fields:{'/geometry':{source_id:'fixture',content_sha256:sha,source_pointer:'/geometry/geom_detail',crs:'EPSG:3857'}}};
function throws(f:()=>unknown){let ok=false;try{f()}catch{ok=true}if(!ok)throw Error('expected rejection')}
Deno.test('source archive requires exact approved route proof and bounded immutable key',()=>{
 assertRouteSourceResponse(q,p);
 for(const [k,v] of Object.entries({key:'arbitrary/private.gz',points:7,parts:51,bytes:17*1024*1024,stored_bytes:0,scope:'outside',kind:'itinerary',sha256:'c'.repeat(64)}))throws(()=>assertRouteSourceMetadata({...p,[k]:v}));
 throws(()=>assertRouteSourceResponse({...q,atlas_id:'c2c:route:124'},p));
 throws(()=>assertRouteSourceResponse({...q,external_fields:{}},p));
});
Deno.test('route source resolver is request-scoped and rejects missing or ambiguous proof',async()=>{
 const id='12345678-0000-4000-8000-000000000001';
 const db=(rows:unknown[])=>({unsafe:async(query:string,args:unknown[])=>{if(query!==routeSourceQuery||args.length!==1||args[0]!==id||!query.includes('q.snapshot_valid')||!query.includes('b.state=\'sealed\'')||!query.includes('not bk.public'))throw Error('unscoped');return rows;}});
 if(await resolveRouteSource(db([]),id)!==null||await resolveRouteSource(db([p,p]),id)!==null)throw Error('ambiguous source allowed');
 if((await resolveRouteSource(db([p]),id))?.sha256!==sha)throw Error('valid proof missing');
});

Deno.test('route source headers omit non-ASCII title and internal IDs',()=>{
 const h=routeSourceHeader({...p,title:'Cima — salita Č',request_id:'private-request',entity_id:'private-entity'});
 if(h.includes('private-')||h.includes('title'))throw Error('Unexpected private header fields');
 if(new Headers({'X-Atlas-Route-Source':h}).get('X-Atlas-Route-Source')!==h)throw Error('Invalid wire header');
 assertRouteSourceResponse(q,JSON.parse(h));
});
