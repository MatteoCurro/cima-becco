/** Browser smoke against an isolated, in-memory HTTP fixture; SQL roles and CAS are tested independently. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5497', api='http://fixture.localhost:5412';
const cases=[
  {width:390,target:{kind:'gym',atlas_id:'it-gym-0001',slug:'king-rock-verona',display_name:'King Rock',active:true}},
  {width:1440,target:{kind:'cai',atlas_id:'org:cai:sezione:9212006',slug:'cai-cuneo',display_name:'CAI CUNEO',active:true}},
];
const profile={id:'20000000-0000-4000-8000-000000000001',email:'editorial@example.test',email_confirmed_at:'2026-12-05T00:00:00Z',app_metadata:{},user_metadata:{}};
const editedSite='https://contacts.example.test/king-rock', editedPhone='+39 045 1234567';
const privateEmail='stays-private@example.test';
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
try {
  for (const {width,target} of cases) {
    const path=(target.kind==='gym'?'/palestre/':'/sezioni-cai/')+target.slug+'/';
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    await context.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
      access_token:'test-auth',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,user,
    })),profile);
    let revision={...target,revision_id:'v2',revision_no:2,content:{description:'Descrizione da preservare.',contact_email:privateEmail}};
    let state={publication_version:0,published_revision_id:null,website_url:null,contact_phone:null};
    const mutations=[], contactReads=[];
    const expectOff=process.env.CB_CONTACTS_EXPECT_OFF==='true';
    await context.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url()),method=req.method();
      if (url.origin===origin) return method==='GET'?r.continue():r.abort();
      if (url.origin!==api) return r.abort();
      const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
      const reply=(json,status=200)=>r.fulfill({status,headers,json});
      if (method==='OPTIONS') return r.fulfill({status:204,headers});
      const endpoint=url.pathname.split('/').pop();
      if (endpoint==='user') return reply(profile);
      if (endpoint==='cima_org_is_admin') return reply(true);
      if (endpoint==='cima_org_targets') return reply(target);
      if (endpoint==='cima_cms_get_entry') return reply([revision]);
      if (endpoint==='cima_cms_list_revisions' || endpoint==='cima_gym_gallery_public') return reply([]);
      if (endpoint==='cima_cms_description_publication_get') return reply([{publication_version:1,published_revision_id:'other',published_revision_no:1}]);
      if (endpoint==='cima_cms_description_public') return reply([{description:'Testo già in pubblico.'}]);
      if (endpoint?.startsWith('cima_cms_org_contacts_')) contactReads.push(endpoint);
      if (endpoint==='cima_cms_org_contacts_publication_get') return reply([state]);
      if (endpoint==='cima_cms_org_contacts_public') return reply(state.published_revision_id
        ? [{website_url:state.website_url,contact_phone:state.contact_phone}] : []);
      if (endpoint==='cima_cms_save_revision') {
        const args=req.postDataJSON();
        assert.equal(args.p_expected_revision_id, revision.revision_id);
        assert.equal(args.p_content.description,'Descrizione da preservare.');
        assert.equal(args.p_content.contact_email,privateEmail);
        mutations.push('draft');
        revision={...revision,revision_id:'v3',revision_no:3,content:args.p_content};
        return reply([revision]);
      }
      if (endpoint==='cima_cms_org_contacts_publication_set') {
        const args=req.postDataJSON();
        assert.equal(args.p_expected_revision_id,revision.revision_id);
        assert.equal(args.p_expected_publication_version,state.publication_version);
        assert.equal(args.p_atlas_id,target.atlas_id);
        assert.equal(args.p_kind,target.kind);
        mutations.push(args.p_action);
        const publish=args.p_action==='publish';
        state={publication_version:state.publication_version+1,published_revision_id:publish?revision.revision_id:null,
          website_url:publish?revision.content.website_url:null,contact_phone:publish?revision.content.contact_phone:null};
        return reply([state]);
      }
      return reply({code:'fixture_unused'},404);
    });
    const page=await context.newPage(); page.setDefaultTimeout(11000);
    async function checkDossier(site, phone) {
      await page.goto(origin+path);
      await page.getByText('Testo già in pubblico.',{exact:true}).waitFor();
      const link=target.kind==='gym'?page.getByRole('link',{name:'Sito ufficiale',exact:false}):page.locator('a[href="https://www.caicuneo.it/"]');
      if (site) {
        await page.locator('a[href="'+site+'"]').waitFor();
        await page.getByText(phone,{exact:true}).waitFor();
      } else {
        await link.waitFor();
        assert.notEqual(await link.getAttribute('href'),editedSite);
        assert.equal(await page.getByText(editedPhone,{exact:true}).count(),0);
      }
      assert.equal(await page.getByText(privateEmail,{exact:true}).count(),0);
    }
    const open=async()=>{
      await page.getByRole('link',{name:'Modifica in amministrazione',exact:true}).click();
      await page.getByRole('button',{name:'Recapiti',exact:true}).click();
    };
    await checkDossier();
    if (expectOff) {
      await page.getByRole('link',{name:'Modifica in amministrazione',exact:true}).click();
      await page.getByRole('textbox',{name:'Descrizione',exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Recapiti',exact:true}).count(),0);
      assert.deepEqual(contactReads,[]);
      assert.deepEqual(mutations,[]);
      console.log('PASS '+target.kind+' '+width+'px gate OFF: no contacts tab, reads or writes.');
      await context.close();
      continue;
    }
    await open();
    await page.getByLabel('Sito ufficiale',{exact:true}).fill(editedSite);
    await page.getByLabel('Telefono pubblico',{exact:true}).fill(editedPhone);
    await page.getByRole('button',{name:'Descrizione',exact:true}).click();
    assert.equal(await page.getByRole('textbox',{name:'Descrizione',exact:true}).inputValue(),'Descrizione da preservare.');
    await page.getByRole('button',{name:'Recapiti',exact:true}).click();
    assert.equal(await page.getByLabel('Sito ufficiale',{exact:true}).inputValue(),editedSite);
    assert(await page.getByRole('button',{name:'Pubblica recapiti'}).isDisabled());
    await page.getByRole('button',{name:'Salva bozza',exact:true}).click();
    await page.getByText('Revisione salvata nel CMS.',{exact:true}).waitFor();
    assert.deepEqual(mutations,['draft']);
    assert(!state.published_revision_id);
    await page.getByRole('button',{name:'Pubblica recapiti'}).click();
    await page.getByRole('button',{name:'Conferma pubblicazione'}).click();
    await page.getByText('Recapiti pubblicati.',{exact:true}).waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
    await checkDossier(editedSite,editedPhone);
    await open();
    await page.getByRole('button',{name:'Ritira recapiti'}).click();
    await page.getByRole('button',{name:'Conferma ritiro'}).click();
    await page.getByText(/Recapiti ritirati/).waitFor();
    await checkDossier();
    assert.deepEqual(mutations,['draft','publish','withdraw']);
    console.log('PASS '+target.kind+' '+width+'px dossier → admin → save → publish → public dossier → withdraw → Atlas fallback.');
    await context.close();
  }
} finally { await browser.close(); }
