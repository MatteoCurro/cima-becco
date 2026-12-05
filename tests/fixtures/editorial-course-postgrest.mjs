import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

const origin='http://127.0.0.1:4306';
const secret=process.env.QA_JWT_SECRET;
assert.match(secret??'',/^[a-f0-9]{64}$/);
const base=n=>'00000000-0000-4000-8000-0000000000'+n;
const manager=base('a1'), editor=base('b2'), admin=base('c3'), assignment=base('d1');
const scope={p_kind:'gym',p_atlas_id:'it-gym-0135'};
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function token(sub){
  const payload=b64({role:'authenticated',sub,exp:Math.floor(Date.now()/1000)+120});
  const unsigned=b64({alg:'HS256',typ:'JWT'})+'.'+payload;
  return unsigned+'.'+createHmac('sha256',secret).update(unsigned).digest('base64url');
}
async function rpc(name,body,user){
  const h={'content-type':'application/json'};
  if(user)h.authorization='Bearer '+token(user);
  const r=await fetch(origin+'/rpc/'+name,{method:'POST',headers:h,
    body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});
  return {status:r.status,body:await r.json()};
}
const direct='cima_org_publish_board_direct', read='cima_org_read_published_board';
const starts=new Date(Date.now()+7*86400000),ends=new Date(starts.getTime()+3600000);
const write={...scope,p_expected_assignment:assignment,p_draft_id:null,p_expected_revision:null,
  p_expected_published_revision:null,p_expected_publication_generation:0,p_attempt_id:randomUUID(),
  p_post:{post_type:'course',title:'Corso sintetico via HTTP',body:'Prova isolata.',course_environment:'indoor',
    location_name:'Palestra test',meeting_point:'Punto privato',places_available:0},
  p_sessions:[{starts_at:starts.toISOString().replace(/\.\d{3}Z$/,'Z'),
    ends_at:ends.toISOString().replace(/\.\d{3}Z$/,'Z'),timezone:'Europe/Rome'}]};
const denied=(r,status)=>{assert.equal(r.status,status,JSON.stringify(r.body));assert.equal(r.body.code,'42501');};
if(['closed-before','closed-after'].includes(process.argv[2])){
  assert.deepEqual(await rpc('cima_org_board_draft_assignment',scope,manager),{status:200,body:assignment});
  denied(await rpc(direct,write,manager),403);
  const projection=await rpc(read,scope);
  assert.equal(projection.status,200);
  assert.equal(projection.body.length,process.argv[2]==='closed-before'?0:1);
  console.log('PASS: '+process.argv[2]+', direct command denied; existing Board remains accessible');
}else if(process.argv[2]==='revoked'){
  assert.deepEqual(await rpc('cima_org_board_draft_assignment',scope,manager),{status:200,body:null});
  denied(await rpc(direct,write,manager),403);
  assert.deepEqual(await rpc(read,scope),{status:200,body:[]});
  console.log('PASS: revocation denies the exact direct HTTP route');
}else{
  assert.deepEqual(await rpc(read,scope),{status:200,body:[]});
  assert.deepEqual(await rpc('cima_org_board_draft_assignment',scope,manager),{status:200,body:assignment});
  denied(await rpc(direct,write),401);
  denied(await rpc(direct,write,admin),403);
  denied(await rpc(direct,{...write,p_expected_assignment:base('d2')},editor),403);
  const before=await rpc(read,scope);
  const nope=await rpc(direct,{...write,p_post:{post_type:'news',title:'News sintetica',body:'Non in questo pilota'},p_sessions:[]},manager);
  assert.equal(nope.status,400,JSON.stringify(nope.body));
  assert.equal(nope.body.code,'22023');
  assert.deepEqual(await rpc(read,scope),before);
  const invalid=await rpc(direct,{...write,p_sessions:[]},manager);
  assert.equal(invalid.status,400,JSON.stringify(invalid.body));
  assert.equal(invalid.body.code,'22023');
  assert.deepEqual(await rpc(read,scope),{status:200,body:[]});
  const receipt=await rpc(direct,write,manager);
  assert.equal(receipt.status,200,JSON.stringify(receipt.body));
  assert.equal(receipt.body.publication_generation,1);
  assert.match(receipt.body.id,/^[a-f0-9-]{36}$/);
  assert.deepEqual(await rpc(direct,write,manager),receipt);
  const published=await rpc(read,scope);
  assert.equal(published.status,200);
  assert.equal(published.body.length,1);
  const [course]=published.body;
  assert.match(course.id,/^[a-f0-9-]{36}$/);
  assert.equal(course.title,write.p_post.title);
  assert.equal(course.places_available,0);
  assert.equal(course.sessions.length,1);
  assert(!JSON.stringify(course).includes('Punto privato'));
  assert.deepEqual(await rpc(read,{p_kind:'gym',p_atlas_id:'it-gym-0136'}),{status:200,body:[]});
  console.log('PASS: native PostgREST HTTP contract, role denials, invalid rollback, one published course, idempotent retry, anonymous projection');
}
