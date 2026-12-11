/** Separate source/application releases from queued CMS releases.
 * An in-flight stage always wins: retry the exact staged pack before advancing.
 */
export function releasePlan(state,lane){
 if(!['data','cms'].includes(lane))throw Error('Unknown release lane');
 if(!state||!Number.isInteger(state.pending)||state.pending<0)throw Error('Invalid release state');
 if(state.stage_id)return {lane:'recovery',mode:'reuse',build:true};
 if(lane==='data')return {lane,mode:state.active_sha?'reuse':'none',build:true};
 return {lane,mode:state.pending?'generate':'none',build:state.pending>0};
}
export function checkCatalogRelease(live,candidate,pack,lane){
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 assert(['data','cms','recovery'].includes(lane),'Unknown catalog lane');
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
 for(const row of live.rows){
  const next=byPath.get(row.path);
  assert(next,'Existing catalog path missing: '+row.path);
  assert(next.archive===row.archive,'Archive status changed: '+row.path);
  assert(JSON.stringify(next.identity??null)===JSON.stringify(row.identity??null)||(
    next.identity?.kind===row.identity?.kind&&next.identity?.id===row.identity?.id&&
    Object.keys(next.identity??{}).length===Object.keys(row.identity??{}).length&&
    Object.keys(next.identity??{}).every(k=>next.identity[k]===row.identity?.[k])
  ),'Existing identity changed: '+row.path);
 }
 let upstream=0,editorial=0;
 for(const row of candidate.rows){
  if(liveByPath.has(row.path))continue;
  if(approved.has(row.path))editorial++;
  else if(lane==='data')upstream++;
  else throw Error('Unapproved CMS path: '+row.path);
 }
 return {lane,existingPathsPreserved:live.rows.length,candidatePaths:candidate.rows.length,upstreamAdditions:upstream,editorialAdditions:editorial};
}
