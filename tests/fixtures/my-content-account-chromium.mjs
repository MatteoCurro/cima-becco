import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5510', api='http://fixture.localhost:5412';
const owner='00000000-0000-4000-8000-000000000001', empty='00000000-0000-4000-8000-000000000002', unconfirmed='00000000-0000-4000-8000-000000000003';
const date='2026-01-01T00:00:00.000Z';
const profile=id=>({id,aud:'authenticated',role:'authenticated',email:'qa-'+id+'@example.test',
 email_confirmed_at:id===unconfirmed?null:date,created_at:date,user_metadata:{username:'qa-manager'},app_metadata:{},is_anonymous:false});
const token=id=>'qa-account-'+id;
const records=Array.from({length:21},(_,i)=>{
 const id='it-gym-'+String(i+1).padStart(4,'0'), slug=i?'sala-'+i:'king-rock-verona';
 return {id:'assignment-'+i,kind:'gym',atlas_id:id,role:i?'editor':'manager',
   cima_org_targets:{kind:'gym',atlas_id:id,active:true,slug,display_name:i?'Sala '+i:'King Rock'}};
});
const browser=await chromium.launch({args:['--disable-webgl','--disable-background-networking']});
try {
 const login=async(width,id)=>{
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  if(id)await c.addInitScript(s=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify(s)),{
   access_token:token(id),refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user:profile(id)});
  const assignmentReads=[], contributionReads=[], writes=[], pageErrors=[];
  await c.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url()),method=request.method();
   if(url.origin===origin)return method==='GET'?r.continue():r.abort();
   if(url.origin!==api)return r.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
   const respond=(status,json)=>r.fulfill({status,headers,json});
   if(method==='OPTIONS')return r.fulfill({status:204,headers});
   if(url.pathname==='/auth/v1/user')return respond(id?200:401,id?profile(id):{message:'no session'});
   const name=url.pathname.split('/').at(-1);
   if(method!=='GET'){
    // Existing bootstrapping may use read-only RPCs; no mutation is accepted.
    if(!url.pathname.includes('/rpc/')||!/^(cima_public_profile|is_admin|cima_is_admin|cima_org_own_description_proposal)$/.test(name))writes.push(name);
    if(name==='cima_org_own_description_proposal')return respond(200,[]);
    return respond(404,{code:'fixture_unhandled'});
   }
   if(name==='profiles')return respond(200,{id,username:'qa-manager',created_at:date,avatar_path:null});
   if(name==='cima_org_assignments'){
    assignmentReads.push({filter:url.searchParams.get('user_id'),offset:url.searchParams.get('offset'),
      amount:url.searchParams.get('limit'),auth:request.headers().authorization,query:url.search});
    if(!id||request.headers().authorization!=='Bearer '+token(id)||url.searchParams.get('user_id')!=='eq.'+id)
      return respond(403,{code:'fixture_forbidden'});
    const offset=Number(url.searchParams.get('offset')||0);
    return respond(200,id===owner?records.slice(offset,offset+21):[]);
   }
   if(name==='cima_org_targets')return respond(200,records[0].cima_org_targets);
   if(name==='climbing_contributions'){
    contributionReads.push(url.searchParams.get('author_id'));
    if(url.searchParams.get('author_id')!=='eq.'+id)return respond(403,{code:'fixture_forbidden'});
    return respond(200,id===owner?[{id:'proposal-private',author_id:id,entity_id:'community:site:fixture',
      action:'edit',patch:{grade:'6a'},status:'pending',review_note:'Messaggio privato fixture',created_at:date}]:[]);
   }
   return respond(200,[]);
  });
  const page=await c.newPage();page.setDefaultTimeout(12000);
  page.on('pageerror',e=>pageErrors.push(e.message));
  return {c,page,assignmentReads,contributionReads,writes,pageErrors};
 };
 const nav=p=>p.getByRole('navigation',{name:'I miei contenuti',exact:true});
 const overflow=async p=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 for(const width of [390,1440]){
   const anon=await login(width,null);
   await anon.page.goto(origin+'/#account/assegnazioni');
   await anon.page.getByRole('button',{name:'Accedi',exact:true}).first().waitFor();
   assert.equal(await nav(anon.page).count(),0);
   assert.deepEqual(anon.assignmentReads,[]);await overflow(anon.page);await anon.c.close();

   const own=await login(width,owner),p=own.page;
   await p.goto(origin+'/#account');
   await nav(p).getByRole('link',{name:'Schede assegnate'}).click();
   await p.getByRole('link',{name:'King Rock',exact:true}).waitFor();
   assert.equal(own.assignmentReads[0].filter,'eq.'+owner);
   assert.match(own.assignmentReads[0].query,/revoked_at=is.null/);
   assert.match(own.assignmentReads[0].query,/active=eq.true/);
   assert.equal(own.assignmentReads[0].amount,'21');
   const manage=p.getByRole('link',{name:'Gestisci scheda: King Rock',exact:true});
   assert.equal(await manage.getAttribute('href'),'/gestione/?tipo=gym&scheda=it-gym-0001');
   await overflow(p);
   await manage.click();
   await p.getByRole('heading',{name:'Gestisci scheda',exact:true}).waitFor();
   await p.goBack();await p.getByRole('link',{name:'King Rock',exact:true}).waitFor();
   await p.getByRole('button',{name:'Successiva',exact:true}).click();
   await p.getByRole('link',{name:'Sala 20',exact:true}).waitFor();
   assert((await p.getByRole('button',{name:'Successiva',exact:true}).isDisabled()));
   assert.equal(own.assignmentReads.at(-1).offset,'20');await overflow(p);
   await nav(p).getByRole('link',{name:'Proposte e contributi'}).click();
   await p.getByText('Messaggio privato fixture',{exact:false}).waitFor();
   assert.equal(own.contributionReads.at(-1),'eq.'+owner);await overflow(p);
   await p.goBack();
   await nav(p).getByRole('link',{name:'Schede assegnate'}).waitFor();
   assert.equal(await nav(p).getByRole('link',{name:'Schede assegnate'}).getAttribute('aria-current'),'page');
   await p.getByRole('link',{name:'Impostazioni del profilo'}).click();
   const nick=p.getByRole('textbox',{name:'Username',exact:true});
   await nick.waitFor();assert.equal(await nick.inputValue(),'qa-manager');
   await p.getByRole('button',{name:'Upload new photo',exact:true}).waitFor();
   await nick.fill('bozza-nickname');await overflow(p);
   assert.deepEqual(own.writes,[]);assert.deepEqual(own.pageErrors,[]);
   await own.c.close();

   const none=await login(width,empty);
   await none.page.goto(origin+'/#account/assegnazioni');
   await none.page.getByText('Nessun incarico attivo in questa pagina.').waitFor();
   assert(!await none.page.getByRole('link',{name:/Gestisci scheda/}).count());
   await nav(none.page).getByRole('link',{name:'Proposte e contributi'}).click();
   await none.page.getByText('Non hai ancora proposto correzioni.').waitFor();
   assert.equal(await none.page.getByText('Messaggio privato fixture',{exact:false}).count(),0);
   await none.c.close();

   const noMail=await login(width,unconfirmed);
   await noMail.page.goto(origin+'/#account/assegnazioni');
   await noMail.page.getByText('Schede assegnate non disponibili.').waitFor();
   assert.deepEqual(noMail.assignmentReads,[]);await noMail.c.close();
   console.log('PASS account Chromium '+width+': signed out, empty, own active pages, management/back, proposals, settings, no overflow');
 }
} finally {await browser.close();}
