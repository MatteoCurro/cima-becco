// Vite :5504, synthetic Supabase URL http://fixture.localhost:5412. No live credentials.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5504', api='http://fixture.localhost:5412';
const id='00000000-0000-4000-8000-0000000000a1';
const user={id,email:'editorial@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',
  created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{username:'tester'}};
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
    if(endpoint==='atlas_completed_ticks'||endpoint==='climbing_route_ticks'){
      reads.push(endpoint);
      assert.equal(url.searchParams.get('user_id'),'eq.'+id);
      assert.equal(req.headers().authorization,'Bearer synthetic-account-fixture');
      assert.equal(method,'GET');
      if(mode==='error')return reply(400,{code:'fixture_read_error'});
      if(mode!=='confirmed'||endpoint==='climbing_route_ticks')return reply(200,[]);
      return reply(200,Array.from({length:6},(_,i)=>({
        entity_kind:i<4?'trail':'ferrata',entity_id:'itinerario-'+i,
        completed_at:new Date(Date.UTC(2026,6,6-i)).toISOString(),count_public:i===0
      })));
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
try {
  for(const width of [390,1440]){
    const {c,page,reads}=await open(width,'confirmed');
    await page.goto(origin+'/#account');
    await page.getByRole('heading',{name:'@tester'}).waitFor();
    const header=page.locator('.cbv1-header--compact');
    assert.equal(await header.count(),1);
    assert.equal(await header.getByRole('button',{name:'Account: tester'}).count(),1);
    assert.equal(await header.locator('.cb-plan-link, a[aria-label="Carica GPX"]').count(),0);
    const fits=await header.evaluate(el=>{
      const brand=el.querySelector('.wordmark')?.getBoundingClientRect();
      const actions=el.querySelector('.site-header-right')?.getBoundingClientRect();
      return Boolean(brand&&actions&&brand.left>=0&&brand.right<=actions.left+1&&actions.right<=innerWidth+1);
    });
    assert(fits,'Compact navigation must not overflow or overlap the wordmark');
    await header.getByRole('button',{name:/Esplora/}).click();
    await page.getByRole('dialog',{name:'Esplora Cima Becco'}).getByRole('searchbox').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog',{name:'Esplora Cima Becco'}).waitFor({state:'detached'});
    await page.getByRole('heading',{name:'Il tuo diario'}).waitFor();
    const counts=page.locator('.cb-account-completed-summary');
    await counts.getByText('4',{exact:true}).waitFor();
    assert.equal(await counts.getByText('2',{exact:true}).count(),1);
    assert.deepEqual([...new Set(reads)].sort(),['atlas_completed_ticks','climbing_route_ticks']);
    assert.equal(await page.locator('#account-diary-list li').count(),5);
    assert(!await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth));
    const readCount=reads.length;
    const filters=page.getByRole('group',{name:'Filtra attività'});
    await filters.getByRole('button',{name:'Ferrate',exact:true}).click();
    assert.equal(await filters.getByRole('button',{name:'Ferrate',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#account-diary-list li').count(),2);
    assert.equal(await counts.getByText('4',{exact:true}).count(),1);
    assert.equal(await counts.getByText('2',{exact:true}).count(),1);
    await filters.getByRole('button',{name:'Tutte',exact:true}).click();
    assert.equal(await page.locator('#account-diary-list li').count(),5);
    assert.equal(reads.length,readCount,'Filtering must not reload the private completions');
    if(process.env.CB_PROFILE_SHOTS)await page.screenshot({path:process.env.CB_PROFILE_SHOTS+'/diario-'+width+'.png'});
    await page.getByRole('button',{name:'Mostra tutte le attività'}).click();
    assert.equal(await page.locator('#account-diary-list li').count(),6);
    assert.deepEqual(await page.getByRole('navigation',{name:'Il mio Becco'}).getByRole('link').allTextContents(),['Attività','Salvati','Contributi']);
    await page.getByRole('link',{name:'Statistiche',exact:true}).click();
    await page.getByText('Chilometri, dislivello e riepiloghi per grado non sono ancora disponibili per le tue uscite.').waitFor();
    assert.equal(await page.locator('#account-diary-list').count(),0);
    assert.equal(await page.locator('a').filter({hasText:'Esplora Cima Becco'}).count(),0);
    await c.close();
  }
  for(const [mode,expected] of [
    ['empty','Ancora niente da raccontare al Becco.'],
    ['error','Impossibile caricare il diario dei completamenti.'],
    ['anon','Accedi per consultare i tuoi percorsi'],
  ]){
    const {c,page,reads}=await open(390,mode);
    await page.goto(origin+'/#account');
    await page.getByText(expected,{exact:false}).first().waitFor();
    if(mode==='anon')assert.deepEqual(reads,[]);
    if(mode==='error')assert.equal(await page.locator('.cb-account-completed-summary').count(),0);
    await c.close();
  }
  console.log('PASS 390/1440: real app UI, account-scoped reads, recent activity and counts, empty/error/anonymous, no overflow.');
}finally{await browser.close();}
