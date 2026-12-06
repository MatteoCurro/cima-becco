import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const origin='http://127.0.0.1:5497';
const style={version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#f2ede5'}}]};
const mobile=process.env.CB_PILOT_MOBILE==='true';
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const pack=resolve(process.env.CB_REGIONAL_PACK), marker='/trail-region-network-g0-dev/';
const hits=[],errors=[];
try{
  const page=await browser.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1440,height:900}});
  page.setDefaultTimeout(20000);
  page.on('pageerror',err=>errors.push(String(err)));
  await page.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.origin===origin){
      hits.push(url.pathname);
      if(!url.pathname.includes(marker))return r.continue();
      const f=url.pathname.split(marker)[1];
      assert(/^(?:manifest|network-\d+_\d+-[a-f0-9]{12})\.json$/.test(f));
      return r.fulfill({path:resolve(pack,f),contentType:'application/json'});
    }
    if(url.pathname.startsWith('/styles/'))return r.fulfill({json:style,headers:{'access-control-allow-origin':'*'}});
    return r.abort();
  });
  const regional=()=>hits.filter(p=>p.includes(marker));
  await page.goto(origin+'/?zona=1#routes',{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'CERCA IN UNA ZONA.'}).waitFor();
  await page.waitForFunction(()=>window.map?.getSource('routes')&&window.map.loaded()&&!window.map.isMoving());
  const label=page.getByLabel('Nell’area');
  const scope=page.getByRole('region',{name:'Ricerca territoriale'});
  const choose=async(coords,zoom,viaMap=false)=>{
    const point=await page.evaluate(({coords,zoom,viaMap})=>{
      const map=window.map;
      map.jumpTo({center:coords,zoom});
      if(!viaMap)return null;
      const canvas=map.getCanvas();
      canvas.scrollIntoView({block:'center'});
      const bounds=canvas.getBoundingClientRect(),p=map.project(coords);
      return {x:p.x+bounds.left,y:p.y+bounds.top};
    },{coords,zoom,viaMap});
    if(point){if(mobile)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y)}
    else await page.getByRole('button',{name:'Usa il centro della mappa'}).press('Enter');
  };
  assert.equal(regional().length,0);
  await choose([13.559,42.442],10,true);
  await scope.getByTestId('trail-search-radius').waitFor();
  assert.equal(regional().length,0);
  await label.selectOption('network');
  const resultRows=scope.getByRole('button',{name:/Mostra tratto: Tratto escursionistico/});
  await resultRows.first().waitFor();
  const wide=await scope.getByTestId('trail-search-radius').getAttribute('data-radius-metres');
  assert.deepEqual(regional().map(p=>p.split('/').at(-1)),['manifest.json','network-108_339-4299d011226f.json']);
  assert.equal(await scope.getByRole('link',{name:/Apri traccia|Apri scheda ferrata/}).count(),0);
  await resultRows.first().click();
  await page.waitForFunction(async()=> (await window.map.getSource('trail-area-pilot').getData()).features.some(f=>f.geometry.type==='MultiLineString'));
  await page.evaluate(()=>window.map.jumpTo({zoom:11}));
  await page.waitForFunction(r=>Number(document.querySelector('[data-radius-metres]')?.getAttribute('data-radius-metres'))<Number(r)*.6,wide);
  assert.equal(await page.evaluate(()=>window.map.getPaintProperty('trail-area-pilot-ring','circle-radius')),56);
  await resultRows.first().waitFor();
  const before=regional().length;
  await choose([13.788,41.809],10);
  await scope.getByText(/Copertura regionale parziale vicino al confine/).first().waitFor();
  assert(regional().slice(before).some(p=>p.includes('network-110_334-')));
  assert.equal(await scope.getByRole('link',{name:/Apri traccia|Apri scheda ferrata/}).count(),0);
  await label.selectOption('starts');
  await scope.getByText(/Nessuna partenza documentata in questo campione|Questa zona non è nel campione della ricerca/).first().waitFor();
  const beforeOutside=regional().length;
  await choose([12.49,41.89],11);
  await label.selectOption('network');
  await scope.getByText(/Questa zona non è nel campione|Nessuna traccia nel campione/).first().waitFor();
  assert.equal(regional().length,beforeOutside);
  assert.equal(hits.filter(p=>p.includes('/routes-tiles/')).length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),true);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({mobile,regionalRequests:regional().length,firstRadiusMetres:Number(wide),networkOnly:true,preview:true,boundary:true,outside:true}));
}finally{await browser.close()}
