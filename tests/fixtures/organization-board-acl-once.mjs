/** One isolated board test; only loopback GoTrue, PostgREST and Vite. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';


const api='http://127.0.0.1:55331',site='http://127.0.0.1:5488';
const seed=true, fixture=process.env.BOARD_NATIVE_FIXTURE;
const anon=process.env.BOARD_NATIVE_ANON_KEY, service=process.env.BOARD_NATIVE_SERVICE_KEY;
assert(fixture?.startsWith('/tmp/')||fixture?.startsWith('/home/runner/work/_temp/'));
assert(anon);
assert.equal(Boolean(service),seed,'The local service key is allowed only in seed');
const roles=['gymManager','caiManager','caiEditor','reviewer'];
const gym={kind:'gym',id:'it-gym-0135',slug:'boulder-center-corvara',path:'/palestre/boulder-center-corvara/'};
const cai={kind:'cai',id:'org:cai:sezione:9212006',slug:'cai-cuneo',path:'/sezioni-cai/cai-cuneo/'};
const auth='/auth/v1/token?grant_type=password';
const publicRead='cima_org_read_published_board', draftAssignment='cima_org_board_draft_assignment';
const draftCreate='cima_org_save_board_draft', draftUpdate='cima_org_update_board_draft';
const draftGet='cima_org_get_board_draft', publication='cima_org_set_board_publication';
const scope=t=>({p_kind:t.kind,p_atlas_id:t.id});
const headers=token=>({apikey:token===service?service:anon,authorization:'Bearer '+(token||anon),'content-type':'application/json'});
const request=(path,token,payload)=>fetch(api+path,{method:'POST',headers:headers(token),
 body:JSON.stringify(payload),signal:AbortSignal.timeout(7000)});
const rpc=(name,token,payload)=>request('/rest/v1/rpc/'+name,token,payload);
async function read(promise,status,code){
 const res=await promise,body=await res.json();
 const got=typeof res.status==='function'?res.status():res.status;
 assert.equal(got,status,JSON.stringify({want:status,got,code:body?.code}));
 if(code)assert.equal(body.code,code);
 return body;
}
async function checkTargets(){
 const gyms=JSON.parse(await readFile('public/data/atlas/climbing-gyms-v1.json','utf8')).gyms;
 const sections=JSON.parse(await readFile('public/data/atlas/cai-organizations-v1.json','utf8')).entities;
 assert(gyms.some(x=>x.id===gym.id&&x.slug===gym.slug));
 assert(sections.some(x=>x.organizationId===cai.id&&x.slug===cai.slug&&x.quality.publishable&&['G1','G2'].includes(x.quality.gate)));
}
await checkTargets();

if(seed){
 const accounts={};
 for(const role of roles){
  const email=role.toLowerCase()+'-board@example.test',password=randomBytes(24).toString('base64url');
  const res=await request('/auth/v1/admin/users',service,{email,password,email_confirm:true,user_metadata:{username:role.toLowerCase()+'-board'}});
  assert([200,201].includes(res.status),'Local GoTrue seed failed for '+role+' status '+res.status);
  const {id}=await res.json();
  assert.match(id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  accounts[role]={id,email,password};
 }
 const db=process.env.BOARD_NATIVE_DB;
 assert.equal(db,'supabase_db_cima-board-acl-once');
 execFileSync('docker',['exec','-i',db,'psql','-U','postgres','-X','-v','ON_ERROR_STOP=1'],{
  input:`begin;
    insert into public.cima_admins(user_id) values ('${accounts.reviewer.id}');
    insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
      ('gym','${gym.id}','${gym.slug}','Palestra test privata'),
      ('cai','${cai.id}','${cai.slug}','CAI test privato');
    insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values
      ('gym','${gym.id}','${accounts.gymManager.id}','manager'),
      ('cai','${cai.id}','${accounts.caiManager.id}','manager'),
      ('cai','${cai.id}','${accounts.caiEditor.id}','editor');
    do $gate$ begin if exists(select from cima_cms_private.org_board_publication_settings where enabled)
      then raise exception 'gate must default to off'; end if; end $gate$;
    commit;`,
 });

 console.log('PASS isolated GoTrue seed: 4 synthetic accounts, 2 published targets, local gate only');

 const sign=async role=>(await read(request(auth,null,{email:accounts[role].email,password:accounts[role].password}),200)).access_token;
 const [owner,foreign,redactor,admin]=await Promise.all(roles.map(sign));
 const executeOp=async operation=>execFileSync('docker',['exec','-i','supabase_db_cima-board-acl-once','psql','-U','postgres','-v','ON_ERROR_STOP=1'],{
  input:await readFile('supabase/operations/org_board_'+operation+'.sql','utf8'),
  stdio:['pipe','pipe','pipe'],
 });
 async function checkUnchanged(){
  const description=await read(rpc('cima_org_own_description_proposal',owner,scope(gym)),200);
  assert(Array.isArray(description)&&description.length===1&&description[0].revision===0);
  assert.deepEqual(await read(rpc('cima_org_own_description_proposal',foreign,scope(gym)),200),[]);
  if(open)assert.equal(await read(rpc('cima_org_board_draft_assignment',admin,scope(gym)),200),null);
  else await read(rpc('cima_org_board_draft_assignment',admin,scope(gym)),403,'42501');
  await read(rpc('cima_gym_gallery_admin_get',admin,{p_atlas_id:gym.id}),200);
  await read(rpc('cima_gym_gallery_admin_get',owner,{p_atlas_id:gym.id}),403,'42501');
 }
 const fixtureUuid='00000000-0000-4000-8000-000000000001';
 const gen=()=>crypto.randomUUID();
 const privateInputs=()=>{
  const base={...scope(gym),p_expected_assignment:fixtureUuid}, id={...base,p_draft_id:fixtureUuid};
  const text={post_type:'news',title:'News sintetica',body:'Solo per verifica disposable.'};
  return [[draftAssignment,scope(gym)], [draftCreate,{...base,p_attempt_id:gen(),p_post:text,p_sessions:[]}],
   ['cima_org_list_board_drafts',{...base,p_before_id:null}], [draftGet,id],
   [draftUpdate,{...id,p_expected_revision:1,p_attempt_id:gen(),p_post:text,p_sessions:[],p_for_review:true}],
   ['cima_org_board_publication_state',id], [publication,{...id,p_expected_revision:2,p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'}]];
 };
 async function checkClosed(){
  for(const [name,args] of privateInputs()){
   await read(rpc(name,owner,args),403,'42501');
   await read(rpc(name,null,args),401,'42501');
  }
  const resp=await rpc(publicRead,null,scope(gym));
  assert.equal(resp.headers.get('cache-control'),'no-store');
  assert.deepEqual(await read(resp,200),[]);
 }
 let open=false;
 await checkClosed(); await checkUnchanged();
 console.log('PASS sealed install: all seven exact RPC signatures denied; public empty no-store; existing Management and Media RPCs unchanged');
 await executeOp('private_open'); open=true;
 const assignment=await read(rpc(draftAssignment,owner,scope(gym)),200);
 assert.match(assignment,/^[0-9a-f-]{36}$/);
 assert.equal(await read(rpc(draftAssignment,foreign,scope(gym)),200),null);
 assert.notEqual(await read(rpc(draftAssignment,redactor,scope(cai)),200),null);
 const args={...scope(gym),p_expected_assignment:assignment,p_post:{post_type:'news',title:'News sintetica',body:'Solo per verifica disposable.'},p_sessions:[]};
 const id=await read(rpc(draftCreate,owner,{...args,p_attempt_id:gen()}),200);
 await read(rpc(draftUpdate,owner,{...args,p_draft_id:id,p_expected_revision:1,p_attempt_id:gen(),p_for_review:true}),200);
 const publish={...scope(gym),p_expected_assignment:assignment,p_draft_id:id,p_expected_revision:2,p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'};
 await read(rpc(publication,owner,publish),403,'42501');
 assert.deepEqual(await read(rpc(publicRead,null,scope(gym)),200),[]);
 await checkUnchanged();
 await executeOp('public_open');
 await read(rpc(publication,owner,publish),200);
 const result=await read(rpc(publicRead,null,scope(gym)),200);
 assert.equal(result.length,1);assert.equal(result[0].title,'News sintetica');assert.notEqual(result[0].id,id);
 assert(!('assignment_id' in result[0])&&!('draft_id' in result[0]));
 await executeOp('close'); open=false;
 await checkClosed(); await checkUnchanged();
 const retained=execFileSync('docker',['exec','-i','supabase_db_cima-board-acl-once','psql','-U','postgres','-v','ON_ERROR_STOP=1','-At'],{
  input:'select count(*) from cima_cms_private.org_board_publications;',
 }).toString().trim();
 assert.equal(retained,'1');
 console.log('PASS controlled private open, separate public activation, atomic close, preserved event, unchanged Media and Management');
}
