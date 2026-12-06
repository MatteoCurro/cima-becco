import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5497';
const style={version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#f2ede5'}}]};
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors=[]; let page; const hits=[];
try {
  page=await browser.newPage({viewport:{width:1440,height:900}});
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
    const p=window.map.project([12.1357,46.5405]);
    const b=window.map.getCanvas().getBoundingClientRect();
    return {x:p.x+b.left,y:p.y+b.top};
  });
  await page.mouse.click(target.x,target.y);
  await page.getByText(/tracce che passano nell’area/).waitFor();
  await page.getByRole('link',{name:'Apri traccia'}).first().waitFor();
  const routes=await page.getByRole('link',{name:'Apri traccia'}).count();
  assert(routes>0);
  const prior=await page.evaluate(async()=>{
    const map=window.map,shape=(await map.getSource('trail-area-pilot').getData()).features[0].geometry.coordinates[0];
    const px=Math.abs(map.project(shape[16]).x-map.project(shape[48]).x);
    return {shape,px};
  });
  const count=hits.filter(p=>p.includes('/trail-search-pilot-v1/')).length;
  await page.evaluate(()=>window.map.jumpTo({zoom:11}));
  const after=await page.evaluate(async()=>{
    const map=window.map,shape=(await map.getSource('trail-area-pilot').getData()).features[0].geometry.coordinates[0];
    const px=Math.abs(map.project(shape[16]).x-map.project(shape[48]).x);
    return {shape,px};
  });
  assert.equal(JSON.stringify(prior.shape),JSON.stringify(after.shape));
  assert(after.px>prior.px*1.95);
  assert.equal(hits.filter(p=>p.includes('/trail-search-pilot-v1/')).length,count);
  assert.equal(hits.filter(p=>p.includes('/routes-tiles/')).length,0);
  console.log('PASS browser: map starts empty; click Cortina finds '+routes+' visible links; '+count+' bounded asset requests; zoom scales only pixels; no legacy tiles.');
} catch(e){ console.log(errors); throw e; }
finally {await browser.close();}
