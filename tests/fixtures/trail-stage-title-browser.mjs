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
  if(on){
    for(const q of names){
      await search.fill(q);
      await hit.waitFor();
      assert.equal(await hit.getAttribute('href'),stagePath);
      assert.match(await hit.innerText(),/P11/i);
    }
    const oldName=(await hit.innerText()).replace(/ · [^·]+$/u,'');
    assert(oldName.length>3);
    await search.fill(oldName);
    await hit.waitFor();
    assert.equal(await hit.getAttribute('href'),stagePath);
    await search.fill('P110');
    await hit.waitFor({state:'detached'});
    await search.fill('P11');
    await hit.waitFor();
    assert(!requests.includes(trackPath),'The search index fetched GPX without opening the sheet.');
    await hit.click();
    assert.equal(new URL(page.url()).pathname,stagePath);
  } else {
    await search.fill('P11');
    await page.getByText('Nessun trekking risponde ai filtri selezionati.').waitFor();
    assert.equal(await hit.count(),0);
    await page.goto(origin+stagePath);
  }
  await page.getByRole('heading',{name:/Pietracamela/,level:1}).first().waitFor();
  const proposal=page.locator('[data-trail-title-pilot]');
  if(on){
    await proposal.waitFor();
    assert.equal(await proposal.innerText(),'Titolo suggerito: Da Rifugio Duca degli Abruzzi a Pietracamela');
  } else assert.equal(await proposal.count(),0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({on,href:stagePath,queries:on?names:[],oldHeadingPreserved:true}));
} finally { await browser.close(); }
