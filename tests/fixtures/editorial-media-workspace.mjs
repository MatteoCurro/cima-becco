import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const origin='http://127.0.0.1:5498',api='http://fixture.localhost:5412';
const catalogue=JSON.parse(await readFile('public/data/atlas/climbing-gyms-v1.json','utf8')).gyms
  .filter(x=>['king-rock-verona','kletterhalle-sexten-sesto'].includes(x.slug));
assert.equal(catalogue.length,2);
const albums=[],writes=[],orders=new Map();
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
async function open(allowed,width){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const profile={id:'00000000-0000-4000-8000-0000000000a1',email:'editorial@example.test',
    email_confirmed_at:'2026-01-01T00:00:00Z',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}};
  await c.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
    access_token:'synthetic-admin-preview',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user
  })),profile);
  await c.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()), method=req.method();
    if(url.origin===origin){
      if(url.pathname==='/data/atlas/climbing-gyms-v1.json')return r.fulfill({json:{gyms:catalogue}});
      return method==='GET'?r.continue():r.abort();
    }
    if(url.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const endpoint=url.pathname.split('/').pop();
    if(endpoint==='user')return reply(200,profile);
    if(endpoint==='cima_org_is_admin')return reply(200,allowed);
    if(method==='GET')return reply(200,[]);
    if(!allowed)return reply(403,{code:'42501'});
    if(endpoint==='cima_gym_gallery_public')return reply(200,[]);
    if(endpoint==='cima_gym_gallery_admin_get'){
      const id=req.postDataJSON().p_atlas_id;
      albums.push(id);
      const gym=catalogue.find(x=>x.id===id);
      assert(gym);
      const inventory=[...new Set(gym.media.filter(x=>x.kind==='photo'&&x.url.startsWith('/')).map(x=>x.url.split('/').pop()))];
      orders.set(id,inventory);
      return reply(200,{inventory,history:[{revision:'1',cover_id:inventory[0],ordered_ids:inventory,hidden_ids:[]}]});
    }
    if(endpoint==='cima_gym_gallery_admin_save'){
      assert.equal(width,1440,'Skipping an album on mobile must not write');
      const body=req.postDataJSON();
      assert.equal(body.p_atlas_id,'it-gym-0001');
      assert.equal(body.p_expected_revision,'1');
      assert.equal(body.p_hidden_ids.length,1);
      assert.notEqual(body.p_cover_id,body.p_hidden_ids[0]);
      assert.deepEqual(body.p_ordered_ids,orders.get(body.p_atlas_id),'Keep the existing order');
      writes.push(body);
      return reply(200,'2');
    }
    return reply(404,{code:'fixture_other_module'});
  });
  const page=await c.newPage();
  page.setDefaultTimeout(15000);
  return page;
}
const path='/amministrazione/?vista=media';
try{
  const blocked=await open(false,390);
  await blocked.goto(origin+path);
  await blocked.getByText('Accesso riservato agli amministratori.').waitFor();
  assert.equal(await blocked.getByRole('link',{name:'Libreria Media',exact:true}).count(),0);
  assert.deepEqual(albums,[]);
  if(process.env.BOARD_QA_MEDIA_WORKSPACE_OFF==='true'){
    const page=await open(true,390);
    await page.goto(origin+path);
    await page.getByRole('heading',{name:'Amministrazione editoriale',exact:true}).waitFor();
    await page.getByRole('heading',{name:'Media delle palestre',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Inizia revisione foto'}).count(),0);
    assert.deepEqual(writes,[]);
    console.log('PASS fallback: legacy Media remains readable without the unified workspace');
  }else for(const width of [390,1440]){
    const page=await open(true,width);
    await page.goto(origin+'/amministrazione/');
    if(width===390)await page.locator('.cb-admin-console__mobile summary').click();
    const media=page.getByRole('link',{name:'Libreria Media',exact:true});
    await media.click();
    assert.equal(new URL(page.url()).pathname+new URL(page.url()).search,path);
    if(width===390)await page.locator('.cb-admin-console__mobile summary').click();
    assert.equal(await media.getAttribute('aria-current'),'page');
    if(width===390)await page.locator('.cb-admin-console__mobile summary').press('Escape');
    const start=page.getByRole('button',{name:'Inizia revisione foto'});
    await start.click();
    const region=page.getByRole('region',{name:'Modifica copertina dell’album'});
    const heading=region.getByRole('heading');
    const first=await heading.innerText();
    if(process.env.BOARD_QA_SCREENSHOTS==='true'){
      await region.scrollIntoViewIfNeeded();
      await page.screenshot({path:'/tmp/cb-media-'+width+'.png'});
    }
    if(width===390)await region.getByRole('button',{name:'Salta e continua'}).click();
    else{
      const boxes=region.getByRole('checkbox',{name:/Mostra in galleria:/});
      const save=region.getByRole('button',{name:'Salva foto e continua'});
      await boxes.first().uncheck();
      await region.getByText('Per nascondere la copertina attuale, scegli un’altra foto visibile.').waitFor();
      assert.equal(await save.isEnabled(),false);
      await boxes.first().check();
      await region.getByRole('radio').nth(1).check();
      await region.getByRole('checkbox',{name:/Mostra in galleria:/}).nth(2).uncheck();
      assert.deepEqual(writes,[],'Changing a checkbox does not write before Save');
      await region.getByRole('button',{name:'Salva foto e continua'}).click();
      await page.getByText('Foto salvate: King Rock.').waitFor();
    }
    await page.waitForFunction(title=>document.querySelector('.cb-editorial-media__cover h3')?.textContent!==title,first);
    await region.getByRole('heading').waitFor();
    assert(!await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth));
    assert.equal(writes.length,width===390?0:1);
    console.log('PASS '+width+'px: Contenuti → Libreria Media → revisione copertine → '+(width===390?'salta senza scrittura':'copertina e visibilità salvate in un’unica revisione')+' → successiva');
    await page.context().close();
  }
}finally{
  await browser.close();
}
