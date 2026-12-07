import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';

// Local tests only. Never read credentials or make requests to a project URL.
const secret=process.env.GPX_FIXTURE_JWT_SECRET;
assert.ok(secret?.length>=32,'Set a disposable fixture JWT secret');
const base='http://127.0.0.1:5312';
const ids={
  owner:'00000000-0000-4000-8000-0000000000a1',
  other:'00000000-0000-4000-8000-0000000000b2',
  unconfirmed:'00000000-0000-4000-8000-0000000000c3',
  admin:'00000000-0000-4000-8000-0000000000ad',
};
function token(sub) {
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const message=part({typ:'JWT',alg:'HS256'})+'.'+part({sub,role:'authenticated',exp:Math.floor(Date.now()/1000)+180});
  return message+'.'+createHmac('sha256',secret).update(message).digest('base64url');
}
async function request(path,actor=null,payload) {
  const response=await fetch(base+path,{
    method:payload===undefined?'GET':'POST',
    headers:{...(actor?{Authorization:'Bearer '+token(ids[actor])}:{}),
      ...(payload===undefined?{}:{'Content-Type':'application/json'})},
    ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
    redirect:'error',signal:AbortSignal.timeout(6000),
  });
  return {status:response.status, data:await response.json()};
}
const rpc=(name,actor,body={})=>request('/rpc/'+name,actor,body);
const read=(actor)=>rpc('cima_gpx_list_my_submissions',actor);
const visible=()=>request('/cima_community_tracks?select=id,label,is_indexable');
const metadata=(title,share=false)=>({title,category:'hike',description:'Dati sintetici di collaudo.',license:'CC-BY-4.0',consent_version:'gpx-v1',share_publicly:share});
const sane=[[[11.1,46.1],[11.101,46.101],[11.102,46.102]]];
const gap=[[[11.3,46.3],[11.301,46.301]],[[11.801,46.801],[11.802,46.802]]];
const submit=(actor,title,segments,share=false)=>rpc('cima_gpx_submit',actor,{p_metadata:metadata(title,share),p_segments:segments});
function ok(result,label) {
  assert.equal(result.status,200,label+' returned '+result.status+' '+JSON.stringify(result.data));
  assert.ok(Array.isArray(result.data),label+' did not return a list');
  return result.data;
}
function denied(result,label,expected=403) {
  assert.equal(result.status,expected,label+' returned '+result.status+' '+JSON.stringify(result.data));
  assert.equal(result.data.code,'42501',label+' was not denied by database privileges');
}

denied(await read(null),'Anonymous private history',401);
denied(await submit('unconfirmed','Unconfirmed GPX',sane),'Unconfirmed submission');
const [capability]=ok(await rpc('cima_gpx_contribution_capability','unconfirmed'),'Unconfirmed capability');
assert.equal(capability.eligible,false);
assert.equal(capability.reason,'verified_email_required');

const [privateRow]=ok(await submit('owner','Private fixture GPX',sane),'Private submit');
assert.equal(privateRow.status,'approved');
assert.equal(privateRow.public_id,null);
assert.deepEqual(ok(await visible(),'Public projection after private upload'),[]);
assert.deepEqual(ok(await read('other'),'Other account history'),[]);
const ownerHistory=ok(await read('owner'),'Own account history');
assert.deepEqual(ownerHistory.map(r=>r.id),[privateRow.id]);
assert.ok(ownerHistory.every(r=>!('segments' in r)&&!('metadata' in r)&&!('user_id' in r)));

const [pending]=ok(await submit('owner','Geometry to check',gap,true),'Anomalous submit');
assert.equal(pending.status,'pending');
assert.ok(pending.review_reasons.includes('large_segment_gap'));
assert.deepEqual(ok(await visible(),'Public projection before review'),[]);
const detail={p_submission_id:pending.id};
denied(await rpc('cima_gpx_review_detail','other',detail),'Other account review detail');
const [reviewDetail]=ok(await rpc('cima_gpx_review_detail','admin',detail),'Moderator review detail');
assert.equal(reviewDetail.segment_count,2);
assert.ok(reviewDetail.distance_m>200&&reviewDetail.distance_m<400);
assert.equal(reviewDetail.gain_m,null);
const [approved]=ok(await rpc('cima_gpx_review','admin',{...detail,p_decision:'approved',p_reason:'Test fixture review'}),'Moderator approval');
assert.equal(approved.status,'approved');
assert.ok(approved.public_id);
assert.deepEqual(ok(await visible(),'Explicitly shared projection'),[{id:approved.public_id,label:'Traccia community, non itinerario ufficiale',is_indexable:false}]);
const stale=await rpc('cima_gpx_withdraw_pending_private','owner',detail);
assert.equal(stale.status,409);
assert.equal(stale.data.code,'PT409');
denied(await rpc('cima_gpx_set_visibility','other',{...detail,p_share_publicly:false}),'Other account cannot revoke');
const [revoked]=ok(await rpc('cima_gpx_set_visibility','owner',{...detail,p_share_publicly:false}),'Owner revokes consent');
assert.equal(revoked.public_id,null);
assert.deepEqual(ok(await visible(),'Projection after revocation'),[]);
assert.equal(ok(await read('owner'),'Private history after revocation').length,2);

// A clean track with explicit consent must not require a reviewer.
const ordinary=[[[11.45,46.45],[11.451,46.451],[11.452,46.452],[11.453,46.453]]];
const [automatic]=ok(await submit('owner','Ordinary shared GPX',ordinary,true),'Ordinary consensual submit');
assert.equal(automatic.status,'approved');
assert.deepEqual(automatic.review_reasons,[]);
assert.ok(automatic.public_id);
assert.deepEqual(ok(await visible(),'Immediate community-only publication'),[
  {id:automatic.public_id,label:'Traccia community, non itinerario ufficiale',is_indexable:false}
]);
assert.ok(!ok(await read('other'),'Ordinary submission remains owner scoped').some(row=>row.id===automatic.id));
await rpc('cima_gpx_set_visibility','owner',{p_submission_id:automatic.id,p_share_publicly:false}).then(r=>ok(r,'Revoke ordinary public copy'));
assert.deepEqual(ok(await visible(),'Ordinary public copy revoked'),[]);
assert.ok(ok(await read('owner'),'Private copy retained').some(row=>row.id===automatic.id&&row.public_id===null));
console.log('PASS PostgREST HTTP: confirmed accounts, isolation, normal automatic approval, explicit projection, anomaly review and immediate revocation.');
