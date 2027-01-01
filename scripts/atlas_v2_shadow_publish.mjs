#!/usr/bin/env node
/**
 * Shadow publisher for the CURRENT frontend contracts. Uses the deployed data
 * tree for envelopes, source-only records and immutable unowned resources.
 * Rebuilds owned records from the DB, validates original field hashes, and
 * assembles compound trekking documents using their canonical child records.
 * Never writes public/, dist/ or a release. Unmapped records block cutover.
 */
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync,existsSync,statSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {withCaiDisplayName} from './stage_cai_public_catalog_v1.mjs';
import {findTrailLandmark,indexTrailLandmarks} from '../src/lib/trailNumberTitle.js';
import {mergeRefugesForSeo} from './merge_refuges_for_seo.mjs';
import {mergeSheltersForSeo} from './merge_shelters_for_seo.mjs';
import {mergeSettlementsForSeo} from './merge_settlements_for_seo.mjs';
import {applyRuralStructureEvidence} from '../src/lib/ruralStructureEvidence.js';
import {execFileSync} from 'node:child_process';
import {projectTrack,extendTrackTile} from './atlas_v2_track_projection.mjs';
import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';
import {projectCaiContacts} from '../src/lib/caiContactProjection.mjs';
import {pointerPath,valueAt} from './atlas_v2_record_projection.mjs';
import {routeDataset,projectC2cRoutes,isC2cRouteRequest} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {isLegacyPersonRequest,legacyPersonIdentity} from '../supabase/functions/atlas-v2-private-queue-worker/legacy_person_catalog.mjs';
import {selectPublicMountaineers} from './public_activity_directory.mjs';
import {personPermalink} from '../src/lib/personPermalink.mjs';
import {insertC2cSummits,isC2cSummitRequest} from './atlas_v2_new_summits.mjs';
import {insertManualClimbing,projectClimbingRevision} from './atlas_v2_new_climbing.mjs';
import {attachQueuedRequests,queueReleasePlan} from './atlas_v2_queue_projection.mjs';
const [baselineArg,exportArg,outputArg,queueArg]=process.argv.slice(2);
if(!baselineArg||!exportArg||!outputArg)throw Error('Usage: baseline-data-directory published-records.ndjson build/atlas-v2-shadow/output');
const baseline=resolve(baselineArg),out=resolve(outputArg);
if(!relative(process.cwd(),out).startsWith('build/atlas-v2-shadow/')||existsSync(out))throw Error('Output must be a new private shadow directory');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
let rows=readFileSync(exportArg,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
if(rows.length===0||rows.some(r=>r.publication_state!=='published'||!r.payload||!r.atlas_id||!r.kind)||new Set(rows.map(r=>r.kind+':'+r.atlas_id)).size!==rows.length)throw Error('Invalid published snapshot');
const batch=queueArg?attachQueuedRequests(rows,JSON.parse(readFileSync(queueArg,'utf8'))):null;
if(batch)rows=batch.rows;
const files=new Map(),routeIndex=new Map(),stats={},failures=[],claims=new Set();
function file(path){
 if(typeof path!=='string'||path.includes('..')||path.startsWith('/')||!path.endsWith('.json'))throw Error('Unsafe source path');
 if(!files.has(path)){const original=JSON.parse(readFileSync(join(baseline,path),'utf8'));files.set(path,{original,output:structuredClone(original),dirty:false});}
 return files.get(path);
}
function getAt(doc,pointer){return valueAt(doc,pointerPath(pointer))}
function putAt(doc,pointer,value){
 const path=pointerPath(pointer),parent=path.length===1?doc:valueAt(doc,path.slice(0,-1));
 if(!parent||typeof parent!=='object'||!Object.hasOwn(parent,path.at(-1)))throw Error('Existing record pointer required');
 parent[path.at(-1)]=structuredClone(value);
}
// Use the SAME release transformations, pinned to the deployed source commit.
const deployedCommit='76b6fd8f1d468e1c94fd63352e5fc26799666edd';
const fromGit=path=>execFileSync('git',['show',deployedCommit+':'+path],{maxBuffer:24*1024*1024});
const namesConfig=JSON.parse(fromGit('data/osm2cai/name-release-v1.json'));
const titleBytes=fromGit('data/osm2cai/route-display-names-v1.json');
if(!namesConfig.enabled||createHash('sha256').update(titleBytes).digest('hex')!==namesConfig.idsSha256)throw Error('Pinned CAI titles not verified');
const caiNames=JSON.parse(titleBytes);
const data=p=>JSON.parse(readFileSync(join(baseline,p),'utf8'));
const legacyManifest=JSON.parse(readFileSync(new URL('../data/camptocamp/summit-geonames-crosswalk-v1.json',import.meta.url),'utf8'));
if(legacyManifest.schema!=='c2c-geonames-summit-crosswalk-v1'||legacyManifest.rows.length!==499)throw Error('Invalid GeoNames reconciliation manifest');
const legacyEntries=new Map(legacyManifest.rows.map(r=>[r.external_id,r]));
if(legacyEntries.size!==499||new Set(legacyManifest.rows.map(r=>r.geonames_id)).size!==499)throw Error('Nonunique GeoNames crosswalk');
const legacyTiles=new Map();
const legacyContext={entries:legacyEntries,tileSize:data('peaks/index.json').tile,getRow(entry){
 if(!/^\d+_\d+$/.test(entry.tile))throw Error('Invalid legacy tile');
 if(!legacyTiles.has(entry.tile))legacyTiles.set(entry.tile,data('peaks/'+entry.tile+'.json'));
 return legacyTiles.get(entry.tile).find(r=>String(r[0])===entry.geonames_id);
}};
const places=applyRuralStructureEvidence(mergeSettlementsForSeo(mergeSheltersForSeo(mergeRefugesForSeo(
 data('alpine-places.json').places??[],data('atlas/refuges-v1.json')),data('atlas/shelters-v1.json')),data('atlas/settlements-v1.json')),data('atlas/alpine-structure-evidence-v1.json'));
const summits=data('atlas/summits-v1.json').entities.filter(e=>e.kind==='summit'&&e.quality?.gate==='G2'&&e.quality?.seoIndexable===true&&!e.quality?.reviewRequired&&!e.quality?.slugRequiresReview&&e.geo?.point&&e.textSources?.some(t=>t.text&&t.licence&&t.sourceUrl)&&e.media?.some(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.licence&&m.author));
const peaks=Object.keys(data('peaks/index.json').cells).filter(key=>/^(35|40|45)_(0|5|10|15)$/.test(key))
 .flatMap(key=>data('peaks/'+key+'.json'))
 .filter(([id,,lat,lng,,,country,feature])=>Number.isSafeInteger(id)&&Number.isFinite(lat)&&Number.isFinite(lng)&&country==='IT'&&['MT','PK'].includes(feature))
 .map(([id,name,lat,lng])=>({id:'geonames:'+id,name,lat,lng,kind:'summit'}));
const landmarks=indexTrailLandmarks([
 ...places.filter(p=>p.osmUrl?.startsWith('https://www.openstreetmap.org/')||p.id).map(({id,slug,name,lat,lng,kind,osmUrl})=>({id:id||osmUrl||slug,name,lat,lng,kind})),
 ...summits.map(e=>({id:'geonames:'+e.sourceIds.geonames,name:e.name,...e.geo.point,kind:'summit'})),
 ...peaks,
]);
function adaptTrail(route){
 const renamed=withCaiDisplayName(route,caiNames),landmark=findTrailLandmark(renamed,landmarks);
 return landmark?{...renamed,titleLandmark:landmark}:renamed;
}
function addRouteFile(path){
 const f=file(path),a=Array.isArray(f.original)?f.original:f.original.routes;
 if(!Array.isArray(a))return;
 for(let i=0;i<a.length;i++){const r=a[i];if(typeof r?.slug!=='string')continue;
  const list=routeIndex.get(r.slug)??[];list.push({path,pointer:(Array.isArray(f.original)?'/':'/routes/')+i});routeIndex.set(r.slug,list);
 }
}
for(const name of readdirSync(join(baseline,'routes-tiles')).sort())if(name.endsWith('.json'))addRouteFile('routes-tiles/'+name);
if(existsSync(join(baseline,'routes.json')))addRouteFile('routes.json');
function sourceLocation(row){
 const p=row.source_path;
 if(typeof p!=='string'||!p.startsWith('public/data/'))throw Error('Unsupported source path');
 return {path:p.slice('public/data/'.length),pointer:row.source_pointer};
}
function claim(row,loc,value){
 const key=loc.path+'#'+loc.pointer;if(claims.has(key))throw Error('Duplicate projection target');
 const f=file(loc.path);
 putAt(f.output,loc.pointer,value);claims.add(key);f.dirty=true;
}
function assertSame(value,original){
 if(!equal(value,original)){
  const keys=[...new Set([...Object.keys(value??{}),...Object.keys(original??{})])].filter(k=>!equal(value?.[k],original?.[k])).sort();
  throw Error('Source adapter mismatch: '+keys.slice(0,12).join(','));
 }
}
function overlay(row,restored){
 // Legacy description publications already have an independent, live frontend
 // overlay. Keep that contract; only structured revisions explicitly approved
 // for the dataset publisher can be baked into the JSON here.
 const fields=row.approved_fields??{};
 if(Object.keys(fields).length&&!Array.isArray(row.specs))throw Error('Approved revision lacks registry');
 return applyRevisionFields(restored,row.specs??[],fields);
}
const featuredSource=JSON.parse(fromGit('public/data/routes.json'));
const featuredRows=Array.isArray(featuredSource)?featuredSource:featuredSource.routes;
const featuredBySlug=new Map(featuredRows.map(r=>[r.slug,r]));
if(featuredBySlug.size!==featuredRows.length)throw Error('Duplicate featured source identities');
const featuredVariantKeys=new Set(['coordinates','elevationAvailable','elevationEstimatedAt','elevationSource','gainM','lossM','stops','waterSources','titleLandmark']);
let featuredVariants=0;
function projectRoute(row){
 const edited=value=>row.track_projection?projectTrack(overlay(row,value),row.track_projection,row.track_snapshot):overlay(row,value);
 const locs=routeIndex.get(row.atlas_id)??[];
 if(!locs.length)throw Error('Existing route path missing');
 const ref=row.external_fields?.['/coordinates'];
 if(!ref||Object.keys(row.external_fields).length!==1||!ref.field_sha256)throw Error('Unsupported route archive fields');
 const tiles=locs.filter(loc=>loc.path!=='routes.json');
 if(tiles.length>1)throw Error('Duplicate canonical route tiles');
 const primary=tiles[0]??locs[0],primaryOriginal=getAt(file(primary.path).original,primary.pointer);
 if(!Array.isArray(primaryOriginal.coordinates)||primaryOriginal.coordinates.length!==ref.point_count||hash(primaryOriginal.coordinates)!==ref.field_sha256)throw Error('Original geometry field hash mismatch');
 const reconstructed={...row.payload,coordinates:structuredClone(primaryOriginal.coordinates)};
 const canonical=adaptTrail(reconstructed);
 assertSame(canonical,primaryOriginal);
 const prepared=[{loc:primary,value:adaptTrail(edited(reconstructed))}];
 let variants=0;
 for(const loc of locs.filter(x=>x!==primary)){
  if(loc.path!=='routes.json')throw Error('Unrecognized route representation');
  const original=getAt(file(loc.path).original,loc.pointer);
  if(equal(canonical,original)){prepared.push({loc,value:adaptTrail(edited(reconstructed))});continue;}
  // Existing routes.json is a separately authored featured representation.
  // Its pinned source may contain an independent elevation/POI variant.
  // Preserve it exactly; never substitute the canonical GPX for its trace.
  const source=featuredBySlug.get(row.atlas_id);
  if(!source||source.sourceUrl!==reconstructed.sourceUrl||source.slug!==reconstructed.slug)throw Error('Featured source identity mismatch');
  const featured=adaptTrail(source);
  assertSame(featured,original);
  const changes=[...new Set([...Object.keys(canonical),...Object.keys(featured)])].filter(k=>!equal(canonical[k],featured[k]));
  if(changes.some(k=>!featuredVariantKeys.has(k)))throw Error('Unmapped featured variant: '+changes.join(','));
  prepared.push({loc,value:adaptTrail(edited(source))});variants++;
 }
 if(row.track_projection){const mf=file('routes-manifest.json');extendTrackTile(mf.output,row.atlas_id,row.track_projection.coordinates);mf.dirty=true;}
 for(const {loc,value} of prepared)claim(row,loc,value);
 featuredVariants+=variants;
}
function projectDirect(row){
 const loc=sourceLocation(row),original=getAt(file(loc.path).original,loc.pointer);
 if(!original||typeof original!=='object')throw Error('Original record missing');
 if(Object.keys(row.external_fields??{}).length)throw Error('Unsupported external record fields');
 const restored=structuredClone(row.payload);
 // Existing settlement/shelter seed adds only these documented CMS annotations
 // for the official support point; source metadata remains privately retained.
 if(row.atlas_id==='official:falcade:bosch-brusa'){
  if(!Object.hasOwn(original,'editorialStatus')&&restored.editorialStatus==='linked')delete restored.editorialStatus;
  if(!Object.hasOwn(original,'classificationEvidence')&&restored.classificationEvidence?.sourceUrl===restored.classificationSource)delete restored.classificationEvidence;
 }
 assertSame(restored,original);
 const projected=row.kind.startsWith('climbing_')?projectClimbingRevision(restored,row.specs??[],row.approved_fields??{}):overlay(row,restored);
 const final=row.kind==='cai'&&row.approved_cai_contact_content!==undefined?
  projectCaiContacts(projected,row.atlas_id,row.approved_cai_contact_content,row.approved_cai_contact_evidence):projected;
 claim(row,loc,final);
}
function projectTrekChild(row){
 const loc=sourceLocation(row),f=file(loc.path),original=getAt(f.original,loc.pointer);
 const restored=structuredClone(row.payload);
 const parentPath=loc.pointer.split('/').slice(0,-2).join('/');
 const parent=getAt(f.original,parentPath);
 const expectedType=loc.pointer.includes('/documentedVariants/')?'variant':'stage';
 if(restored.recordType!==expectedType||restored.slug!==original.slug)throw Error('Trekking child identity mismatch');
 if(!Object.hasOwn(original,'recordType'))delete restored.recordType;
 if(!Object.hasOwn(original,'region')&&restored.region===parent.region)delete restored.region;
 if(!Object.hasOwn(original,'description')&&restored.description===restored.editorial?.description)delete restored.description;
 assertSame(restored,original);
 const projected=overlay(row,restored);
 // The source shape is editorial.description for these stage records.
 if(!Object.hasOwn(original,'description')&&Object.hasOwn(projected,'description')){
  if(!projected.editorial||typeof projected.editorial!=='object')throw Error('Missing stage text adapter');
  projected.editorial.description=projected.description;delete projected.description;
 }
 claim(row,loc,projected);
}
function projectTrekRoot(row){
 const loc=sourceLocation(row),f=file(loc.path),original=getAt(f.original,loc.pointer),assembled=getAt(f.output,loc.pointer);
 const restored=structuredClone(row.payload);
 if(restored.recordType!=='project'||restored.slug!==original.slug||restored.stageCount!==(original.documentedStages??[]).length||restored.variantCount!==(original.documentedVariants??[]).length)throw Error('Trekking project identity mismatch');
 for(const k of ['recordType','stageCount','variantCount'])if(!Object.hasOwn(original,k))delete restored[k];
 for(const k of ['documentedStages','documentedVariants']){
  const ref=row.external_fields?.['/'+k];
  if(!ref||ref.source_pointer!==loc.pointer+'/'+k||ref.source_blob_sha!==row.source_blob_sha)throw Error('Trekking composition reference mismatch');
  if(!Object.hasOwn(original,k))continue;
  if(!Array.isArray(original[k])||original[k].some((_,i)=>!claims.has(loc.path+'#'+loc.pointer+'/'+k+'/'+i)))throw Error('Trekking child not reconstructed');
  restored[k]=structuredClone(original[k]);
 }
 assertSame(restored,original);
 const projected=overlay(row,restored);
 for(const k of ['documentedStages','documentedVariants'])if(Object.hasOwn(original,k))projected[k]=structuredClone(assembled[k]);
 claim(row,loc,projected);
}
function run(row,fn){
 const s=stats[row.kind]??={records:0,projected:0,blocked:0};s.records++;
 try{fn(row);s.projected++}catch(e){s.blocked++;failures.push({kind:row.kind,atlas_id:row.atlas_id,reason:e instanceof Error?e.message:'Unknown projection error',sourcePath:row.source_path??null});}
}
for(const row of rows.filter(r=>r.kind!=='trekking'))run(row,row.kind==='trail'?projectRoute:projectDirect);
for(const row of rows.filter(r=>r.kind==='trekking'&&r.payload.recordType!=='project'))run(row,projectTrekChild);
for(const row of rows.filter(r=>r.kind==='trekking'&&r.payload.recordType==='project'))run(row,projectTrekRoot);
// Each typed family is projected independently, and all must pass.
if(batch?.drafts.length){
 // The private person payload is never exported. Verify the public legacy
 // dossier and release only the approved editorial supplement to its exact URL.
 const personRequests=batch.drafts.filter(isLegacyPersonRequest);
 if(personRequests.length){
  const legacy=data('atlas/people-v1.json');
  const publicPeople=legacy.releaseChannel==='ALPINE_PEOPLE_LINKS'?selectPublicMountaineers(legacy.entities??[]):[];
  for(const q of personRequests){
   const expected=legacyPersonIdentity(q.atlas_id);
   const p=publicPeople.find(p=>'wikidata:'+p.qid===q.atlas_id);
   if(!p||p.name!==expected.name||personPermalink(p.name,p.qid)!==expected.path){
    failures.push({kind:q.kind,atlas_id:q.atlas_id,reason:'Existing public person identity mismatch'});continue;
   }
   batch.accepted.find(a=>a.request_id===q.request_id).public_path=expected.path;
  }
 }
 const groups=[
  {path:'atlas/climbing-curated-public-v1.json',rows:batch.drafts.filter(q=>!isLegacyPersonRequest(q)&&!isC2cSummitRequest(q)&&!isC2cRouteRequest(q)),project:insertManualClimbing},
  {path:'atlas/summits-v1.json',rows:batch.drafts.filter(isC2cSummitRequest),project:(catalog,requests)=>insertC2cSummits(catalog,requests,legacyContext)},
  {path:routeDataset,rows:batch.drafts.filter(isC2cRouteRequest),project:projectC2cRoutes}
 ];
 for(const group of groups){
  if(!group.rows.length)continue;
  const f=file(group.path);
  try{
   const result=group.project(f.output,group.rows);
   f.output=result.catalog;f.dirty=true;
   const byRequest=new Map(result.inserted.map(x=>[x.request_id,x]));
   for(const a of batch.accepted)if(byRequest.has(a.request_id))a.public_path=byRequest.get(a.request_id).path;
  }catch(e){for(const row of group.rows)failures.push({kind:row.kind,atlas_id:row.atlas_id,reason:e instanceof Error?e.message:'New identity projection failed'});}
 }
}
// Complete data tree: passthrough source-only records, assets, indices and
// manifests are intentionally unchanged; only successful canonical records
// have been replaced. A blocked record never disappears from the shadow.
mkdirSync(out,{recursive:true});
cpSync(baseline,join(out,'data'),{recursive:true,errorOnExist:true,force:false});
let rewritten=0,semanticChanges=0;
for(const [path,f] of files)if(f.dirty){
 const dest=join(out,'data',path);
 if(!equal(f.original,f.output))semanticChanges++;
 writeFileSync(dest,JSON.stringify(f.output)+'\n');rewritten++;
 if(!equal(JSON.parse(readFileSync(dest,'utf8')),f.output))throw Error('JSON readback mismatch');
}
const plan=batch?queueReleasePlan(batch,failures):null;
if(plan)writeFileSync(join(out,'publication-plan.json'),JSON.stringify(plan,null,2)+'\n',{flag:'wx',mode:0o600});
const report={queue:plan?{requested:batch.accepted.length+batch.blocked.length,projected:plan.requests.length,blocked:plan.blocked.length,legacyOverlayActions:plan.requests.filter(r=>Object.keys(r.legacy_content).length>0).length}:null,schema:'cimabecco.atlas-shadow-publisher.v1',published:false,complete:failures.length===0&&(!plan||plan.complete),records:rows.length,projected:rows.length-failures.length,blocked:failures.length,rewrittenFiles:rewritten,semanticChanges,featuredVariants,stats,failures};
writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,failures:undefined}));
if(failures.length&&!batch)console.log(JSON.stringify({blockerGroups:Object.entries(failures.reduce((m,r)=>(m[r.kind+': '+r.reason]=(m[r.kind+': '+r.reason]??0)+1,m),{})).sort((a,b)=>b[1]-a[1]).slice(0,20)}));
