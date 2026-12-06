import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5497';
const style={version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#f2ede5'}}]};
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const mobile=process.env.CB_PILOT_MOBILE==='true';
const errors=[]; let page; const hits=[];
try {
  page=await browser.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1440,height:900}});
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.origin===origin){hits.push(url.pathname);return r.continue();}
    if(url.pathname.startsWith('/styles/'))return r.fulfill({json:style,headers:{'access-control-allow-origin':'*'}});
    return r.abort();
  });
  await page.goto(origin+'/?zona=1#routes');
  await page.getByRole('heading',{name:'CERCA IN UNA ZONA.'}).waitFor();
  await page.waitForFunction(()=>window.map?.getSource('routes'));
  assert.equal(hits.filter(p=>p.includes('/trail-search-pilot-v1/')).length,0);
  assert.equal(hits.filter(p=>p.includes('/routes-tiles/')).length,0);
  const target=await page.evaluate(async()=>{
    window.map.jumpTo({center:[12.1357,46.5405],zoom:10});
    if(window.innerWidth<500)window.map.getCanvas().scrollIntoView({block:'center'});
    const p=window.map.project([12.1357,46.5405]);
    const b=window.map.getCanvas().getBoundingClientRect();
    return {x:p.x+b.left,y:p.y+b.top};
  });
  if(mobile)await page.touchscreen.tap(target.x,target.y);
  else await page.mouse.click(target.x,target.y);
  await page.getByText(/tracce che passano nell’area/).waitFor();
  await page.getByRole('link',{name:'Apri traccia'}).first().waitFor();
  const routes=await page.getByRole('link',{name:'Apri traccia'}).count();
  assert(routes>0);
  const prior=await page.evaluate(async()=>{
    const map=window.map,point=(await map.getSource('trail-area-pilot').getData()).features[0].geometry.coordinates;
    return {point,pixels:map.getPaintProperty('trail-area-pilot-ring','circle-radius'),
      metres:Number(document.querySelector('[data-radius-metres]')?.getAttribute('data-radius-metres'))};
  });
  assert.equal(prior.pixels,56);
  assert(prior.metres>1500);
  const oldHits=hits.filter(p=>p.includes('/trail-search-pilot-v1/')).length;
  await page.evaluate(()=>window.map.jumpTo({zoom:11}));
  await page.waitForFunction(old=>Number(document.querySelector('[data-radius-metres]')?.getAttribute('data-radius-metres'))<old*.6,prior.metres);
  await page.getByRole('link',{name:'Apri traccia'}).first().waitFor();
  const after=await page.evaluate(async()=>{
    const map=window.map,point=(await map.getSource('trail-area-pilot').getData()).features[0].geometry.coordinates;
    return {point,pixels:map.getPaintProperty('trail-area-pilot-ring','circle-radius'),
      metres:Number(document.querySelector('[data-radius-metres]')?.getAttribute('data-radius-metres'))};
  });
  assert.deepEqual(prior.point,after.point);
  assert.equal(prior.pixels,after.pixels);
  assert(Math.abs(after.metres/prior.metres-.5)<.004);
  assert(hits.filter(p=>p.includes('/trail-search-pilot-v1/')).length>oldHits);
  assert.equal(hits.filter(p=>p.includes('/routes-tiles/')).length,0);
  const hitsBeforePan=hits.length;
  await page.evaluate(()=>window.map.panBy([100,0],{duration:0}));
  await page.waitForTimeout(170);
  assert(!hits.slice(hitsBeforePan).some(p=>p.includes('/trail-search-pilot-v1/')));
  const centerAction=page.getByRole('button',{name:'Usa il centro della mappa'});
  await centerAction.focus();
  await centerAction.press('Enter');
  await page.getByRole('link',{name:'Apri traccia'}).first().waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
  const beforeLowZoom=hits.length;
  await page.evaluate(()=>window.map.jumpTo({zoom:8}));
  await page.getByText('Avvicina lo zoom per scegliere un’area più piccola.',{exact:true}).first().waitFor();
  assert(!hits.slice(beforeLowZoom).some(p=>p.includes('/trail-search-pilot-v1/')));
  // At z10 this point includes Lagazuoi; at z11 the same center excludes it.
  await page.evaluate(()=>window.map.jumpTo({center:[12.035,46.527734],zoom:10}));
  await page.getByLabel('Nell’area').selectOption('starts');
  await centerAction.press('Enter');
  const stage=page.getByRole('link',{name:/SI B04.*Rifugio Lagazuoi/});
  await stage.waitFor();
  assert.equal(await stage.getAttribute('href'),'/trekking/sentiero-italia/tappa-si-b04/');
  assert.equal(await page.getByRole('link',{name:'Apri traccia'}).count(),0);
  await page.getByLabel('Tipo di traccia').selectOption('ferrata');
  await stage.waitFor({state:'hidden'});
  await page.getByLabel('Tipo di traccia').selectOption('trail');
  await stage.waitFor();
  await page.evaluate(()=>window.map.jumpTo({zoom:11}));
  await page.getByText('Nessuna partenza documentata in questo campione. La copertura non è completa.',{exact:true}).first().waitFor();
  await stage.waitFor({state:'hidden'});
  await page.evaluate(()=>window.map.jumpTo({center:[12.008133,46.527734]}));
  await centerAction.press('Enter');
  await stage.waitFor();
  await stage.click();
  await page.waitForURL('**/trekking/sentiero-italia/tappa-si-b04/');
  await page.getByRole('heading',{name:/Rifugio Lagazuoi/}).first().waitFor();
  assert.equal(hits.filter(p=>p.includes('/routes-tiles/')).length,0);
  console.log('PASS Partono qui: tappa Lagazuoi trovata, esclusa come ferrata e fuori raggio dopo zoom, poi aperta al permalink.');
  console.log('PASS '+(mobile?'390px touch':'1440px')+': radius '+prior.pixels+' CSS pixels fixed, '+Math.round(prior.metres)+'m → '+Math.round(after.metres)+'m on zoom; no legacy tiles.');
} catch(e){ console.log(errors); throw e; }
finally {await browser.close();}
