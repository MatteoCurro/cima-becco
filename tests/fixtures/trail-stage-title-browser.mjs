import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin='http://127.0.0.1:5498';
const stagePath='/trekking/sentiero-italia/tappa-si-p11/';
const trackPath='/data/trekking-tracks/sentiero-italia/tappa-si-p11.json';
const on=process.env.CB_EXPECT_TITLE_PILOT==='true';
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const style={version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#f2ede5'}}]};
try {
  const page=await browser.newPage({viewport:{width:390,height:900},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const requests=[],errors=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin){requests.push(u.pathname);return r.continue();}
    if(u.pathname.startsWith('/styles/'))return r.fulfill({json:style,headers:{'access-control-allow-origin':'*'}});
    return r.abort();
  });
  await page.goto(origin+'/#atlante/trekking');
  const search=page.locator('#cbv1-trek-search');
  const hit=page.locator('[data-trail-title-result]');
  const names=['P11','Pietracamela','Duca degli Abruzzi'];
  const b04Path='/trekking/sentiero-italia/tappa-si-b04/';
  const b04Track='/data/trekking-tracks/sentiero-italia/tappa-si-b04.json';
  const cases=[
    {path:stagePath,code:'P11',names,head:/Pietracamela/,suggestion:'Da Rifugio Duca degli Abruzzi a Pietracamela'},
    {path:b04Path,code:'B04',names:['B04','Rifugio Lagazuoi','Albergo Rifugio Ospitale'],head:/Ospitale/,suggestion:'Da Rifugio Lagazuoi a Rifugio Ospitale'},
  ];
  if(on){
    for(const entry of cases){
      for(const q of entry.names){
        await search.fill(q);
        await hit.waitFor();
        assert.equal(await hit.getAttribute('href'),entry.path);
        assert.ok((await hit.innerText()).includes(entry.code));
      }
      const oldName=(await hit.innerText()).replace(/ · [^·]+$/u,'');
      await search.fill(oldName);
      await hit.waitFor();
      assert.equal(await hit.getAttribute('href'),entry.path);
    }
    for(const q of ['P110','B040','rifugio']){
      await search.fill(q);
      await hit.waitFor({state:'detached'});
    }
  } else {
    for(const entry of cases){
      for(const q of [entry.code,...entry.names]){
        await search.fill(q);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(await hit.count(),0,'Released OFF build exposes a dedicated search result: '+q);
      }
    }
  }
  assert(!requests.includes(trackPath)&&!requests.includes(b04Track),'GPX fetched before opening a stage.');
  for(const entry of cases){
    if(on){
      await search.fill(entry.code);
      await hit.waitFor();
      await hit.click();
      assert.equal(new URL(page.url()).pathname,entry.path);
    } else await page.goto(origin+entry.path);
    await page.getByRole('heading',{name:entry.head,level:1}).first().waitFor();
    const proposal=page.locator('[data-trail-title-pilot]');
    if(on){
      await proposal.waitFor();
      assert.equal(await proposal.innerText(),'Titolo suggerito: '+entry.suggestion);
    } else assert.equal(await proposal.count(),0);
    if(on)await page.goto(origin+'/#atlante/trekking');
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({on,paths:cases.map(x=>x.path),oldHeadingsPreserved:true}));
} finally { await browser.close(); }
