import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root=process.cwd();
const env=process.env.FOCUS_NODE_MODULES;
const browserPath=process.env.FOCUS_CHROMIUM;
assert(env && browserPath,'Set FOCUS_NODE_MODULES and FOCUS_CHROMIUM to existing local dependencies');
const require=createRequire(path.join(env,'../package.json'));
const {chromium}=require('playwright');
const mod=path.join(env,'maplibre-gl','dist');
const mapPackage=JSON.parse(await readFile(path.join(env,'maplibre-gl','package.json'),'utf8'));
const {focusGeographicFrame}=await import(pathToFileURL(path.join(root,'src/map/focusGeographicFrame.ts')));
const {atlasCameraFrame}=await import(pathToFileURL(path.join(root,'src/map/atlasCamera.ts')));
const published=JSON.parse(await readFile(path.join(root,'public/data/routes.json'),'utf8')).routes;
const calendar=JSON.parse(await readFile(path.join(root,'docs/data/home-territories-v2-pilot-calendar-20261204.json'),'utf8'));
const scenes=['territory-v2-3b7732e0c2ad5286','territory-v2-02fa4200a5239042'].map(id=>{
 const scene=calendar.days.find(x=>x.scene.id===id).scene;
 const points=scene.entities.filter(e=>e.kind!=='route').map(e=>e.point);
 const lines=scene.entities.filter(e=>e.kind==='route').map(e=>{
  const coordinates=published.find(r=>r.slug===e.geometryRef.slug)?.coordinates;
  assert.equal(coordinates?.length,e.geometryVertices);
  assert.equal(createHash('sha256').update(JSON.stringify(coordinates)).digest('hex'),e.geometrySha256);
  return {coordinates};
 });
 const old=atlasCameraFrame({places:[],kind:'borgo',naturalPoints:points.map(([lng,lat])=>({lng,lat})),routes:lines,naturalSourceLines:[],naturalPolygons:[],fitNaturalSourceLines:false,fitNaturalPoints:true,maxFitNaturalZoom:13,initialPointZoom:11.5});
 const next=focusGeographicFrame({points,lines,fallbackCenter:scene.point});
 assert.equal(old.type,'bounds');assert.equal(next.type,'bounds');
 return {title:scene.title,points,lines,stock:old.bounds,focus:next.bounds,padding:old.padding,maxZoom:old.maxZoom};
});

const localHtml=`<!DOCTYPE html><html lang="it"><meta charset="utf-8"><title>Fit locale</title>
<link rel="stylesheet" href="/assets/maplibre-gl.css"><style>html,body,#map{margin:0;width:100%;height:100%;overflow:hidden}</style>
<div id="map"></div><script type="module">
import * as lib from '/assets/maplibre-gl.mjs';
window.MapLibreFocus=lib.Map ?? lib.default?.Map;
</script></html>`;
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(localHtml);return;}
 const file=url.pathname.match(/^\/assets\/(maplibre-gl(?:-shared|-worker)?\.(?:mjs|css))$/)?.[1];
 if(!file){res.writeHead(404);res.end();return;}
 try{const data=await readFile(path.join(mod,file));
   res.writeHead(200,{'content-type':file.endsWith('.mjs')?'application/javascript':'text/css'});res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:browserPath, headless:true,
   args:['--no-sandbox','--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({deviceScaleFactor:1,serviceWorkers:'block'});
 await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 for(const [width,height] of [[390,844],[1440,900],[2048,1152]]){
  const page=await context.newPage();
  const faults=[];page.on('pageerror',err=>faults.push(err.message));
  await page.setViewportSize({width,height});
  await page.goto(origin,{waitUntil:'load'});
  await page.waitForFunction(()=>typeof window.MapLibreFocus==='function',undefined,{timeout:10000});
  const result=await page.evaluate(async (scenes)=>{
    const map=new window.MapLibreFocus({container:'map',style:{version:8,sources:{},layers:[
      {id:'test-background',type:'background',paint:{'background-color':'#26262b'}}
    ]},center:[11.5,46.6],zoom:8,pitch:0,bearing:0,interactive:false,attributionControl:false});
    try {
      await new Promise((resolve,reject)=>{
        if(map.loaded()){resolve();return;}
        const timeout=setTimeout(()=>reject(new Error('MapLibre load did not complete locally')),12000);
        const done=(error)=>{clearTimeout(timeout);error?reject(error):resolve();};
        map.once('load',()=>done());map.once('error',event=>done(event.error??new Error('MapLibre error')));
      });
      const {width,height}=map.getCanvas().getBoundingClientRect();
      if(!width||!height)throw new Error('Empty MapLibre canvas');
      const ctx=map.getCanvas().getContext('webgl2');
      if(!ctx || ctx.isContextLost())throw new Error('No live MapLibre WebGL2 context');
      const counts=[];
      for(const scene of scenes){
        const full=scene.lines.flatMap(l=>l.coordinates);
        // Additional edge samples are diagnostic, not invented catalog vertices.
        const between=scene.lines.flatMap(({coordinates})=>coordinates.slice(1).map((p,i)=>[
          (p[0]+coordinates[i][0])/2,(p[1]+coordinates[i][1])/2]));
        for(const candidate of ['stock','focus']){
          for(const [mode,startPitch,poses] of [
            ['flat',0,[[0,0]]],
            ['home-arithmetic',42,[[42,0],[51.5,8],[61,16]]],
            ['reduced-motion',61,[[61,0]]],
          ]){
            map.jumpTo({pitch:startPitch,bearing:0,center:[11.5,46.6],zoom:8,padding:0});
            map.fitBounds(scene[candidate],{padding:scene.padding,maxZoom:scene.maxZoom,duration:0});
            for(const [pitch,bearing] of poses){
              map.jumpTo({pitch,bearing});
              const measure=(rows,radius)=>{
                let canvas=0,safe=0,min=null;
                for(const p of rows){
                  const {x,y}=map.project([p[0],p[1]]);
                  const offset=Math.min(x,y,width-x,height-y)-radius;
                  if(offset>=0)canvas++;
                  if(offset>=scene.padding)safe++;
                  min=min===null?offset:Math.min(min,offset);
                }
                return {canvas,safe,total:rows.length,min:min===null?null:Math.round(min*10)/10};
              };
              counts.push({scene:scene.title,candidate,mode,pitch,bearing,zoom:Number(map.getZoom().toFixed(3)),
                point:measure(scene.points,12),route:measure(full,2),midpoints:measure(between,2)});
            }
          }
        }
      }
      return {counts,width,height,webgl:!ctx.isContextLost()};
    } finally {map.remove();}
  },scenes);
  assert.deepEqual(faults,[]);
  assert.equal(result.webgl,true);
  for(const sample of result.counts.filter(x=>x.candidate==='focus')){
    for(const key of ['point','route','midpoints']) assert.equal(sample[key].safe,sample[key].total,
      `${width} × ${height} / ${sample.scene} / ${sample.mode}/${sample.pitch}: ${key} outside the probe inset`);
  }
  console.log(JSON.stringify({version:mapPackage.version,...result}));
  await page.close();
 }
} finally {
 await browser?.close();
 await new Promise(ok=>server.close(ok));
}
