/** Cohesive UI smoke, served from the same Vite instance as the course/news fixture. No production writes. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5497', api='http://fixture.localhost:5412';
const target={kind:'gym',atlas_id:'it-gym-0001',slug:'king-rock-verona',display_name:'King Rock',active:true};
const revision={...target,revision_id:'v2',revision_no:2,content:{description:'Descrizione dimostrativa della palestra.'},updated_at:'2026-12-05T00:00:00Z'};
const profile={id:'20000000-0000-4000-8000-000000000001',email:'editorial@example.test',email_confirmed_at:'2026-12-05T00:00:00Z',app_metadata:{},user_metadata:{}};
const writes=new Set(['cima_cms_save_revision','cima_cms_restore_revision','cima_gym_gallery_admin_save','cima_org_set_description_publication']);
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
try {
  for(const width of [390,1440]){
    const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    await c.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
      access_token:'test-auth',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,user,
    })),profile);
    const hits=[];
    await c.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url()),method=req.method();
      if(url.origin===origin)return method==='GET'?r.continue():r.abort();
      if(url.origin!==api)return r.abort();
      const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
      const reply=(json,status=200)=>r.fulfill({status,headers,json});
      if(method==='OPTIONS')return r.fulfill({status:204,headers});
      const endpoint=url.pathname.split('/').pop();hits.push(endpoint);
      if(endpoint==='user')return reply(profile);
      if(endpoint==='cima_org_is_admin')return reply(true);
      if(endpoint==='cima_org_targets')return reply(target);
      if(endpoint==='cima_cms_get_entry')return reply([revision]);
      if(endpoint==='cima_cms_list_revisions')return reply([{id:'v1',revision_no:1,content:{description:'Descrizione iniziale'},created_at:'2026-01-02T10:00:00Z',parent_revision_id:null,restored_from_id:null}]);
      if(endpoint==='cima_gym_gallery_public')return reply([]);
      return reply({code:'fixture_unused'},404);
    });
    const pg=await c.newPage();pg.setDefaultTimeout(11000);
    await pg.goto(origin+'/palestre/'+target.slug+'/');
    await pg.getByRole('link',{name:'Modifica in amministrazione',exact:true}).click();
    await pg.getByRole('heading',{name:target.display_name,level:1,exact:true}).waitFor();
    const description=pg.getByRole('textbox',{name:'Descrizione',exact:true});
    await description.fill('Da salvare, solo in questo browser');
    assert(await pg.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
    if(process.env.BOARD_QA_SCREENSHOTS==='true')await pg.screenshot({path:'/tmp/cb-panel-admin-'+width+'.png'});
    await pg.getByRole('button',{name:'Torna all’elenco',exact:true}).click();
    await pg.getByRole('group',{name:'Modifiche non salvate'}).getByRole('button',{name:'Continua a modificare'}).click();
    await pg.getByRole('button',{name:'Cronologia',exact:true}).click();
    await pg.getByRole('button',{name:/Revisione 1/}).click();
    await pg.getByText('Descrizione iniziale',{exact:true}).waitFor();
    await pg.getByRole('button',{name:'Descrizione',exact:true}).click();
    assert.equal(await description.inputValue(),'Da salvare, solo in questo browser');
    await description.fill(revision.content.description);
    await pg.getByRole('button',{name:'Foto',exact:true}).click();
    await pg.getByRole('link',{name:'Apri foto in Libreria Media',exact:true}).click();
    const selector=pg.getByRole('combobox',{name:'Palestra',exact:true});
    await selector.waitFor();
    assert.equal(await selector.inputValue(),target.atlas_id);
    await pg.getByRole('link',{name:'Torna alla gestione della scheda'}).click();
    assert.equal(new URL(pg.url()).search,'?tipo=gym&scheda=it-gym-0001');
    assert(!hits.some(n=>writes.has(n)),String(hits.filter(n=>writes.has(n))));
    console.log('PASS '+width+'px dossier → admin tabs preserve unsaved text → Media prefiltered → same admin target; no writes');
    await c.close();
  }
} finally {await browser.close();}
