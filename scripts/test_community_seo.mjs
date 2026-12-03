import test from 'node:test';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { handleCommunityRequest } from '../community-edge/index.mjs';
import { verifyCommunitySeo } from './verify_community_seo.mjs';
import { communityRobotsDirective } from './community_robots.mjs';

const origin='https://www.cimabecco.it', publicId='56b99f5c-bb60-44ac-8705-f4d3499a0845',
  privateId='cbb3af89-7c5f-4514-93b0-dbe430d1354e';
const path=id=>'/community/tracce/'+id+'/';
const environment={COMMUNITY_SEO_ENABLED:'true',COMMUNITY_SITE_ORIGIN:origin,
  COMMUNITY_SUPABASE_URL:'https://test-db.supabase.co',COMMUNITY_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fake'};
const row={id:publicId,canonical_path:path(publicId),title:'Parete <finta>',description:'Test & contenuto',category:'ferrata',
  is_indexable:true,label:'Traccia community, non itinerario ufficiale',license:'CC-BY-4.0',
  distance_m:1038,gain_m:null,segments:[[[11.1,45.2],[11.3,45.5]],[[11.4,45.6],[11.5,45.7]]],
  shared_at:'2026-12-03T19:00:00Z',
  author_id:'do-not-render-owner',source_gpx:'do-not-render-original'};

function harness(){
  let available=true,up=true;const calls=[];
  const request=async (url,options)=>{
    calls.push({url,headers:options.headers,args:JSON.parse(options.body),cache:options.cache,redirect:options.redirect});
    if(!up)return Response.json({}, {status:503});
    if(url.endsWith('get_public_track'))return Response.json(available&&JSON.parse(options.body).p_public_id===publicId?[row]:[]);
    return Response.json(available?[{id:publicId,canonical_path:path(publicId),shared_at:row.shared_at}]:[]);
  };
  return {calls,revoke(){available=false;},fail(){up=false;},
    req:(p,options={},env=environment)=>handleCommunityRequest(new Request(origin+p,options),env,request)};
}
test('real anonymous HTML is canonical, safe, distinct from official and never cached',async()=>{
  const h=harness();
  const res=await h.req(path(publicId),{headers:{'Authorization':'Bearer spoof','Cookie':'spoof=1'}});
  assert.equal(res.status,200);assert.equal(res.headers.get('x-robots-tag'),null);
  assert.match(res.headers.get('cache-control'),/no-store/);
  const html=await res.text();
  assert.ok(html.includes('href="'+origin+path(publicId)+'"'));
  assert.ok(html.includes('Parete &lt;finta&gt;'));
  assert.ok(html.includes('Traccia community, non itinerario ufficiale'));
  assert.ok(!html.includes('do-not-render'));
  assert.ok(!html.includes('noindex'));
  assert.ok(!html.includes('Dislivello positivo'));
  assert.equal([...html.matchAll(/<path /g)].length,2);
  assert.deepEqual(Object.keys(h.calls[0].headers).sort(),['Accept','Content-Type','apikey']);
  assert.equal(h.calls[0].cache,'no-store'); assert.equal(h.calls[0].redirect,'error');
  const redirect=await h.req(path(publicId).slice(0,-1));
  assert.equal(redirect.status,301);assert.equal(redirect.headers.get('location'),origin+path(publicId));
  const head=await h.req(path(publicId),{method:'HEAD'});
  assert.equal(head.status,200);assert.equal(await head.text(),'');
});
test('a withdraw removes both anonymous HTML and the sitemap row with no wait for a build',async()=>{
  const h=harness();
  assert.equal((await h.req(path(publicId))).status,200);
  assert.equal((await h.req(path(privateId))).status,404);
  const first=await h.req('/sitemap-community.xml');
  assert.match(first.headers.get('content-type'),/^application\/xml/);
  assert.match(await first.text(),new RegExp(publicId));
  assert.match(first.headers.get('cache-control'),/no-store/);
  h.revoke();
  const off=await h.req(path(publicId));
  assert.equal(off.status,404); assert.match(off.headers.get('x-robots-tag'),/noindex/);
  assert.doesNotMatch(await off.text(),/Parete/);
  const second=await h.req('/sitemap-community.xml');
  const xml=await second.text();
  assert.doesNotMatch(xml,new RegExp(publicId+'|'+privateId));
  assert.equal((await h.req(path(publicId).slice(0,-1))).status,404);
});
test('outage, disabled gate, invalid paths, wrong namespace and write attempts fail closed',async()=>{
  const h=harness();
  assert.equal((await h.req('/comuni/cassago-brianza/')).status,404);
  assert.equal((await h.req('/community/tracce/guess/')).status,404);
  assert.equal((await h.req(path(publicId),{method:'POST'})).status,405);
  assert.equal((await h.req(path(publicId),{}, {...environment,COMMUNITY_SEO_ENABLED:'false'})).status,404);
  assert.equal(h.calls.length,0);
  h.fail();
  for(const p of [path(publicId),'/sitemap-community.xml']){
    const res=await h.req(p);
    assert.equal(res.status,503); assert.match(res.headers.get('x-robots-tag'),/noindex/);
    assert.doesNotMatch(await res.text(),/Parete|<urlset/);
  }
});
test('sitemap walks keyset pages, never guesses URLs, and fails on a bad canonical row',async()=>{
  const rows=Array.from({length:500},(_,i)=>{const id='d477c07a-bf73-4458-ab54-'+String(i).padStart(12,'0');return {
    id,canonical_path:path(id),shared_at:'2026-12-03T19:00:00Z'};});
  let calls=[];
  const provider=async(_,options)=>{
    const args=JSON.parse(options.body);calls.push(args);
    return Response.json(args.p_after_id?[{id:publicId,canonical_path:path(publicId),shared_at:'2026-12-03T20:00:00Z'}]:rows);
  };
  const req=new Request(origin+'/sitemap-community.xml');
  const listed=await handleCommunityRequest(req,environment,provider);
  assert.equal(listed.status,200);assert.equal(calls.length,2);
  assert.deepEqual(calls[1],{p_after_shared_at:rows[499].shared_at,p_after_id:rows[499].id,p_limit:500});
  assert.equal([...((await listed.text()).matchAll(/<url>/g))].length,501);
  const unsafe=await handleCommunityRequest(req,environment,async()=>Response.json([
    {id:privateId,canonical_path:'https://other.invalid/private',shared_at:row.shared_at}]));
  assert.equal(unsafe.status,503);
});
test('build adds only an independently verified Community sitemap directive, never URLs',()=>{
  assert.equal(communityRobotsDirective(origin), '');
  assert.equal(communityRobotsDirective(origin, 'https://other.invalid'), '');
  assert.equal(communityRobotsDirective(origin, origin), 'Sitemap: '+origin+'/sitemap-community.xml\n');
});

test('deployment verifier requires a live approved pilot and a live revoked pilot (no shell)',async()=>{
  const h=harness();
  const edge=async url=>{
    const route=new URL(url).pathname;
    if(route==='/'||route==='/sitemap-index.xml')return new Response('Atlas intact',{status:200});
    return h.req(route);
  };
  assert.equal(await verifyCommunitySeo(origin,publicId,privateId,edge),'CIMABECCO_COMMUNITY_SEO_VERIFIED_ORIGIN='+origin);
  h.revoke();
  await assert.rejects(verifyCommunitySeo(origin,publicId,privateId,edge),/not live/);
});

test('anonymous HTTP status and fresh sitemap change immediately after revocation',async()=>{
  const h=harness();
  const server=createServer(async (req,res)=>{
    const reply=await h.req(req.url,{method:req.method});
    res.writeHead(reply.status,Object.fromEntries(reply.headers));
    res.end(await reply.text());
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const open=path=>fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual'});
  try {
    let reply=await open(path(publicId));
    assert.equal(reply.status,200);
    assert.match(await reply.text(),/Traccia community, non itinerario ufficiale/);
    reply=await open(path(privateId));
    assert.equal(reply.status,404);
    await reply.text();
    h.revoke();
    reply=await open(path(publicId));
    assert.equal(reply.status,404);
    assert.match(reply.headers.get('x-robots-tag'),/noindex/);
    await reply.text();
    reply=await open('/sitemap-community.xml');
    assert.equal(reply.status,200);
    assert.doesNotMatch(await reply.text(),new RegExp(publicId));
  } finally { await new Promise(resolve=>server.close(resolve)); }
});
