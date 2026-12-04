/** One isolated board test; only loopback GoTrue, PostgREST and Vite. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const api='http://127.0.0.1:55331',site='http://127.0.0.1:5488';
const seed=process.argv.includes('--seed'), fixture=process.env.BOARD_NATIVE_FIXTURE;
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
 assert.equal(db,'supabase_db_cima-board-native-once');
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
    update cima_cms_private.org_board_publication_settings set enabled=true where singleton;
    commit;`,
 });
 await writeFile(fixture,JSON.stringify(accounts),{mode:0o600});
 console.log('PASS isolated GoTrue seed: 4 synthetic accounts, 2 published targets, local gate only');
}else{
 const accounts=JSON.parse(await readFile(fixture,'utf8'));
 for(const role of roles)assert(accounts[role]?.email.endsWith('@example.test'));
 const sign=async role=>(await read(request(auth,null,{email:accounts[role].email,password:accounts[role].password}),200)).access_token;
 const reviewer=await sign('reviewer'),editor=await sign('caiEditor');
 const getPublic=async target=>{
  const res=await rpc(publicRead,null,scope(target));
  assert.equal(res.headers.get('cache-control'),'no-store');
  const items=await read(res,200);
  assert(Array.isArray(items)&&items.length<=12);
  for(const item of items){
   const keys=['id','post_type','title','body','published_at','hero_media_id','course_environment','location_name','location_country_code',
     'location_municipality','location_admin_area','fee_minor','fee_currency','places_available','sessions'];
   assert.deepEqual(Object.keys(item).sort(),keys.sort());
  }
  return items;
 };
 const go=await chromium.launch({executablePath:process.env.BOARD_NATIVE_CHROMIUM||undefined,
  args:['--disable-webgl','--disable-background-networking']});
 let dropped=false;
 const external=[];
 try {
  async function dossier(target,which=null){
   const c=await go.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
   await c.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url());
    if(![site,api].includes(u.origin)){
     if(req.method()!=='GET'||/analytics|gtag|clarity|posthog/i.test(u.href))external.push(u.hostname);
     return r.abort();
    }
    if(which==='gymManager'&&u.pathname.endsWith('/rpc/'+publication)&&req.method()==='POST'&&
        req.postDataJSON().p_action==='publish'&&!dropped){
      dropped=true;
      const committed=await r.fetch();
      assert.equal(committed.status(),200);
      return r.fulfill({response:committed,status:503,json:{code:'test_response_lost_after_commit'}});
    }
    return r.continue();
   });
   const p=await c.newPage();p.setDefaultTimeout(16000);
   const response=await p.goto(site+target.path,{waitUntil:'domcontentloaded'});
   assert.equal(response.status(),200);
   await p.getByRole('heading',{name:target.kind==='gym'?/Boulder Center Corvara/i:/Cuneo/i}).first().waitFor();
   let token;
   if(which){
    await p.getByRole('button',{name:'Accedi a Cima Becco',exact:true}).click();
    const modal=p.getByRole('dialog',{name:'Accedi a Cima Becco',exact:true});
    await modal.getByLabel('Email address',{exact:true}).fill(accounts[which].email);
    await modal.getByLabel('Password',{exact:true}).fill(accounts[which].password);
    const entered=p.waitForResponse(r=>r.url()===api+auth&&r.request().method()==='POST');
    await modal.getByRole('button',{name:'Accedi',exact:true}).click();
    token=(await read(entered,200)).access_token;
    await modal.waitFor({state:'hidden'});
   }
   return {c,p,token};
  }
  const action=(p,name)=>p.getByRole('button',{name,exact:true});
  const board=p=>p.getByRole('region',{name:'Bacheca dell’organizzazione',exact:true});
  const title=p=>p.getByRole('textbox',{name:'Titolo',exact:true});
  const body=p=>p.getByRole('textbox',{name:'Testo della bozza',exact:true});
  const resume=(p,name)=>action(p,'Continua '+name).click();
  const version=(p,n)=>p.getByText(new RegExp('Versione '+n,'i')).first().waitFor();
  const waitRpc=(p,name)=>p.waitForResponse(r=>r.url()===api+'/rest/v1/rpc/'+name&&r.request().method()==='POST');
  async function save(p){
   const promised=waitRpc(p,draftCreate);
   await action(p,'Salva bozza privata').click();
   return read(promised,200);
  }
  async function transition(p,verb){
   await action(p,verb==='publish'?'Pubblica':'Ritira').click();
   await action(p,verb==='publish'?'Conferma pubblicazione':'Conferma ritiro').click();
   await p.getByText(verb==='publish'?'Versione pubblicata nel dossier.':'Pubblicazione ritirata dal dossier.',{exact:true}).waitFor();
  }
  assert.deepEqual(await getPublic(gym),[]);
  assert.deepEqual(await getPublic(cai),[]);
  const g=await dossier(gym,'gymManager'),p=g.p;
  const gymAssignment=await read(rpc(draftAssignment,g.token,scope(gym)),200);
  const authGym={...scope(gym),p_expected_assignment:gymAssignment};
  await action(p,'Nuova bozza').click();
  await p.getByRole('combobox',{name:'Contenuto',exact:true}).selectOption('course');
  await title(p).fill('Corso privato atomico');
  await body(p).fill('Prima versione pubblicabile di prova.');
  await p.getByRole('combobox',{name:'Tipo di corso',exact:true}).selectOption('indoor');
  await p.getByLabel('Nome del luogo',{exact:true}).fill('Palestra sintetica');
  await p.getByLabel('Punto di ritrovo',{exact:true}).fill('Nota privata del ritrovo');
  await p.getByLabel('Posti disponibili',{exact:true}).fill('0');
  await p.getByLabel('Inizio',{exact:true}).fill('2027-01-21T18:00');
  await p.getByLabel('Fine',{exact:true}).fill('2027-01-21T19:30');
  const id=await save(p);
  assert.match(id,/^[a-f0-9-]{36}$/);
  await resume(p,'Corso privato atomico');await version(p,1);
  assert.equal(await body(p).inputValue(),'Prima versione pubblicabile di prova.');
  const readyResponse=waitRpc(p,draftUpdate);
  await action(p,'Salva e segna pronta').click();
  const ready=await readyResponse;
  assert.equal(await read(ready,200),2);await version(p,2);
  assert.deepEqual(await getPublic(gym),[]);
  await transition(p,'publish');assert(dropped);
  await board(p).getByRole('heading',{name:'Corso privato atomico',exact:true}).waitFor();
  const visitor=await dossier(gym);
  await board(visitor.p).getByText(/Prima versione pubblicabile/).waitFor();
  assert.equal(await visitor.p.getByRole('region',{name:'Bozze private della bacheca'}).count(),0);
  assert.equal(await board(visitor.p).getByText(/Nota privata del ritrovo/).count(),0);
  const [first]=await getPublic(gym);
  assert.equal(first.places_available,0);
  assert.equal(first.sessions[0].timezone,'Europe/Rome');
  assert.equal(Date.parse(first.sessions[0].starts_at),Date.parse('2027-01-21T17:00:00Z'));
  assert.notEqual(first.id,id);
  await visitor.c.close();

  await transition(p,'withdraw');
  const staleBeforeFirstPublication={...authGym,p_draft_id:id,p_expected_revision:2,
    p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'};
  await read(rpc(publication,g.token,staleBeforeFirstPublication),409,'PT409');
  assert.deepEqual(await getPublic(gym),[]);
  await transition(p,'publish');
  assert.equal((await getPublic(gym))[0].id,first.id);

  const oldUpdate=ready.request().postDataJSON();
  await read(rpc(draftUpdate,g.token,{...oldUpdate,p_attempt_id:crypto.randomUUID()}),409,'PT409');
  await body(p).fill('Tecnica aggiornata rimasta privata prima di Pubblica.');
  await action(p,'Salva e segna pronta').click();await version(p,3);
  assert.equal((await getPublic(gym))[0].id,first.id);
  assert.equal((await getPublic(gym))[0].body,'Prima versione pubblicabile di prova.');
  const stale={...authGym,p_draft_id:id,p_expected_revision:2,p_expected_published_revision:2,p_expected_publication_generation:3,p_action:'withdraw'};
  await read(rpc(publication,g.token,stale),409,'PT409');
  await transition(p,'publish');
  assert.equal((await getPublic(gym))[0].body,'Tecnica aggiornata rimasta privata prima di Pubblica.');
  await transition(p,'withdraw');
  assert.deepEqual(await getPublic(gym),[]);

  const ca=await dossier(cai,'caiManager'),cp=ca.p;
  await action(cp,'Nuova bozza').click();
  await title(cp).fill('Notizia privata CAI');await body(cp).fill('Notizia sintetica verificata.');
  await save(cp);await resume(cp,'Notizia privata CAI');await version(cp,1);
  await action(cp,'Salva e segna pronta').click();await version(cp,2);
  await transition(cp,'publish');
  const visitorCai=await dossier(cai);
  await board(visitorCai.p).getByRole('heading',{name:'Notizia privata CAI',exact:true}).waitFor();
  const [news]=await getPublic(cai);
  assert.equal(news.post_type,'news');assert.equal(news.hero_media_id,null);assert.deepEqual(news.sessions,[]);
  await visitorCai.c.close();
  await ca.c.close();

  const editorAssignment=await read(rpc(draftAssignment,editor,scope(cai)),200);
  const editorArgs={...scope(cai),p_expected_assignment:editorAssignment,p_attempt_id:crypto.randomUUID(),
    p_post:{post_type:'news',title:'Solo redattore',body:'Prova privata redattore.'},p_sessions:[]};
  const editorDraft=await read(rpc(draftCreate,editor,editorArgs),200);
  const editorVersion={...editorArgs,p_draft_id:editorDraft,p_expected_revision:1,p_attempt_id:crypto.randomUUID(),p_for_review:true};
  assert.equal(await read(rpc(draftUpdate,editor,editorVersion),200),2);
  await read(rpc(publication,editor,{...scope(cai),p_expected_assignment:editorAssignment,p_draft_id:editorDraft,
    p_expected_revision:2,p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'}),403,'42501');
  await read(rpc(draftGet,ca.token,{...authGym,p_draft_id:id}),403,'42501');

  await transition(p,'publish');
  assert.equal((await getPublic(gym)).length,1);
  await read(rpc('cima_org_revoke',reviewer,{p_assignment_id:gymAssignment,p_reason:'Revoca di una concessione sintetica'}),200);
  assert.deepEqual(await getPublic(gym),[]);
  await read(rpc(publication,g.token,{...authGym,p_draft_id:id,p_expected_revision:3,p_expected_published_revision:3,p_expected_publication_generation:6,p_action:'withdraw'}),403,'42501');
  assert.equal((await getPublic(cai)).length,1);
  await g.c.close();assert.deepEqual(external,[]);
  console.log('PASS native board flow: dossier login/create/open/CAS, private-ready snapshot, explicit republish/withdraw, revoked scope and bounded no-store anonymous read.');
 }finally{await go.close();}
}
