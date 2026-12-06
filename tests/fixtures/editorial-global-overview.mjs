import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site='http://127.0.0.1:5502', api='http://fixture.localhost:5412';
const source='/amministrazione/', targetId='it-gym-0099', userId='00000000-0000-4000-8000-0000000000a1';
const admin={id:'00000000-0000-4000-8000-0000000000a2',email:'synthetic@example.test',
  email_confirmed_at:'2026-01-01T00:00:00Z',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}};
const target={kind:'gym',atlas_id:targetId,slug:'palestra-sintetica',display_name:'Palestra sintetica',active:true};
const claimId='00000000-0000-4000-8000-000000000001';
const date='2026-12-01T10:00:00Z', calls=[];
const second={kind:'cai',atlas_id:'org:cai:sezione:12345',display_name:'CAI Val d’Esempio'};
const ids=['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005'];
const idPrivate='00000000-0000-4000-8000-0000000000b1';

const screenshots=process.env.BOARD_QA_SCREENSHOTS_DIR;
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
async function open(allowed,width,state="filled"){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  await c.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
    access_token:'synthetic-admin-preview',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user
  })),admin);
  await c.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()), method=req.method();
    if(url.origin===site)return method==='GET'?r.continue():r.abort();
    if(url.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,HEAD,OPTIONS',
      'access-control-allow-headers':'*','access-control-expose-headers':'content-range'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    assert.equal(req.headers().authorization,'Bearer synthetic-admin-preview');
    const endpoint=url.pathname.split('/').pop();
    if(endpoint==='user')return reply(200,admin);
    if(endpoint==='cima_org_is_admin')return reply(200,allowed);
    if(['profiles','saved_items'].includes(endpoint)&&method==='GET')return reply(200,[]);
    calls.push({allowed,method,endpoint,params:url.searchParams});
    if(!allowed)return reply(403,{code:'42501'});
    if(method==='HEAD'){
      const count=endpoint==='cima_org_claims'?2:endpoint==='cima_org_targets'?8:4;
      return r.fulfill({status:200,headers:{...headers,'content-range':'*/'+count}});
    }
    if(endpoint==='cima_org_claims'){
      const fields=url.searchParams.get('select');
      if(state==='failed')return reply(400,{code:'fixture_read_error'});
      if(state==='empty')return r.fulfill({status:200,headers:{...headers,'content-range':'*/0'},json:[]});
      if(fields.includes('evidence_note')){
        assert.equal(url.searchParams.get('atlas_id'),'eq.'+targetId);
        return reply(200,[{id:claimId,created_at:date,evidence_note:'Prova della singola scheda, solo nel dettaglio.'}]);
      }
      assert(!fields.includes('requester_id'));
      assert.equal(url.searchParams.get('status'),'eq.requested');
      return r.fulfill({status:200,headers:{...headers,'content-range':'0-1/2'},json:[{
        id:claimId,kind:target.kind,atlas_id:targetId,created_at:date,target:{display_name:target.display_name}},
        {id:ids[0],kind:second.kind,atlas_id:second.atlas_id,created_at:'2026-12-04T10:00:00Z',target:{display_name:second.display_name}}]});
    }
    if(endpoint==='cima_org_targets')return reply(200,[target]);
    if(endpoint==='cima_org_assignments'){
      assert.equal(url.searchParams.get('revoked_at'),'is.null');
      const root={kind:target.kind,atlas_id:targetId,user_id:userId,
        valid_from:date,valid_until:null,target:{display_name:target.display_name}};
      const alt={kind:second.kind,atlas_id:second.atlas_id,user_id:idPrivate,
        valid_from:date,valid_until:'2027-01-30T10:00:00Z',target:{display_name:second.display_name}};
      return r.fulfill({status:200,headers:{...headers,'content-range':'0-3/4'},json:[
        {...root,id:claimId}, {...alt,id:ids[0]},
        {...root,id:ids[1],atlas_id:'it-gym-0199',target:{display_name:'Pareti del Becco (demo)'}},
        {...alt,id:ids[2],atlas_id:'org:cai:sezione:12346',target:{display_name:'CAI Valle Lunga (demo)'}},
      ]});
    }
    if(endpoint==='cima_public_profiles'){
      assert.equal(url.searchParams.get('is_public'),'eq.true');
      assert.equal(url.searchParams.get('user_id'),'in.('+userId+','+idPrivate+')');
      return reply(200,[{user_id:userId,display_name:'Camoscio'}]);
    }
    if(['cima_cms_get_entry','cima_cms_list_revisions'].includes(endpoint))return reply(200,[]);
    return reply(404,{code:'fixture_other_module'});
  });
  const page=await c.newPage();page.setDefaultTimeout(7500);return page;
}
try{
  const blocked=await open(false,390);
  await blocked.goto(site+source+'?vista=riscatti');
  await blocked.getByText('Accesso riservato agli amministratori.').waitFor();
  assert.equal(await blocked.getByRole('link',{name:'Riscatti',exact:true}).count(),0);
  assert.deepEqual(calls,[]);
  for(const width of [390,1440]){
    const p=await open(true,width);
    await p.goto(site+source+'?vista=panoramica');
    const counts=p.getByRole('region',{name:'Contatori operativi'});
    await counts.getByText('4',{exact:true}).waitFor();
    assert.equal(await p.getByRole('heading',{name:'Panoramica',exact:true}).count(),1);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
    if(screenshots)await p.screenshot({path:screenshots+'/overview-'+width+'.png',fullPage:true});
    assert.equal(await counts.getByText('2',{exact:true}).count(),1);
    assert.equal(await counts.getByText('4',{exact:true}).count(),1);
    assert.equal(await counts.getByText('8',{exact:true}).count(),1);
    await counts.getByRole('link',{name:'Vedi incarichi attivi'}).click();
    const assignments=p.getByRole('region',{name:'Incarichi attivi'});
    await assignments.getByText('Camoscio',{exact:false}).first().waitFor();
    if(screenshots)await p.screenshot({path:screenshots+'/assignments-'+width+'.png',fullPage:true});
    assert.equal(await assignments.getByText(userId).count(),0);
    assert.equal(await assignments.getByText(idPrivate,{exact:true}).count(),2);
    assert.equal(await assignments.getByText(/Redattore|Gestore/).count(),0);
    if(width===390){
      const summary=p.locator('.cb-admin-console__mobile summary');
      assert(await summary.isVisible());
      assert.equal(await p.getByRole('link',{name:'Riscatti',exact:true}).count(),0);
      await summary.click();
      await p.getByRole('link',{name:'Riscatti',exact:true}).waitFor();
      if(screenshots)await p.screenshot({path:screenshots+'/menu-'+width+'.png',fullPage:true});
      await summary.press('Escape');
      assert.equal(await summary.evaluate(el=>el.parentElement.open),false);
      await summary.click();
    }
    await p.getByRole('link',{name:'Riscatti',exact:true}).click();
    const claims=p.getByRole('region',{name:'Richieste da esaminare'});
    await claims.getByText(target.display_name).waitFor();
    await claims.getByText(second.display_name).waitFor();
    assert.equal(await claims.getByText(/Prova della singola scheda/).count(),0);
    if(screenshots)await p.screenshot({path:screenshots+'/claims-'+width+'.png',fullPage:true});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
    await claims.getByRole('link',{name:'Apri riscatti e incarichi per '+target.display_name}).click();
    assert.equal(new URL(p.url()).hash,'#incarichi');
    assert.equal(await p.getByRole('button',{name:'Riscatti e incarichi',exact:true}).getAttribute('aria-pressed'),'true');
    await p.getByText('Prova della singola scheda, solo nel dettaglio.').waitFor();
  }
  const empty=await open(true,390,'empty');
  await empty.goto(site+source+'?vista=riscatti');
  await empty.getByText('Non ci sono richieste da esaminare.',{exact:true}).waitFor();
  const failed=await open(true,390,'failed');
  await failed.goto(site+source+'?vista=riscatti');
  await failed.getByRole('alert').getByText('Non riesco a caricare questa sezione').waitFor();
  assert.equal(await failed.getByRole('button',{name:'Riprova'}).count(),1);
  assert(calls.every(c=>c.method!=='POST'||['cima_cms_get_entry','cima_cms_list_revisions'].includes(c.endpoint)));
  console.log('PASS 390/1440: compact keyboard-closable mobile nav, persistent desktop nav, overview, active assignments, pending queue, scoped deep link, no evidence on global view, denied admin never requests tables and no overflow.');
}finally{
  await browser.close();
}
