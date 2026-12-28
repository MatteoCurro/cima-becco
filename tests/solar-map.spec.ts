import {expect,test} from '@playwright/test';
const demWebp=Buffer.from('UklGRiQAAABXRUJQVlA4TBgAAAAv/8A/AAdQ9A5G/wMAivT/P0X0P/W//wA=','base64');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAACvklEQVR4nO3TMQEAIAzAMMA6ZpGBjB1NFPTpvm9B1pkOgEkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDEDaB9bHA2ulGIymAAAAAElFTkSuQmCC','base64');
test('la mappa ibrida mostra e rimuove le ombre calcolate su mobile',async({page})=>{
 test.setTimeout(90000);
 await page.setViewportSize({width:390,height:844});
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));let demRequests=0;
 await page.route('https://tiles.mapterhorn.com/**',route=>{demRequests++;return route.fulfill({status:200,body:demWebp,contentType:'image/webp',headers:{'access-control-allow-origin':'*'}});});
 for(const url of ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**','https://tile.openmaps.fr/**','https://server.arcgisonline.com/**'])
  await page.route(url,route=>route.fulfill({status:200,body:png,contentType:'image/png',headers:{'access-control-allow-origin':'*'}}));
 await page.goto('/tests/fixtures/solar-map.html');
 try{await page.waitForFunction(()=>Boolean((window as unknown as {mapReady:boolean}).mapReady),null,{timeout:12000});}catch{throw Error('Mappa non inizializzata: '+JSON.stringify(errors));}
 await expect.poll(()=>demRequests,{timeout:20000}).toBeGreaterThan(0);
 await page.waitForFunction(()=>{const m=(window as unknown as {testMap:{isSourceLoaded:(id:string)=>boolean}}).testMap;return m.isSourceLoaded('cb-hybrid-tiles');},null,{timeout:30000});
 await page.getByRole('button',{name:'Sole e ombra'}).click();
 await page.getByLabel('Data del sole').fill('2026-06-21');
 await page.getByLabel('Ora del sole').evaluate((node:HTMLInputElement)=>{node.value='720';node.dispatchEvent(new Event('input',{bubbles:true}));});
 await expect(page.locator('.cb-solar-panel p[role=status]')).toContainText('raggio 6 km',{timeout:45000});
 const state=await page.evaluate(()=>{const w=window as unknown as {testMap:{getLayer:(id:string)=>unknown;getLayoutProperty:(id:string,name:string)=>unknown};checkTerrain:()=>boolean};return {layer:!!w.testMap.getLayer('cb-solar-shadow'),hybrid:w.testMap.getLayoutProperty('cb-hybrid-base','visibility'),terrain:w.checkTerrain()};});
 expect(state).toEqual({layer:true,hybrid:'visible',terrain:true});
 const base=await page.evaluate(()=>{const w=window as unknown as {testMap:{getStyle:()=>{layers:{id:string}[]};getLayoutProperty:(id:string,n:string)=>unknown;getPaintProperty:(id:string,n:string)=>unknown};setBase:(mode:string)=>void};const m=w.testMap;const order=m.getStyle().layers.map(l=>l.id);const hybrid={topo:m.getLayoutProperty('cb-topographic-base','visibility'),opacity:m.getPaintProperty('cb-topographic-base','raster-opacity'),above:order.indexOf('cb-topographic-base')>order.indexOf('cb-hybrid-base')};w.setBase('satellite');return {hybrid,sat:m.getLayoutProperty('cb-satellite-base','visibility'),hybridOff:m.getLayoutProperty('cb-hybrid-base','visibility'),topoOff:m.getLayoutProperty('cb-topographic-base','visibility')};});
 expect(base).toEqual({hybrid:{topo:'visible',opacity:0.34,above:true},sat:'visible',hybridOff:'none',topoOff:'none'});
 expect(await page.getByRole('button',{name:'Anima'}).count()).toBe(0);
 await page.getByRole('button',{name:'Sole e ombra'}).click();
 expect(await page.evaluate(()=>!!(window as unknown as {testMap:{getSource:(id:string)=>unknown}}).testMap.getSource('cb-solar-shadow-source'))).toBe(true);
 await page.getByRole('button',{name:'Sole e ombra'}).click();
 await page.getByRole('button',{name:'Disattiva',exact:true}).click();
 expect(await page.evaluate(()=>!(window as unknown as {testMap:{getSource:(id:string)=>unknown}}).testMap.getSource('cb-solar-shadow-source'))).toBe(true);
 expect(errors).toEqual([]);
});
