// Vite :5489, no host services; use a generated V1 feed and an offline base style.
// Observe only the actual MapLibre instance to choose a pixel, then click the canvas.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:5489';
const dist=process.env.FOCUS_BUILT_V1_DIR;
assert(dist,'Provide a directory containing the existing V1 build and its canonical dossiers');
const feed=JSON.parse(await readFile(resolve(dist,'data/home-editorial-v1.json'),'utf8'));
const scene=feed.territories.find(x=>x.refuge?.href?.startsWith('/rifugi/'));
assert(scene);
const refuge=scene.refuge,href=refuge.href;
const raw=await readFile(resolve(dist,'.'+href,'index.html'),'utf8');
assert(raw.includes('https://www.cimabecco.it'+href),'The selected dossier must have its exact canonical URL');
const browser=await chromium.launch({executablePath:process.env.FOCUS_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  for(const width of (process.env.FOCUS_FIXTURE_WIDTHS??'390,1440').split(',').map(Number)){
    const c=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
    await c.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url());
      if(url.origin===origin){
        if(url.pathname.endsWith('/home-editorial-v1.json'))return r.fulfill({json:{...feed,territories:[scene]}});
        if(url.pathname==='/src/components/AlpineAtlasMap.tsx'){
          const response=await r.fetch(),body=await response.text();
          const anchor=/mapRef\.current\s*=\s*map;/;
          assert(anchor.test(body),'Cannot observe the renderer at its normal point of creation');
          return r.fulfill({response,body:body.replace(anchor,m=>m+'window.__focusMap = map;')});
        }
        // Navigations to the verified prebuilt dossier are served by Vite; don't fake HTTP 200 here.
        return req.method()==='GET'?r.continue():r.abort();
      }
      if(url.hostname==='tiles.openfreemap.org'&&url.pathname.startsWith('/styles/'))
        return r.fulfill({json:{version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#e5e9dd'}}]},
          headers:{'access-control-allow-origin':'*'}});
      return r.abort();
    });
    const page=await c.newPage();page.setDefaultTimeout(13000);
    await page.goto(origin+'/');
    await page.getByRole('heading',{name:scene.title,exact:true}).waitFor();
    const canvas=page.locator('.cbv1-home-map .maplibregl-canvas');
    await canvas.scrollIntoViewIfNeeded();
    const xy=await page.waitForFunction(({lng,lat,slug})=>{
      const map=window.__focusMap;
      if(!map?.getLayer('cb-atlas-natural-pins')||map.isMoving())return false;
      const p=map.project([lng,lat]);
      const features=map.queryRenderedFeatures([p.x,p.y],{layers:['cb-atlas-natural-pins']});
      return features.some(f=>f.properties.slug==='refuge:'+slug)?[p.x,p.y]:false;
    },{lng:refuge.lng,lat:refuge.lat,slug:refuge.slug}).then(x=>x.jsonValue());
    await canvas.click({position:{x:xy[0],y:xy[1]}});
    const popup=page.locator('.maplibregl-popup .cbv1-map-preview');
    await popup.getByText(refuge.name,{exact:true}).waitFor();
    const link=popup.getByRole('link',{name:/Apri scheda documentata/});
    assert.equal(await link.getAttribute('href'),href);
    await link.click();
    assert.equal(new URL(page.url()).pathname,href);
    await page.getByRole('heading',{name:refuge.name,exact:true}).first().waitFor();
    console.log(`PASS ${width}px: V1 home → rendered refuge pin → actual popup → canonical dossier ${href}`);
    if(process.env.FOCUS_TEST_TRACK==='true'){
      const route=scene.route;
      await page.goto(origin+'/');
      await page.getByRole('heading',{name:scene.title,exact:true}).waitFor();
      await canvas.scrollIntoViewIfNeeded();
      const p=await page.waitForFunction(slug=>{
        const map=window.__focusMap,layer='cb-atlas-nearby-route-line';
        if(!map?.getLayer(layer)||map.isMoving())return false;
        const bounds=map.getCanvas().getBoundingClientRect();
        for(const f of map.queryRenderedFeatures({layers:[layer]})){
          if(f.properties?.slug!==slug||f.geometry.type!=='LineString')continue;
          const coordinates=f.geometry.coordinates;
          for(let i=1;i<coordinates.length;i++){
            const start=map.project(coordinates[i-1]),end=map.project(coordinates[i]);
            const x=(start.x+end.x)/2,y=(start.y+end.y)/2;
            if(x<24||y<24||x>bounds.width-24||y>bounds.height-24)continue;
            if(document.elementFromPoint(bounds.left+x,bounds.top+y)!==map.getCanvas())continue;
            if(map.queryRenderedFeatures([[x-12,y-12],[x+12,y+12]],{layers:['cb-atlas-natural-pins']}).length)continue;
            if(map.queryRenderedFeatures([x,y],{layers:[layer]}).some(f=>f.properties.slug===slug))return [x,y];
          }
        }
        return false;
      },route.slug).then(x=>x.jsonValue());
      await canvas.click({position:{x:p[0],y:p[1]}});
      const trail=popup.getByRole('link',{name:/Apri il percorso/});
      assert.equal(await trail.getAttribute('href'),route.href);
      await trail.click();
      assert.equal(new URL(page.url()).pathname,route.href);
      console.log(`PASS ${width}px: documented track → actual popup → canonical route ${route.href}`);
    }
    await c.close();
  }
}finally{await browser.close();}
