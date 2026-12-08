// Run against Vite :5499 with fixture.localhost:5412 as the Supabase URL,
// and VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED=true, VITE_ORG_DOSSIER_MANAGEMENT_ENABLED=true.
// For rollback parity set VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED=false and BOARD_QA_ACCOUNT_WORKSPACE_OFF=true.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5499', api='http://fixture.localhost:5412';
const id='00000000-0000-4000-8000-0000000000a1';
const user={id,email:'editorial@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',
  created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{username:'tester'}};
const rows=Array.from({length:21},(_,i)=>{
  const atlas_id='it-gym-'+String(i+1).padStart(4,'0');
  return {id:'assignment-'+i,kind:'gym',atlas_id,role:'manager',
    cima_org_targets:{kind:'gym',atlas_id,slug:'palestra-prova-'+(i+1),display_name:'Palestra prova '+(i+1),active:true}};
});
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
async function open(width,mode){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const reads=[],writes=[];
  if(mode!=='anon')await c.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
    access_token:'synthetic-account-fixture',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user
  })),user);
  await c.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()), method=req.method();
    if(url.origin===origin)return method==='GET'?r.continue():r.abort();
    if(url.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const endpoint=url.pathname.split('/').pop();
    if(endpoint==='user')return reply(200, mode==='unconfirmed'?{...user,email_confirmed_at:null}:user);
    if(endpoint==='cima_org_assignments'){
      reads.push(url.searchParams.get('offset')??'0');
      assert.equal(mode,'confirmed');
      assert.equal(url.searchParams.get('user_id'),'eq.'+id);
      assert.equal(url.searchParams.get('revoked_at'),'is.null');
      assert.equal(url.searchParams.get('cima_org_targets.active'),'eq.true');
      assert.equal(req.headers().authorization,'Bearer synthetic-account-fixture');
      return reply(200,rows.slice(Number(reads.at(-1)),Number(reads.at(-1))+21));
    }
    if(req.headers().accept?.includes('vnd.pgrst.object') && method==='GET')
      return reply(200,{username:'tester',avatar_path:null});
    if(method==='GET')return reply(200,[]);
    if(method==='POST' && endpoint.startsWith('cima_org_'))writes.push(endpoint);
    return reply(404,{code:'fixture_unhandled'});
  });
  const page=await c.newPage();page.setDefaultTimeout(15000);
  return {c,page,reads,writes};
}
const path='/#account/assegnazioni';
async function enterAssignments(page,workspace){
  await page.goto(origin+'/');
  await page.getByRole('button',{name:'Esplora',exact:true}).first().click();
  await page.getByRole('dialog',{name:'Esplora Cima Becco'}).getByRole('link',{name:'Il mio Becco',exact:true}).click();
  await page.waitForURL('**/#account');
  assert.deepEqual(await page.getByRole('navigation',{name:'Il mio Becco'}).getByRole('link').allTextContents(),['Attività','Salvati','Contributi']);
  await page.getByRole('navigation',{name:'Il mio Becco'}).getByRole('link',{name:'Contributi',exact:true}).click();
  await page.getByRole('link',{name:'Schede assegnate',exact:true}).click();
  await page.waitForURL('**/#account/assegnazioni');
}
try{
  if(process.env.BOARD_QA_ACCOUNT_WORKSPACE_OFF==='true'){
    const {c,page,reads,writes}=await open(390,'confirmed');
    await enterAssignments(page,false);
    await page.getByRole('heading',{name:'Schede assegnate',exact:true}).first().waitFor();
    await page.getByRole('link',{name:'Palestra prova 20',exact:true}).waitFor();
    assert.equal(await page.locator('.cb-editorial-workspace').count(),0);
    assert.deepEqual(reads,['0']);
    await page.goto(origin+'/#account/contributi');
    await page.getByRole('heading',{name:'Le mie modifiche alle falesie'}).waitFor();
    assert.equal(await page.locator('.cb-editorial-workspace').count(),0);
    assert.deepEqual(reads,['0']);
    assert.deepEqual(writes,[]);
    await c.close();
    console.log('PASS 390px: flag off preserves legacy assignments and contributions without writes');
  }else{
  const {c,page,reads}=await open(390,'anon');
  await page.goto(origin+path);
  await page.getByRole('button',{name:'Accedi',exact:true}).first().waitFor();
  assert.equal(await page.locator('.cb-editorial-workspace').count(),0);
  assert.deepEqual(reads,[]);await c.close();
  const locked=await open(390,'unconfirmed');await locked.page.goto(origin+path);
  await locked.page.getByText('Schede assegnate non disponibili.').waitFor();
  assert.deepEqual(locked.reads,[]);await locked.c.close();
  for(const width of [390,1440]){
    const {c,page,reads,writes}=await open(width,'confirmed');await enterAssignments(page,true);
    const desk=page.locator('.cb-personal-shell');
    await desk.getByRole('heading',{name:'Schede assegnate'}).waitFor();
    await desk.getByRole('link',{name:'Palestra prova 20',exact:true}).waitFor();
    assert.equal(await desk.getByRole('link',{name:/^Gestisci scheda:/}).count(),20);
    const manage=desk.getByRole('link',{name:'Gestisci scheda: Palestra prova 1',exact:true});
    assert.equal(await manage.getAttribute('href'),'/gestione/?tipo=gym&scheda=it-gym-0001');
    assert(!await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth));
    await desk.getByRole('button',{name:'Successiva'}).click();
    await desk.getByRole('link',{name:'Palestra prova 21',exact:true}).waitFor();
    assert.equal(await desk.getByRole('link',{name:/^Gestisci scheda:/}).count(),1);
    assert.deepEqual(reads,['0','20']);
    await desk.getByRole('navigation',{name:'Il mio Becco'}).getByRole('link',{name:'Contributi',exact:true}).click();
    await desk.getByRole('heading',{name:'Le mie modifiche alle falesie'}).waitFor();
    await desk.getByRole('link',{name:'Impostazioni del profilo'}).click();
    await page.waitForURL('**/#settings/profile');
    assert.deepEqual(writes,[]);
    await c.close();
    console.log('PASS '+width+'px: assigned only, pagination 20→1, correct editor link, contributions and settings');
  }
  }
}finally{await browser.close();}
