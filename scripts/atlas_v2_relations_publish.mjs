#!/usr/bin/env node
/**
 * Canonical relation read-model for the existing CimaBecco release.
 *
 * One source edge, two read directions; no DB writes, no second graph.
 * Private snapshot comes from the OIDC-only worker. Actual HTML files and
 * finalized canonical editorial identities are required for BOTH endpoints.
 * Native climbing hierarchy remains with the existing climbing renderer.
 * Stable 32 shards, no per-record files, no raw evidence or draft identities.
 */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {RELATION_SCHEMA as SCHEMA,SHARDS,relationShard,groupRelations,relationImage,nativeTrekkingRelation} from '../src/lib/atlasRelations.mjs';
export {SHARDS,relationShard};
const allowed=new Set(['part_of','next_stage','alternative_to','serves','related_to','destination_summit']);
const symmetric=new Set(['related_to','alternative_to']);
const safePath=p=>typeof p==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
const escape=v=>String(v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const start='<!-- atlas-relations-v1:start -->',end='<!-- atlas-relations-v1:end -->';

function identity(kind,id){return kind+':'+id;}
function isValidDestination(catalogEntry,kind,id,path,dist){
 return catalogEntry&&!catalogEntry.archive&&catalogEntry.identity?.kind===kind&&
  (catalogEntry.identity.id===id||catalogEntry.identity.aliases?.includes(id))&&
  catalogEntry.path===path&&safePath(path)&&
  typeof catalogEntry.name==='string'&&catalogEntry.name.trim()&&
  existsSync(join(dist,path.slice(1),'index.html'));
}
function renderLinks(links){
 const row=link=>'<a href="'+escape(link.p)+'">'+(link.i?'<img loading="lazy" decoding="async" alt="" width="96" height="72" src="'+escape(link.i)+'">':'')+'<strong>'+escape(link.n)+'</strong><small>'+escape(link.labels.join(' · '))+'</small>'+(link.a?'<small>'+escape(link.a)+'</small>':'')+'</a>';
 return start+'<section class="cb-atlas-relations" aria-label="Collegamenti del catalogo">'+
  '<h2>Esplora i collegamenti</h2>'+groupRelations(links).map(group=>'<h3>'+escape(group.title)+'</h3><div class="cima-seo-related">'+
  group.cards.slice(0,8).map(row).join('')+'</div>'+(group.cards.length>8?'<details><summary>Mostra altri '+(group.cards.length-8)+' collegamenti</summary><div class="cima-seo-related">'+group.cards.slice(8).map(row).join('')+'</div></details>':'')).join('')+
  '<p>Le associazioni tra luoghi non dimostrano accessibilità, condizioni del percorso o raggiungibilità della meta.</p></section>'+end;
}
function presentation(entry){
 const i=relationImage(entry.previewImage),a=entry.territory,g=entry.geometryPath;
 return {...(i?{i}:{}),...(typeof a==='string'&&a.length<=280&&a.trim()?{a}:{}),
 ...(typeof g==='string'&&/^\/data\/trekking-tracks\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(g)?{g}:{})};
}
export function generateRelationReadModel(snapshot,catalog,dist,geographic=null){
 if(snapshot?.schema!=='cimabecco.atlas-relations-private.v1'||
    !/^[a-f0-9]{32}$/.test(snapshot.sourceFingerprint??'')||
    !Number.isInteger(snapshot.expectedEdges)||!Array.isArray(snapshot.rows)||
    snapshot.rows.length!==snapshot.expectedEdges)throw Error('Unverified private relation snapshot');
 if(catalog?.version!==1||!Array.isArray(catalog.rows))throw Error('Missing canonical catalog');
 const byPath=new Map(),collisions=new Set();
 for(const entry of catalog.rows){
  if(!safePath(entry.path))continue;
  if(byPath.has(entry.path))collisions.add(entry.path);
  byPath.set(entry.path,entry);
 }
 const entries=new Map(),usedPairs=new Set(),skips={draft_endpoint:0,native_hierarchy:0,unapproved_type:0,unpublished_path:0,duplicate_symmetric:0};
 let pairs=0;
 function add(path,link){
  let values=entries.get(path);if(!values){values=new Map();entries.set(path,values);}
  values.set([link.t,link.d,link.p].join('|'),link);
 }
 for(const r of snapshot.rows){
  if(!r||typeof r.relation_type!=='string')throw Error('Invalid relation row');
  if(r.review_state==='hold_draft_endpoint'||r.source_publication_state!=='published'||r.target_publication_state!=='published'){
   skips.draft_endpoint++;continue;
  }
  if(!allowed.has(r.relation_type)){skips.unapproved_type++;continue;}
  if(r.relation_type==='part_of'&&r.source_kind?.startsWith('climbing_')){
   skips.native_hierarchy++;continue;
  }
  if(!['published_structural_or_service','published_source_context_not_access','destination_candidate_review'].includes(r.review_state))
   throw Error('Unapproved relation decision');
  const from=byPath.get(r.source_path),to=byPath.get(r.target_path);
  if(collisions.has(r.source_path)||collisions.has(r.target_path)||
     !isValidDestination(from,r.source_kind,r.source_id,r.source_path,dist)||
     !isValidDestination(to,r.target_kind,r.target_id,r.target_path,dist)||
     r.source_path===r.target_path){skips.unpublished_path++;continue;}
  // Existing mirror rows are one semantic source association.
  const sourceKey=identity(r.source_kind,r.source_id),targetKey=identity(r.target_kind,r.target_id);
  const pairKey=symmetric.has(r.relation_type)?
   [sourceKey,targetKey].sort().join('|')+'|'+r.relation_type:
   sourceKey+'|'+targetKey+'|'+r.relation_type;
  if(usedPairs.has(pairKey)){skips.duplicate_symmetric++;continue;}
  usedPairs.add(pairKey);pairs++;
  const kind=r.relation_type;
  add(from.path,{t:kind,d:symmetric.has(kind)?'both':'out',k:r.target_kind,n:to.name,p:to.path,...presentation(to)});
  add(to.path,{t:kind,d:symmetric.has(kind)?'both':'in',k:r.source_kind,n:from.name,p:from.path,...presentation(from)});
 }
 // Optional computed context comes solely from the current build's canonical
 // sitemap and real coordinates; it is not a private/source graph edge.
 let geographicPairs=0;
 if(geographic){
  if(geographic.schema!=='cimabecco.seo-geographic-context.v1'||!Array.isArray(geographic.pairs)||geographic.maxKm!==8||geographic.maxDegree!==8)throw Error('Invalid geographic context');
  const geoSeen=new Set(),degree=new Map();
  for(const r of geographic.pairs){
   if(!safePath(r.from)||!safePath(r.to)||r.from===r.to||!['nearby_place','nearby_route_start'].includes(r.kind)||!Number.isFinite(r.km)||r.km<0||r.km>8)throw Error('Invalid computed geographic pair');
   const pair=[r.from,r.to].sort().join('|');
   if(geoSeen.has(pair))throw Error('Duplicate geographic pair');geoSeen.add(pair);
   for(const p of [r.from,r.to]){degree.set(p,(degree.get(p)||0)+1);if(degree.get(p)>8)throw Error('Unbounded geographic links');}
   const from=byPath.get(r.from),to=byPath.get(r.to);
   if(!from||!to||from.archive||to.archive||collisions.has(r.from)||collisions.has(r.to)||!existsSync(join(dist,r.from.slice(1),'index.html'))||!existsSync(join(dist,r.to.slice(1),'index.html')))continue;
   const d=r.km.toLocaleString('it-IT',{maximumFractionDigits:1})+' km in linea d’aria';
   add(from.path,{t:r.kind,d:r.kind==='nearby_place'?'both':'out',k:to.identity?.kind||'',n:to.name,p:to.path,...presentation(to),a:d});
   add(to.path,{t:r.kind,d:r.kind==='nearby_place'?'both':'in',k:from.identity?.kind||'',n:from.name,p:from.path,...presentation(from),a:d});
   geographicPairs++;
  }
 }
 const byShard=Array.from({length:SHARDS},()=>({}));
 let backlinks=0,htmlUpdated=0;
 for(const [path,map] of [...entries.entries()].sort((a,b)=>a[0].localeCompare(b[0],'en'))){
  const links=[...map.values()].sort((a,b)=>a.t.localeCompare(b.t,'en')||a.p.localeCompare(b.p,'en')||a.d.localeCompare(b.d,'en'));
  const unique=new Set(links.map(l=>[l.t,l.d,l.p].join('|')));
  if(unique.size!==links.length)throw Error('Duplicate public relation');
  backlinks+=links.length;
  byShard[relationShard(path)][path]=links;
  const file=join(dist,path.slice(1),'index.html');
  let html=readFileSync(file,'utf8');
  const from=html.indexOf(start),to=html.indexOf(end);
  if((from>=0)!==(to>=0))throw Error('Partial pre-existing relations markup: '+path);
  if(from>=0){if(to<=from)throw Error('Broken markup: '+path);html=html.slice(0,from)+html.slice(to+end.length);}
  if(!html.includes('</main>'))throw Error('Canonical dossier has no main element: '+path);
  const display=links.filter(link=>{const present=html.includes(escape(link.p)+'"');return !(present&&(nativeTrekkingRelation(path,link)||link.t==='nearby_place'||link.t==='nearby_route_start'));});
  writeFileSync(file,display.length?html.replace('</main>',renderLinks(display)+'\n</main>'):html);
  htmlUpdated++;
 }
 const directory=join(dist,'data','atlas','relations-v1');mkdirSync(directory,{recursive:true});
 for(let i=0;i<SHARDS;i++){
  const sorted=Object.fromEntries(Object.entries(byShard[i]).sort(([a],[b])=>a.localeCompare(b,'en')));
  writeFileSync(join(directory,String(i).padStart(2,'0')+'.json'),
   JSON.stringify({schema:SCHEMA,entries:sorted})+'\n');
 }
 const index={schema:SCHEMA,sourceFingerprint:snapshot.sourceFingerprint,sourceEdges:snapshot.expectedEdges,
  projectedPairs:pairs,readDirections:backlinks,affectedDossiers:entries.size,shards:SHARDS,skipped:skips,...(geographic?{geographicPairs}:{})};
 writeFileSync(join(directory,'index.json'),JSON.stringify(index)+'\n');
 return {...index,htmlUpdated};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const source=process.argv[2]??'build/atlas-v2-shadow/relations-private.json',dist=process.argv[3]??'dist';
 if(!source.startsWith('build/atlas-v2-shadow/')||!existsSync(source))throw Error('Private relation export is required');
 const catalog=JSON.parse(readFileSync(join(dist,'data','atlas','editorial-catalog-v1.json'),'utf8'));
 const geoFile='build/seo-geographic-context-v1.json';
 const result=generateRelationReadModel(JSON.parse(readFileSync(source,'utf8')),catalog,dist,existsSync(geoFile)?JSON.parse(readFileSync(geoFile,'utf8')):null);
 console.log(JSON.stringify({macrostep:2,completed:true,...result}));
 if(result.sourceEdges>0&&result.projectedPairs===0)throw Error('No canonical links resolved; abort publication');
}
