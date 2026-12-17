/** Public projection of verified one-off C2C source associations.
 * Identity-only input: never publish DB UUIDs, evidence, raw titles or geometry.
 * Resolve both ends against the rendered, non-archive canonical catalog.
 */
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const routeKinds=new Set(['ski_tour','alpine_route','itinerary','ferrata']);
const targetKinds=new Set(['summit','refuge','climbing_crag','bivouac','pass']);
const safePath=p=>typeof p==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
const key=(kind,id)=>kind+':'+id;
const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const begin='<!-- c2c-source-associations:start -->',end='<!-- c2c-source-associations:end -->';
export function resolveVerifiedRouteAssociations(snapshot,catalog,output){
 if(snapshot?.schema!=='cimabecco.c2c-verified-associations.v1'||!Array.isArray(snapshot.edges))throw Error('Invalid C2C association snapshot');
 const actual=new Map(),ambiguous=new Set();
 for(const row of catalog.rows){
  if(row.archive||!row.identity||!safePath(row.path)||typeof row.name!=='string')continue;
  const k=key(row.identity.kind,row.identity.id);
  if(actual.has(k)&&actual.get(k).path!==row.path)ambiguous.add(k);
  actual.set(k,row);
 }
 const unique=new Set(),pairs=[],byPath=new Map();let missing=0;
 function add(row,relation){
  if(!byPath.has(row.path))byPath.set(row.path,[]);
  byPath.get(row.path).push(relation);
 }
 for(const edge of snapshot.edges){
  const {route_kind,route_id,target_kind,target_id,type}=edge;
  if(!routeKinds.has(route_kind)||!(route_kind==='ferrata'?/^cb-ferrata-(?:vf-)?[0-9]+$/.test(route_id):/^c2c:route:[1-9]\d*$/.test(route_id))||!targetKinds.has(target_kind)||typeof target_id!=='string'||!target_id||!['related_to','destination_summit','documented_waypoint'].includes(type)||(type==='destination_summit'&&target_kind!=='summit'))throw Error('Invalid C2C source association');
  const a=key(route_kind,route_id),b=key(target_kind,target_id),pair=a+'|'+b;
  if(unique.has(pair))throw Error('Duplicate C2C source association');unique.add(pair);
  const from=actual.get(a),to=actual.get(b);
  if(!from||!to||ambiguous.has(a)||ambiguous.has(b)||from.path===to.path||!existsSync(join(output,from.path.slice(1),'index.html'))||!existsSync(join(output,to.path.slice(1),'index.html'))){missing++;continue;}
  const relationType=type==='destination_summit'?'destination_summit':type==='documented_waypoint'?'documented_waypoint':'source_association';
  const outward={type:relationType,direction:'out',name:to.name,path:to.path};
  const inward={type:relationType,direction:'in',name:from.name,path:from.path};
  add(from,outward);add(to,inward);pairs.push({from,to,outward,inward,originalType:type});
 }
 return {pairs,byPath,missing};
}
export function associationLabel(r){
 return r.type==='destination_summit'?(r.direction==='out'?'Cima principale documentata':'Percorso con questa cima principale'):r.type==='documented_waypoint'?(r.direction==='out'?'Luogo documentato lungo la traccia':'Percorso associato e riscontrato lungo la traccia'):(r.direction==='out'?'Luogo associato dalla fonte':'Percorso associato dalla fonte');
}
export function appendAssociationSections(output,byPath){
 for(const [path,relations] of byPath){
  const file=join(output,path.slice(1),'index.html');
  let html=readFileSync(file,'utf8');
  const a=html.indexOf(begin),b=html.indexOf(end);
  if(a>=0&&b>a)html=html.slice(0,a)+html.slice(b+end.length);
  if(!html.includes('</main>'))throw Error('Missing public dossier main');
  const section=begin+'<section aria-label="Collegamenti documentati"><h2>Collegamenti documentati</h2><ul class="list">'+relations.map(r=>'<li><a href="'+escape(r.path)+'">'+escape(r.name)+'</a> · '+escape(associationLabel(r))+'</li>').join('')+'</ul></section>'+end;
  writeFileSync(file,html.replace('</main>',section+'\n</main>'));
 }
}
