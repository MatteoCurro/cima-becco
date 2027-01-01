import {buildStageMembers} from './stage_members.ts';
function check(value:unknown,message:string){if(!value)throw Error(message);}
const row=(n:number,state='draft')=>({request_id:'r'+n,entity_id:'e'+n,kind:'summit',atlas_id:'c2c:waypoint:'+n,publication_state:state,path:'/draft/'+n+'/'});
const req=(n:number,state='draft')=>({request_id:'r'+n,entity_id:'e'+n,new_identity:state==='draft',public_path:'/cime/monte-'+n+'/'});
const proof=(n:number)=>({entity_id:'e'+n,payload:{name:'Monte '+n,lat:46,lon:12,facts:{elevation:2000}}});
const hist=(n:number)=>({entity_id:'e'+n,public_path:'/cime/monte-'+n+'/',draft_path:'/original/'+n+'/'});
function fake(proofs:any[],history:any[],clash:any[]=[],people:any[]=[]){
 let calls=0;
 return {get calls(){return calls;},json(value:unknown){check(Array.isArray(value),'JSONB parameter was serialized prematurely');return value;},async unsafe(query:string,args:unknown[]){calls++;
  check(args.length===1,'expected scoped argument');
  if(query.includes('jsonb_to_recordset'))check(Array.isArray(args[0]),'recordset expects typed array parameter');
  if(query.includes('publication_queue_effective_v1 q'))return people;
  if(query.includes('import_batch_items'))return proofs;
  if(query.includes('select distinct on (m.entity_id)'))return history;
  if(query.includes('where exists(select 1 from public.cima_atlas_entities'))return clash;
  throw Error('unexpected query');
 }};
}
async function rejects(fn:()=>Promise<unknown>,reason:string){try{await fn();}catch(e){check(String(e).includes(reason),'wrong failure '+String(e));return;}throw Error('accepted invalid candidate '+reason);}
Deno.test('153 effective requests, 150 additions, 100 historic: exactly three lookups',async()=>{
 const rows=Array.from({length:153},(_,i)=>row(i+1,i<150?'draft':'published'));
 const requests=rows.map((r,i)=>req(i+1,r.publication_state));
 const tx=fake(Array.from({length:150},(_,i)=>proof(i+1)),Array.from({length:100},(_,i)=>hist(i+1)));
 const members=await buildStageMembers(tx,requests,new Map(rows.map(r=>[r.request_id,r])));
 check(tx.calls===3,'query count grew with candidate size');
 check(members.length===153,'member count');
 check(members[0].draft_path==='/original/1/','historical draft path');
 check(members[149].draft_path==='/draft/150/','new draft path');
 check(members[150].public_path===null&&members[150].draft_path===null,'existing entity does not become a new identity');
});
Deno.test('one existing dossier requires no proof or history lookup',async()=>{
 const tx=fake([],[]);const r=row(1,'published');
 const m=await buildStageMembers(tx,[req(1,'published')],new Map([[r.request_id,r]]));
 check(tx.calls===0&&m.length===1&&m[0].public_path===null,'existing dossier should remain unchanged');
});
Deno.test('reject wrong identity, missing provenance, invalid slug, historical conflict and collision',async()=>{
 const r=row(1),map=new Map([[r.request_id,r]]);
 await rejects(()=>buildStageMembers(fake([],[]),[{...req(1),new_identity:false}],map),'new identity mismatch');
 await rejects(()=>buildStageMembers(fake([],[]),[req(1)],map),'summit provenance missing');
 await rejects(()=>buildStageMembers(fake([proof(1)],[]),[{...req(1),public_path:'/cime/c2c-1/'}],map),'unapproved summit path');
 await rejects(()=>buildStageMembers(fake([proof(1)],[]),[{...req(1),public_path:'/cime/altro/'}],map),'invalid summit speaking permalink');
 await rejects(()=>buildStageMembers(fake([proof(1)],[{...hist(1),public_path:'/cime/old/'}]),[req(1)],map),'summit permalink changed');
 await rejects(()=>buildStageMembers(fake([proof(1)],[],[{entity_id:'e1'}]),[req(1)],map),'summit path already used');
});
Deno.test('preserve manual climbing path rules and rollback path',async()=>{
 const r={...row(1),kind:'climbing_crag',atlas_id:'cimabecco:e1'};
 const m=await buildStageMembers(fake([],[]),[{...req(1),public_path:'/falesie/scheda-e1/'}],new Map([[r.request_id,r]]));
 check(m[0].draft_path===r.path,'manual climbing draft path');
 await rejects(()=>buildStageMembers(fake([],[]),[req(1)],new Map([[r.request_id,r]])),'unapproved public path');
});

Deno.test('legacy public person is description-only, with exact identity and frozen revision',async()=>{
 const id='wikidata:Q130281908',path='/alpinisti/adamello-collini-q130281908/';
 const r={...row(1),kind:'person',atlas_id:id};
 const map=new Map([[r.request_id,r]]);
 const snapshot={track:null,photos:[],relations:[]};
 const q={...req(1),public_path:path,legacy_content:{description:'Testo approvato'},editorial_snapshot:snapshot};
 const p={entity_id:r.entity_id,display_name:'Adamello Collini',payload:{id:'person:Q130281908',name:'Adamello Collini'},provider:'people-atlas-v1',external_id:'person:Q130281908',request_id:q.request_id,queued_content:q.legacy_content,queued_fields:{},editorial_snapshot:snapshot};
 const tx=fake([],[],[],[p]);
 const members=await buildStageMembers(tx,[q],map);
 check(tx.calls===3,'person proof is set-based, plus history and collisions');
 check(members[0].public_path===path&&members[0].draft_path===r.path,'preserve prior legacy identity');
 await rejects(()=>buildStageMembers(fake([],[],[],[]),[q],map),'Invalid existing public person membership');
 await rejects(()=>buildStageMembers(fake([],[],[],[p]),[{...q,public_path:'/alpinisti/altro-q130281908/'}],map),'Invalid existing public person membership');
 await rejects(()=>buildStageMembers(fake([],[],[],[p]),[{...q,legacy_content:{description:'Non approvato'}}],map),'Invalid existing public person membership');
 await rejects(()=>buildStageMembers(fake([],[],[],[{...p,payload:{...p.payload,description:q.legacy_content.description}}]),[q],map),'Invalid existing public person membership');
 await rejects(()=>buildStageMembers(fake([],[],[],[{...p,queued_fields:{'section:biography':'Non consentito'}}]),[q],map),'Invalid existing public person membership');
 await rejects(()=>buildStageMembers(fake([],[],[],[{...p,editorial_snapshot:{...snapshot,relations:[{active:true}]}}]),[q],map),'Invalid existing public person membership');
 await rejects(()=>buildStageMembers(fake([],[],[{entity_id:r.entity_id}],[p]),[q],map),'Invalid existing public person membership');
});

