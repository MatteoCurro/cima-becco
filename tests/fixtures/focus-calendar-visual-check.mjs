/** Local rehearsal only: a previously reviewed manifest, simulated date/weather, real remote terrain and satellite. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
const cli=promisify(execFile);
const origin=process.env.FOCUS_ORIGIN??'http://127.0.0.1:5488';
const calendar=JSON.parse(await readFile(process.env.FOCUS_REHEARSAL_PAYLOAD,'utf8'));
const output=process.env.FOCUS_EVIDENCE??'/tmp/cb-focus-evidence';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const tiles=new Map();
try {
 for(const [width,day,title] of [[390,3,'Siusi allo Sciliar'],[1440,1,'Rifugio Puez']]){
  if(process.env.FOCUS_WIDTH&&Number(process.env.FOCUS_WIDTH)!==width)continue;
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,reducedMotion:'reduce'});
  const reads={sat:0,dem:0,failedSat:0,failedDem:0},errors=[];
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(String(error)));
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,day,11)));
  await context.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin){
      if(u.pathname==='/data/home-focus-pilot-v2.json')return r.fulfill({json:calendar});
      if(u.pathname==='/src/components/AlpineAtlasMap.tsx'){
        const res=await r.fetch(), body=await res.text();
        return r.fulfill({response:res,body:body.replace(/mapRef\.current\s*=\s*map;/,m=>m+'window.__focusMap = map;')});
      }
      return r.continue();
    }
    const headers={'access-control-allow-origin':'*'};
    if(u.hostname==='tiles.openfreemap.org'&&u.pathname.startsWith('/styles/'))
      return r.fulfill({json:{version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#e5e9dd'}}]},headers});
    if(u.hostname==='api.open-meteo.com')
      return r.fulfill({headers,json:{current:{temperature_2m:4,weather_code:63,is_day:1,
        precipitation:2,snowfall:0,time:'2026-12-03T12:00'},daily:{sunrise:['2026-12-03T07:40'],sunset:['2026-12-03T16:30']}}});
    const dem=u.hostname==='s3.amazonaws.com'&&u.pathname.startsWith('/elevation-tiles-prod/terrarium/');
    const sat=u.hostname==='server.arcgisonline.com'&&u.pathname.includes('/World_Imagery/MapServer/tile/');
    if(!dem&&!sat)return r.abort();
    try{
      if(!tiles.has(u.href))tiles.set(u.href,cli('curl',['-fsSL','--max-time','10',u.href],{encoding:'buffer',maxBuffer:2e6}).then(x=>x.stdout));
      const body=await tiles.get(u.href);
      reads[dem?'dem':'sat']++;
      return r.fulfill({headers,body,contentType:dem?'image/png':'image/jpeg'});
    }catch{reads[dem?'failedDem':'failedSat']++;return r.abort();}
  });
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:30000});
  const options=page.getByLabel('Opzioni della mappa');
  await options.click();
  await page.getByRole('button',{name:'Vista satellitare',exact:true}).click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>{
    const map=window.__focusMap, status=document.querySelector('[data-focus-pixel-fit]')?.dataset.focusPixelFit;
    return map?.getTerrain()&&!map.isMoving()&&map.queryTerrainElevation(map.getCenter())>100&&
      status&&status!=='pending'&&document.querySelector('[data-home-atmosphere]')?.dataset.homeAtmosphere==='day:rain';
  },null,{timeout:35000});
  await page.waitForFunction(()=>window.__focusMap?.areTilesLoaded()&&!window.__focusMap?.isMoving(),null,{timeout:35000})
    .catch(()=>{throw Error('Satellite/DEM not settled: '+JSON.stringify(reads));});
  await options.blur();
  const observed=await page.evaluate(async ()=>{
    const m=window.__focusMap,c=m.getCanvas(), map=c.getBoundingClientRect();
    const weather=document.querySelector('#weatherChip').getBoundingClientRect();
    const photo=document.querySelector('.focusPhotoCard')?.getBoundingClientRect();
    const data=await m.getSource('cb-atlas-natural').getData();
    const route=await m.getSource('cb-atlas-nearby-routes').getData();
    const order=m.getLayersOrder();
    const covers=(r,p)=>r&&p.x+map.left+8>=r.left&&p.x+map.left-8<=r.right&&p.y+map.top+8>=r.top&&p.y+map.top-8<=r.bottom;
    return {mapHeight:c.clientHeight, weatherFromMap:Math.round(weather.top-map.bottom),
      atmosphere:order.indexOf('cbv1-home-satellite-atmosphere'),
      pins:order.indexOf('cb-atlas-natural-pins'), routeLine:order.indexOf('cb-atlas-nearby-route-line'),
      nPins:data.features.length, routes:route.features.map(f=>f.geometry.coordinates.length),
      hidden:data.features.filter(f=>{const p=m.project(f.geometry.coordinates);return covers(weather,p)||covers(photo,p)}).length,
      labels:m.getLayoutProperty('cb-satellite-places','visibility'),
      geomFit:document.querySelector('[data-focus-pixel-fit]').dataset.focusPixelFit};
  });
  assert.equal(observed.hidden,0);
  assert.ok(observed.atmosphere>=0&&observed.atmosphere<observed.routeLine&&observed.atmosphere<observed.pins);
  assert.equal(observed.labels,'none');
  assert.equal(observed.nPins,width===390?5:6);
  assert.deepEqual(observed.routes,width===390?[14,60]:[]);
  assert.ok(observed.weatherFromMap>=0);
  assert.ok(observed.mapHeight>=(width===390?540:790),'canvas unexpectedly short: '+JSON.stringify(observed));
  assert.ok(reads.sat>0&&reads.dem>0,'real tiles missing: '+JSON.stringify(reads));
  await page.screenshot({path:join(output,'focus-'+width+'-sat.png'),fullPage:true});
  await options.click();
  await page.getByRole('button',{name:'Carta topografica con sentieri e isoipse',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-home-atmosphere]')?.dataset.homeAtmosphere==='off');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({width,title,...observed,realTiles:reads,topoAtmosphere:'off'}));
  await context.close();
 }
} finally { await browser.close(); }
