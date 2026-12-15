import {isDeepStrictEqual} from 'node:util';
/** Separate source/application releases from queued CMS releases.
 * An in-flight stage always wins: retry the exact staged pack before advancing.
 */
export function releasePlan(state,lane){
 if(!['data','cms'].includes(lane))throw Error('Unknown release lane');
 if(!state||!Number.isInteger(state.pending)||state.pending<0)throw Error('Invalid release state');
 if(state.stage_id)return {lane:state.stage_kind==='rollback'?'rollback':'recovery',mode:'reuse',build:true};
 if(lane==='data')return {lane,mode:state.active_sha?'reuse':'none',build:true};
 return {lane,mode:state.pending?'generate':'none',build:state.pending>0};
}
export function checkCatalogRelease(live,candidate,pack,lane,rollbackRemoved=[]){
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 assert(['data','cms','recovery','rollback'].includes(lane),'Unknown catalog lane');
 assert(live?.version===1&&candidate?.version===1&&Array.isArray(live.rows)&&Array.isArray(candidate.rows),'Invalid catalog');
 const byPath=new Map(candidate.rows.map(r=>[r.path,r])),liveByPath=new Map(live.rows.map(r=>[r.path,r]));
 assert(byPath.size===candidate.rows.length&&liveByPath.size===live.rows.length,'Duplicate catalog paths');
 const approved=new Map();
 for(const q of pack?.plan?.requests??[]){
  if(!q.new_identity)continue;
  assert(typeof q.public_path==='string'&&!approved.has(q.public_path),'Duplicate approved path');
  approved.set(q.public_path,q);
  const next=byPath.get(q.public_path);
  assert(next&&!next.archive&&next.identity?.kind===q.kind&&next.identity?.id===q.atlas_id,'Approved identity missing or changed: '+q.public_path);
 }
 const removals=new Map();
 assert(Array.isArray(rollbackRemoved)&&(!rollbackRemoved.length||lane==='rollback'),'Unexpected rollback allowlist');
 for(const r of rollbackRemoved){
  assert(typeof r.path==='string'&&typeof r.kind==='string'&&typeof r.id==='string'&&!removals.has(r.path),'Invalid rollback identity');
  assert(!byPath.has(r.path),'Authorized rollback identity still present: '+r.path);
  if(liveByPath.has(r.path))removals.set(r.path,r);
 }
 const removedNow=removals.size;
 for(const row of live.rows){
  const next=byPath.get(row.path);
  if(!next&&lane==='rollback'){
   const allowed=removals.get(row.path);
   assert(allowed&&row.identity?.kind===allowed.kind&&row.identity?.id===allowed.id&&!row.archive,'Unapproved rollback removal: '+row.path);
   removals.delete(row.path);continue;
  }
  assert(next,'Existing catalog path missing: '+row.path);
  assert(next.archive===row.archive,'Archive status changed: '+row.path);
  assert(isDeepStrictEqual(next.identity,row.identity),'Existing identity changed: '+row.path);
 }
 assert(removals.size===0,'Incomplete rollback validation');
 let upstream=0,editorial=0;
 for(const row of candidate.rows){
  if(liveByPath.has(row.path))continue;
  if(approved.has(row.path))editorial++;
  else if(lane==='data'){
   assert(!String(row.identity?.id??'').startsWith('c2c:'),'Unapproved Camptocamp identity in data lane: '+row.path);
   upstream++;
  }
  else throw Error('Unapproved CMS path: '+row.path);
 }
 return {lane,existingPathsPreserved:live.rows.length-removedNow,rollbackRemovals:removedNow,candidatePaths:candidate.rows.length,upstreamAdditions:upstream,editorialAdditions:editorial};
}
