// Vite :5505, synthetic Supabase URL http://fixture.localhost:5412. No live credentials.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5505', api='http://fixture.localhost:5412';
const id='00000000-0000-4000-8000-0000000000a1';
const user={id,email:'editorial@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',
  created_at:'2026-01-01T00:00:00Z',app_metadata:{providers:['email']},user_metadata:{username:'tester'}};
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
async function open(width,mode){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const reads=[],writes=[];
  let profile={username:'tester',avatar_path:null};
  let authUser=user;
  if(mode!=='anon')await c.addInitScript(user=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
    access_token:'synthetic-account-fixture',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user
  })),user);
  await c.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()), method=req.method();
    if(url.origin===origin)return method==='GET'?r.continue():url.pathname==='/api/moderate'?r.fulfill({json:{flagged:false}}):r.abort();
    if(url.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS','access-control-allow-headers':'*'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const endpoint=url.pathname.split('/').pop();
    if(endpoint==='user'){
      if(method==='PUT')authUser={...authUser,user_metadata:{...authUser.user_metadata,...req.postDataJSON().data}};
      assert(['GET','PUT'].includes(method));
      return reply(200,authUser);
    }
    if(endpoint==='profiles'){
      assert.equal(url.searchParams.get('id'),'eq.'+id);
      if(method==='GET')return reply(200,profile);
      assert.equal(method,'PATCH');
      profile={...profile,...req.postDataJSON()};
      writes.push(req.postDataJSON());
      return r.fulfill({status:204,headers});
    }
    if(endpoint==='cima_public_profiles')return reply(200,{bio:'',is_public:true,show_saved_routes:false});
    if(url.pathname.startsWith('/storage/v1/object/avatars/')){
      assert.equal(method,'POST');
      assert(url.pathname.includes('/avatars/'+id+'/'));
      assert(req.headers()['content-type']==='image/jpeg'||(req.headers()['content-type'].startsWith('multipart/form-data;')&&req.postDataBuffer().includes(Buffer.from('Content-Type: image/jpeg'))));
      writes.push({photoUpload:true});
      return reply(200,{Key:url.pathname});
    }
    if(url.pathname.startsWith('/storage/v1/object/public/avatars/'))
      return r.fulfill({status:200,headers,contentType:'image/png',body:png});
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
    const {c,page,writes}=await open(width,'confirmed');
    await page.goto(origin+'/#account');
    await page.getByRole('heading',{name:'@tester'}).waitFor();
    await page.getByRole('link',{name:'Impostazioni del profilo'}).click();
    await page.getByRole('heading',{name:'Impostazioni del profilo'}).waitFor();
    await page.getByRole('heading',{name:'Visibilità del profilo'}).waitFor();
    const nick=page.getByRole('textbox',{name:'Nickname'});
    const save=page.getByRole('button',{name:'Salva nickname'});
    assert(await save.isDisabled());
    await nick.fill('tentativo');
    await page.getByRole('link',{name:'Accesso',exact:true}).click();
    await page.getByRole('link',{name:'Profilo',exact:true}).click();
    assert.equal(await nick.inputValue(),'tentativo');
    await page.getByRole('button',{name:'Annulla',exact:true}).click();
    assert.equal(await nick.inputValue(),'tester');
    assert(!await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth));
    if(process.env.CB_PROFILE_SHOTS)await page.screenshot({path:process.env.CB_PROFILE_SHOTS+'/impostazioni-'+width+'.png',fullPage:true});
    await nick.fill('becco-di-prova');
    await save.click();
    await page.getByRole('heading',{name:'@becco-di-prova'}).waitFor();
    assert.deepEqual(writes[0],{username:'becco-di-prova'});
    const photo=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
      canvas.getContext('2d').fillRect(0,0,2,2);
      return canvas.toDataURL('image/png').split(',')[1]});
    const chooser=page.waitForEvent('filechooser');
    await page.getByRole('button',{name:'Carica foto'}).click();
    await (await chooser).setFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(photo,'base64')});
    await page.getByText('Foto del profilo aggiornata.').waitFor();
    assert.deepEqual(writes[1],{photoUpload:true});
    assert(writes[2].avatar_path.startsWith(id+'/'));
    await page.getByRole('link',{name:'Dati',exact:true}).click();
    assert(await page.getByRole('button',{name:'Scarica i tuoi salvati'}).isDisabled());
    await page.getByRole('link',{name:'Accesso',exact:true}).click();
    await page.getByRole('button',{name:'Esci da questo dispositivo'}).waitFor();
    await page.getByRole('button',{name:'Elimina account…'}).click();
    const dialog=page.getByRole('dialog',{name:'Delete your account?'});
    await dialog.waitFor();
    assert(await dialog.getByRole('button',{name:'Delete account',exact:true}).isDisabled());
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.getByRole('link',{name:'Torna al diario'}).click();
    await page.getByRole('heading',{name:'@becco-di-prova'}).waitFor();
    await page.getByRole('heading',{name:'Il tuo diario'}).waitFor();
    assert.equal(writes.length,3,'no delete, logout or visibility writes');
    await c.close();
  }
  console.log('PASS 390/1440: diary → settings → mock nickname/avatar saves → access/data → deletion guard → diary.');
}finally{await browser.close();}
