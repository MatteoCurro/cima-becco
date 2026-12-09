import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
const types={climbing_crag:'site',climbing_sector:'sector',climbing_route:'route'};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const credit='https://www.cimabecco.it/fonti-e-crediti/';
const fields=['lengthReportedM','boltsCountReported','pitchesReported','rockTypeReported','boltingTypeReported','orientationReported','accessReported'];
const basic=new Set(['name','gradeReported','gradeSystemReported',...fields]);
const isText=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
export function isManualClimbingRequest(q){
 return q.publication_state==='draft'&&Object.hasOwn(types,q.kind)&&uuid.test(q.entity_id)&&q.atlas_id==='cimabecco:'+q.entity_id&&q.payload.id===q.atlas_id&&q.payload.kind===types[q.kind]&&q.payload.source==='manual'&&isText(q.payload.editorialEvidence,10,1200)&&Object.keys(q.external_fields).length===0&&[q.source_path,q.source_pointer,q.source_blob_sha].every(v=>v==null);
}
function factValid(key,value,kind){
 if(['lengthReportedM','boltsCountReported','pitchesReported'].includes(key)){
  const [min,max]=key==='lengthReportedM'?[2,2000]:key==='boltsCountReported'?[0,200]:[1,80];
  return kind==='route'&&Number.isInteger(value)&&value>=min&&value<=max;
 }
 if(kind==='route'&&['rockTypeReported','boltingTypeReported'].includes(key))return false;
 return isText(value,2,key==='accessReported'?180:80);
}
function sourceFact(id){return {sourceProvider:'cimabecco',sourceUrl:credit,sourceEntityId:id,method:'editorial_admin_revision'};}
export function projectClimbingRevision(original,specs,changes){
 if(!Object.keys(changes).length)return structuredClone(original);
 const out=applyRevisionFields(original,specs,changes);
 const changed=Object.keys(changes).map(k=>specs.find(s=>s.field_key===k)?.path);
 if(changed.some(p=>p?.length!==1||!basic.has(p[0])))throw Error('Climbing field has no public contract');
 for(const [key,value] of Object.entries(out)){
  if(fields.includes(key)&&value!=null&&!factValid(key,value,out.kind))throw Error('Invalid climbing fact: '+key);
 }
 if(!isText(out.name,2,300))throw Error('Invalid climbing name');
 if(out.name!==original.name&&!out.id.startsWith('cimabecco:'))out.permalinkName=original.permalinkName??original.name;
 for(const p of changed){
  const k=p[0];if(!fields.includes(k))continue;
  const provenance={...out.factProvenance};
  if(out[k]==null){delete out[k];delete provenance[k];}
  else provenance[k]=sourceFact(out.id);
  if(Object.keys(provenance).length)out.factProvenance=provenance;else delete out.factProvenance;
 }
 return out;
}
export function insertManualClimbing(catalog,requests){
 const result=structuredClone(catalog),oldLinks=buildClimbingPermalinks(result.records),byId=new Map(result.records.map(r=>[r.id,r]));
 const pending=[...requests],inserted=[];
 // Parents must be public or included in this very batch. Never infer them by name.
 while(pending.length){
  const start=pending.length;
  for(let i=pending.length-1;i>=0;i--){
   const q=pending[i];
   if(!isManualClimbingRequest(q)||byId.has(q.atlas_id))throw Error('Invalid or duplicate manual climbing identity');
   const p=q.payload,kind=types[q.kind],parent=kind==='site'?null:byId.get(p.parentId);
   if(kind!=='site'&&!parent)continue;
   if(kind==='site'&&p.parentId!=null)throw Error('Unexpected root parent');
   if(parent&& !['site','sector','subsector'].includes(parent.kind))throw Error('Invalid parent');
   const row={id:q.atlas_id,kind:kind==='sector'&&parent.kind!=='site'?'subsector':kind,name:p.name,parentId:parent?.id??null,sourceProvider:'cimabecco',sourceUrl:credit,sourceOnly:false};
   if(kind!=='route'){
    if(p.point&&Number.isFinite(p.point.lat)&&Number.isFinite(p.point.lon)&&p.point.lat>=35&&p.point.lat<=48&&p.point.lon>=6&&p.point.lon<=20)row.point={lat:p.point.lat,lon:p.point.lon,method:'editorial_point',role:kind==='site'?'site_reference':'sector_reference'};
    else if(kind==='sector'){
     let root=parent;const seen=new Set();
     while(root&&root.kind!=='site'&&!seen.has(root.id)){seen.add(root.id);root=byId.get(root.parentId);}
     if(!root?.point)throw Error('Missing mapped site');
     row.point={lat:root.point.lat,lon:root.point.lon,method:'source_parent_site_reference',role:'site_reference_not_sector',coordinateSourceKey:root.id};
    }else throw Error('New crag requires a real location');
   }
   if(kind==='route'&&p.gradeReported!=null){if(!isText(p.gradeReported,1,40))throw Error('Invalid grade');row.gradeReported=p.gradeReported;}
   const projected=projectClimbingRevision(row,q.specs,q.queued_fields);
   if(!isText(projected.name,2,300))throw Error('Invalid climbing name');
   byId.set(row.id,projected);result.records.push(projected);inserted.push({request:q,record:projected});
   pending.splice(i,1);
  }
  if(pending.length===start)throw Error('Missing or cyclic climbing parent');
 }
 result.counts={};for(const r of result.records)result.counts[r.kind]=(result.counts[r.kind]??0)+1;
 const links=buildClimbingPermalinks(result.records);
 if(links.rows.length!==result.records.length)throw Error('Climbing hierarchy incomplete');
 for(const r of oldLinks.rows)if(links.byRecord.get(r.id)?.path!==r.path)throw Error('Existing climbing permalink would change');
 return {catalog:result,inserted:inserted.map(({request,record})=>({request_id:request.request_id,entity_id:request.entity_id,path:links.byRecord.get(record.id).path}))};
}
