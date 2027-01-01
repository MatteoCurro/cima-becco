import {editorialPhotoCredit} from './atlas_v2_photo_credits.mjs';
import {relationImage} from '../src/lib/atlasRelations.mjs';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {projectLocationCovers} from './atlas_v2_location_covers.mjs';
import {editorialSeedTag} from '../src/lib/atlasEditorialSeed.mjs';
import {editorialShard} from '../src/lib/atlasEditorialShard.mjs';
import {resolveVerifiedRouteAssociations,appendAssociationSections} from './atlas_v2_c2c_associations.mjs';
const types=new Set(['related_to','access_via','located_in','serves','part_of','born_in','ascension_of','participant_in','ascension_via','first_ascended_by','opened_by']);
const sha=b=>createHash('sha256').update(b).digest('hex');
const validPath=p=>typeof p==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const license=new Set(['own-authorized','CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0','CC-BY-2.5','CC-BY-3.0','CC-BY-SA-2.0','CC-BY-SA-3.0','PD-AUTHOR']);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v,n)=>typeof v==='string'&&v.length<=n?v:null;
function validateBytes(bytes,mime){
 const b=Buffer.from(bytes);
 if(mime==='image/png')return b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
 if(mime==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255;
 return mime==='image/webp'&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
}
export function projectEditorialSupplements(plan,records,media,output){
 const byEntity=new Map(records.map(r=>[r.entity_id,r]));
 const catalog=JSON.parse(readFileSync(join(output,'data/atlas/editorial-catalog-v1.json'),'utf8'));
 const actual=new Map(catalog.rows.filter(r=>r.identity&&!r.archive).map(r=>[r.identity.kind+':'+r.identity.id,r]));
 const queued=new Map(plan.requests.map(q=>[q.entity_id,q]));
 const get=id=>{
  const q=queued.get(id),r=byEntity.get(id)??q;
  if(!r)return null;
  const entry=actual.get(r.kind+':'+r.atlas_id);
  return entry&&validPath(entry.path)?{path:entry.path,name:entry.name,kind:r.kind,id:r.atlas_id}:null;
 };
 const items=new Map(),edges=new Map(),used=new Map(),photoCredits=[];
 function item(x){if(!items.has(x.path))items.set(x.path,{description:null,contacts:{},photos:[],relations:[]});return items.get(x.path);}
 for(const q of plan.requests){
  const entity=get(q.entity_id);if(!entity)throw Error('Editorial target is not a public dossier: '+q.kind);
  const dest=item(entity),content=q.legacy_content??{},snapshot=q.editorial_snapshot??{photos:[],relations:[]};
  if(!object(content)||!Array.isArray(snapshot.photos)||!Array.isArray(snapshot.relations))throw Error('Invalid editorial snapshot');
  const desc=text(content.description,2000);dest.description=desc?.trim()?desc:null;
  if(dest.description&&object(content.description_v1))dest.document=content.description_v1;
  for(const key of ['website_url','contact_email','contact_phone','opening_hours_note']){
   const v=text(content[key],2000);if(v?.trim()&&(key!=='website_url'||/^https:\/\/[^\s@]+$/.test(v)))dest.contacts[key]=v;
  }
  for(const r of snapshot.relations){
   if(!types.has(r.type)||r.from===r.to||![r.from,r.to].includes(q.entity_id)||typeof r.active!=='boolean')throw Error('Invalid editorial relation');
   const key=r.from+':'+r.to+':'+r.type,order=(q.requested_at??'')+':'+q.request_id;
   const previous=edges.get(key);if(!previous||order>previous.order)edges.set(key,{...r,order});
  }
  for(const photo of snapshot.photos){
   if(!/^[a-f0-9]{64}$/.test(photo.sha256)||!Object.hasOwn(ext,photo.mime)||!Number.isInteger(photo.bytes)||photo.bytes<1||photo.bytes>8388608||!['gallery','cover','topo'].includes(photo.role)||!license.has(photo.license)||!text(photo.author,200)?.trim()||!Array.isArray(photo.topos))throw Error('Invalid approved photo');
   const raw=media[photo.sha256];if(typeof raw!=='string')throw Error('Missing approved photo bytes');
   const bytes=Buffer.from(raw,'base64');if(bytes.length!==photo.bytes||sha(bytes)!==photo.sha256||!validateBytes(bytes,photo.mime))throw Error('Invalid approved photo integrity');
   const file=photo.sha256+'.'+ext[photo.mime];used.set(file,bytes);
   const routes=[];
   for(const t of photo.topos){
    const target=get(t.route_entity_id);if(!target||target.kind!=='climbing_route')throw Error('Topo target is not public');
    const doc=t.document;
    if(!object(doc)||doc.schema!=='cimabecco.climbing-photo-topo-draft.v2'||!Array.isArray(doc.points)||doc.points.length>160||!doc.points.every(p=>object(p)&&[p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&[null,'A','B','P','S','U'].includes(p.marker)&&typeof p.dottedNext==='boolean'&&(p.curveNext===undefined||typeof p.curveNext==='boolean'))||!Number.isInteger(doc.displayOrder)||doc.displayOrder<0||doc.displayOrder>999)throw Error('Invalid topo geometry');
    if(doc.routeId!==target.id||doc.assetVersion!==photo.sha256||doc.commonsFile!=='atlas-'+photo.asset_id||doc.points.length<2)throw Error('Topo snapshot mismatch');
    routes.push({name:target.name,path:target.path,points:doc.points.map(({x,y,marker,dottedNext,curveNext})=>({x,y,marker,dottedNext,...(curveNext===true?{curveNext:true}:{})})),displayOrder:doc.displayOrder});
   }
   const url='/media/atlas-editorial/'+file,credit=editorialPhotoCredit(entity,photo,url);
   photoCredits.push(credit);
   dest.photos.push({url,author:photo.author,license:photo.license,caption:text(photo.caption,600)??'',role:photo.role,routes,...(photo.credit?{credit:{title:credit.photoTitle,sourceUrl:credit.sourceUrl,licenseUrl:credit.licenceUrl,changes:credit.changes}}:{})});
  }
 }
 for(const r of edges.values()){
  if(!r.active||r.type==='part_of')continue;
  const from=get(r.from),to=get(r.to);
  // A prepared relationship must not disclose a private draft.
  if(!from||!to)throw Error('Editorial relation endpoint not public');
  item(from).relations.push({type:r.type,direction:'out',name:to.name,path:to.path});
  item(to).relations.push({type:r.type,direction:'in',name:from.name,path:from.path});
 }
 // Imported source associations are not editorial notes; use the same public
 // relation projection and canonical paths. Explicit editorial removals win.
 const associationSnapshot=JSON.parse(readFileSync(new URL('./c2c_verified_route_associations_v1.json',import.meta.url),'utf8'));
 const sourceAssociations=resolveVerifiedRouteAssociations(associationSnapshot,catalog,output);
 const sourceByPath=new Map();let sourcePublished=0;
 const removed=new Set();
 for(const r of edges.values())if(!r.active&&r.type==='related_to'){
  const from=get(r.from),to=get(r.to);if(from&&to){removed.add(from.path+'|'+to.path);removed.add(to.path+'|'+from.path);}
 }
 function sourceLink(row,relation){
  const dest=item(row);
  // Prefer the precise imported relation label over a generic duplicate.
  dest.relations=dest.relations.filter(r=>!(r.path===relation.path&&r.type==='related_to'));
  dest.relations.push(relation);
  if(!sourceByPath.has(row.path))sourceByPath.set(row.path,[]);
  sourceByPath.get(row.path).push(relation);
 }
 for(const {from,to,outward,inward} of sourceAssociations.pairs){
  if(removed.has(from.path+'|'+to.path))continue;
  sourceLink(from,outward);sourceLink(to,inward);sourcePublished++;
 }
 appendAssociationSections(output,sourceByPath);
 // Enrich relation presentation only with the media and territory already
 // supplied by the canonical public dossier. No new media or evidence export.
 const byPath=new Map(catalog.rows.filter(r=>r.identity&&!r.archive).map(r=>[r.path,r]));
 const locationCovers=projectLocationCovers(output,items,byPath);
 for(const value of items.values())value.relations=value.relations.map(r=>{
  const target=byPath.get(r.path);if(!target)return r;
  const image=relationImage(target.previewImage);
  return {...r,kind:target.identity.kind,...(image?{image}:{}),...(target.territory?{territory:target.territory}:{}),...(target.geometryPath?{geometryPath:target.geometryPath}:{})};
 });
 const shards=new Map();
 for(const [path,data] of items){
  const tag=editorialSeedTag(path,data);
  if(tag){
   const file=join(output,path.slice(1),'index.html');
   if(existsSync(file)){
    const html=readFileSync(file,'utf8');
    // Outside React root; it remains available during the first SPA render.
    writeFileSync(file,html.replace('</head>',()=>tag+'\n</head>'));
   }
  }
  const shard=editorialShard(path);if(!shards.has(shard))shards.set(shard,{});
  shards.get(shard)[path]=data;
 }
 for(const [key,rows] of shards){
  const root=join(output,'data/atlas/editorial-v2');mkdirSync(root,{recursive:true});
  writeFileSync(join(root,key+'.json'),JSON.stringify({schema:'cimabecco.editorial-public.v2',rows})+'\n');
 }
 for(const [file,bytes] of used){const root=join(output,'media/atlas-editorial');mkdirSync(root,{recursive:true});writeFileSync(join(root,file),bytes);}
 return {locationCovers,dossiers:items.size,shards:shards.size,photos:used.size,photoCredits,relations:[...edges.values()].filter(r=>r.active&&r.type!=='part_of').length,sourceAssociations:sourcePublished,sourceAssociationsNotRendered:sourceAssociations.missing};
}
