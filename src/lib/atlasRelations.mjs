/** Shared, public-only relation semantics for the publisher and the UI. */
export const RELATION_SCHEMA='cimabecco.atlas-relations-public.v1';
export const SHARDS=32;
export const safeRelationPath=p=>typeof p==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
export function relationShard(path){
 if(!safeRelationPath(path))throw Error('Unsafe relation path');
 let hash=2166136261;
 for(const ch of path){hash^=ch.codePointAt(0);hash=Math.imul(hash,16777619)>>>0;}
 return hash%SHARDS;
}
export function relationImage(value){
 if(typeof value!=='string'||value.length>1500||/[\s<>"'\\]/.test(value))return undefined;
 if(/^\/(?!\/)(?:[\w.%+-]+\/)*[\w.%+-]+\.(?:png|jpe?g|webp|avif)$/i.test(value)&&!value.includes('..')&&!value.includes('og-image'))return value;
 try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.pathname.endsWith('/og-image.png'))return value;}catch{}
 return undefined;
}
export const GROUPS=[
 {id:'sequence',title:'Tappe e itinerari collegati'},
 {id:'destination',title:'Cime e percorsi'},
 {id:'shelter',title:'Rifugi e servizi'},
 {id:'territory',title:'Luoghi e territorio'},
 {id:'history',title:'Persone e storia'},
 {id:'context',title:'Altri collegamenti documentati'},
];
const rules={
 next_stage:['sequence','Tappa successiva','Tappa precedente',0],
 part_of:['sequence','Fa parte di','Comprende',1],
 alternative_to:['sequence','Percorso alternativo','Percorso alternativo',2],
 destination_summit:['destination','Cima richiamata nel titolo della fonte','Percorso che richiama questa cima nella fonte',3],
 serves:['shelter','Struttura associata al percorso','Percorso associato alla struttura',4],
 documented_waypoint:['territory','Luogo documentato lungo la traccia','Percorso associato lungo la traccia',5],
 located_in:['territory','Località documentata','Situato in questo luogo',6],
 access_via:['territory','Accesso documentato','Accesso associato',7],
 born_in:['history','Luogo di nascita','Nato in questo luogo',8],
 ascension_of:['history','Ascensione documentata','Ascensioni documentate',9],
 participant_in:['history','Partecipazione documentata','Partecipante documentato',10],
 ascension_via:['history','Via di ascensione','Ascensione associata',11],
 first_ascended_by:['history','Prima ascensione','Prima ascensione documentata',12],
 opened_by:['history','Apertura documentata','Via aperta',13],
 source_association:['context','Luogo associato dalla fonte','Percorso associato dalla fonte',14],
 related_to:['context','Associazione nella fonte','Associazione nella fonte',15],
 nearby_place:['territory','Luogo vicino in linea d’aria','Luogo vicino in linea d’aria',16],
 nearby_route_start:['destination','Partenza della traccia nei dintorni (in linea d’aria)','Luogo vicino alla partenza (in linea d’aria)',17],
};
export function relationRule(type,direction){
 if(!Object.hasOwn(rules,type))return null;
 const [group,out,back,rank]=rules[type];
 return {group,label:direction==='in'?back:out,rank};
}
export function normalizeRelation(raw){
 if(!raw||typeof raw!=='object'||!safeRelationPath(raw.p)||typeof raw.n!=='string'||!raw.n.trim()||raw.n.length>280||!['out','in','both'].includes(raw.d)||!relationRule(raw.t,raw.d))return null;
 const image=relationImage(raw.i);
 const territory=typeof raw.a==='string'&&raw.a.trim()&&raw.a.length<=280?raw.a.trim():undefined;
 const geometry=typeof raw.g==='string'&&/^\/data\/trekking-tracks\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(raw.g)?raw.g:undefined;
 return {p:raw.p,n:raw.n.trim(),t:raw.t,d:raw.d,k:typeof raw.k==='string'?raw.k:'',...(image?{i:image}:{}),...(territory?{a:territory}:{}),...(geometry?{g:geometry}:{})};
}
/** Native trek dossier already shows the same stages and sequence. Keep the
 * graph in the public read model, but never render a second list of 486 stages. */
export function nativeTrekkingRelation(sourcePath,link){
 if(!['part_of','next_stage'].includes(link.t)||!safeRelationPath(sourcePath)||!safeRelationPath(link.p))return false;
 const a=sourcePath.split('/'),b=link.p.split('/');
 return a[1]==='trekking'&&b[1]==='trekking'&&a[2]===b[2];
}
function groupedRule(link){
 const rule=relationRule(link.t,link.d);
 if(rule.group==='context'){
  const segment=link.p.split('/')[1];
  if(['cime','route','itinerari','ferrate','sci-alpinismo','vie-alpinistiche','trekking'].includes(segment))return {...rule,group:'destination'};
  if(['rifugi','bivacchi'].includes(segment))return {...rule,group:'shelter'};
  if(['comuni','borghi','paesi','laghi','passi'].includes(segment))return {...rule,group:'territory'};
 }
 return rule;
}
/** Group one target once, retaining distinct documented relation labels. More
 * precise labels supersede a generic association; one path never makes two cards. */
export function groupRelations(links){
 const targets=new Map();
 for(const raw of links){
  const link=normalizeRelation(raw);if(!link)continue;
  const rule=groupedRule(link);
  const existing=targets.get(link.p);
  if(!existing){targets.set(link.p,{...link,rule,labels:[rule.label],rules:[rule]});continue;}
  if(!existing.i&&link.i)existing.i=link.i;
  if(!existing.a&&link.a)existing.a=link.a;
  if(!existing.g&&link.g)existing.g=link.g;
  if(!existing.k&&link.k)existing.k=link.k;
  if(!existing.rules.some(r=>r.label===rule.label))existing.rules.push(rule);
  if(rule.rank<existing.rule.rank){existing.rule=rule;existing.t=link.t;existing.d=link.d;}
 }
 const cards=[...targets.values()].map(({rules,...v})=>({...v,labels:rules.sort((a,b)=>a.rank-b.rank).filter(r=>r.rank!==15||rules.length===1).map(r=>r.label)}));
 return GROUPS.map(group=>({...group,cards:cards.filter(c=>c.rule.group===group.id).sort((a,b)=>a.rule.rank-b.rule.rank||a.n.localeCompare(b.n,'it',{numeric:true})||a.p.localeCompare(b.p,'en'))})).filter(g=>g.cards.length);
}
