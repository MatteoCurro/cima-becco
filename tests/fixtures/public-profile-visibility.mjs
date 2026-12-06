// Vite :5506, Supabase URL http://fixture.localhost:5412; all data synthetic.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5506', api='http://fixture.localhost:5412';
const id='00000000-0000-4000-8000-0000000000a1';
const user={id,email:'editorial@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',
  created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{username:'tester'}};
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
let profile={user_id:id,display_name:'tester',bio:'Solo il Becco sa quanto arrampico.',is_public:false,show_saved_routes:false};
const reads=[],writes=[];
async function open(owner){
  const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  if(owner)await c.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
    access_token:'synthetic-account-fixture',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user
  })),user);
  await c.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()), method=req.method();
    if(url.origin===origin)return method==='GET'?r.continue():r.abort();
    if(url.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,DELETE,OPTIONS','access-control-allow-headers':'*'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const endpoint=url.pathname.split('/').pop();
    if(endpoint==='user'){
      assert(owner);
      return reply(200,user);
    }
    const publicRequest=url.searchParams.has('display_name');
    if(endpoint==='cima_public_profiles'){
      if(method==='POST'){
        assert(owner);
        profile={...req.postDataJSON()};
        writes.push(profile.is_public);
        return r.fulfill({status:201,headers});
      }
      if(publicRequest){
        reads.push([owner,profile.is_public,url.searchParams.get('is_public')]);
        assert.equal(url.searchParams.get('is_public'),'eq.true');
        assert.equal(url.searchParams.get('display_name'),'eq.tester');
        const fields=url.searchParams.get('select');
        assert.equal(fields,'user_id,display_name,bio,show_saved_routes');
        if(!profile.is_public)return reply(200,null);
        const {user_id,display_name,bio,show_saved_routes}=profile;
        return reply(200,{user_id,display_name,bio,show_saved_routes});
      }
      assert(owner);
      assert.equal(url.searchParams.get('user_id'),'eq.'+id);
      return reply(200,profile);
    }
    if(endpoint==='profiles'){
      assert(owner);
      return reply(200,{username:'tester',avatar_path:null});
    }
    if(endpoint==='cima_public_saved_routes'){
      assert(owner&&method==='DELETE');
      return r.fulfill({status:204,headers});
    }
    if(!owner)assert.equal(endpoint,'climbing_approved_credits','no private reads while anonymous');
    return method==='GET'?reply(200,[]):reply(404,{code:'fixture_unhandled'});
  });
  const page=await c.newPage();page.setDefaultTimeout(15000);
  return {c,page};
}
try{
  const owner=await open(true);
  await owner.page.goto(origin+'/#account');
  await owner.page.getByRole('link',{name:'Impostazioni del profilo'}).click();
  const panel=owner.page.getByRole('region',{name:'Visibilità del profilo'});
  const toggle=panel.getByRole('checkbox',{name:/Profilo visibile/});
  const save=panel.getByRole('button',{name:'Salva visibilità e biografia'});
  const enter=panel.getByRole('link',{name:'Apri il profilo pubblico'});
  await panel.getByText('Privato.',{exact:false}).first().waitFor();
  assert.equal(await enter.count(),0);
  await toggle.check();
  assert.equal(await enter.count(),0,'draft opt-in does not publish');
  assert.deepEqual(writes,[]);
  await save.click();
  await panel.getByText('Preferenze salvate. Il profilo è pubblico.').waitFor();
  assert.equal(await enter.getAttribute('href'),'#profilo/tester');
  if(process.env.CB_PROFILE_SHOTS)await panel.screenshot({path:process.env.CB_PROFILE_SHOTS+'/impostazioni-pubblico-390.png'});
  await enter.click();
  await owner.page.getByRole('heading',{name:'tester',exact:true}).waitFor();
  await owner.page.getByText(profile.bio,{exact:true}).waitFor();
  assert(!await owner.page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth));
  if(process.env.CB_PROFILE_SHOTS)await owner.page.screenshot({path:process.env.CB_PROFILE_SHOTS+'/profilo-pubblico-390.png'});
  await owner.page.goto(origin+'/#settings/profile');
  await enter.waitFor();
  await toggle.uncheck();
  assert.equal(await enter.count(),1,'draft opt-out is not yet a revocation');
  await save.click();
  await panel.getByText('Preferenze salvate. Il profilo è privato.').waitFor();
  assert.equal(await enter.count(),0);
  const visitor=await open(false);
  await visitor.page.goto(origin+'/#profilo/tester');
  await visitor.page.getByRole('heading',{name:'QUI NON C’È NESSUNO. ANCORA.'}).waitFor();
  assert.equal(await visitor.page.getByText(profile.bio,{exact:true}).count(),0);
  assert.deepEqual(writes,[true,false]);
  assert(reads.some(([signedIn,visible])=>signedIn&&visible));
  assert(reads.some(([signedIn,visible])=>!signedIn&&!visible));
  await visitor.c.close();
  await owner.c.close();
  console.log('PASS 390px: saved-only public link → public profile → explicit opt-out → anonymous direct URL hides private bio.');
}finally{await browser.close();}
