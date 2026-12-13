import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

// A small deterministic Terrarium slope; remote-provider QA is separate.
// Inspect the actual MapLibre DEM queries, not just its installed source id.
function demTile():Buffer {
  const part=(name:string,body:Buffer)=>{
    const data=Buffer.concat([Buffer.from(name),body]);
    const length=Buffer.alloc(4),crc=Buffer.alloc(4);
    length.writeUInt32BE(body.length);crc.writeUInt32BE(crc32(data));
    return Buffer.concat([length,data,crc]);
  };
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(256,0);ihdr.writeUInt32BE(256,4);ihdr[8]=8;ihdr[9]=2;
  const pixels=Buffer.alloc(256*769);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const i=y*769+1+x*3,metres=32768+950+x*3+y*2;
    pixels[i]=metres>>8;pixels[i+1]=metres&255;
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),part('IHDR',ihdr),
    part('IDAT',deflateSync(pixels)),part('IEND',Buffer.alloc(0))]);
}

/**
 * CimaBecco V1 MapLibre contract. Real source coordinates, no synthetic elevation
 * or alternate map engine. Tests exercise the actual index and home controllers.
 */
test.describe('CimaBecco V1 — riconciliazione cartografica PR251', () => {
  for (const width of [390, 1440]) {
    test(`indice topografico 2D e marker stabili, ${width}px`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 850 });
      // Only tile host/path and HTTP status are kept; query parameters,
      // including public Mapbox tokens, must never enter CI artifacts.
      const tileReport:Array<{status:number|string;host:string;path:string}>=[];
      const track=(url:string,status:number|string)=>{
        try{
          const parsed=new URL(url);
          if(!/(?:openfreemap\.org|openmaps\.fr|arcgisonline\.com|mapbox\.com|s3\.amazonaws\.com|openstreetmap\.org)$/.test(parsed.hostname))return;
          if(tileReport.length<100)tileReport.push({status,host:parsed.hostname,path:parsed.pathname.slice(0,130)});
        }catch{/* ignore opaque/internal requests */}
      };
      page.on('response',response=>track(response.url(),response.status()));
      page.on('requestfailed',request=>track(request.url(),request.failure()?.errorText??'failed'));
      await page.goto('/?design=cimabecco-v1#rifugi');
      const map = page.locator('.cbv1-stage__media .cb-atlas-map-wrap[data-presentation="index"]');
      await expect(map).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.cbv1-shell--index')).toBeVisible();
      await expect(map.locator('[aria-label="Attiva rilievo 3D"]')).toHaveCount(0);

      // Changing hover must not discard the canvas or instantiate another map.
      const canvas = map.locator('.cb-atlas-map').first();
      await expect(canvas).toBeVisible();
      // Assert *source installation*, not tile download. A restricted token can
      // return 403 on a localhost test origin even when the production site works.
      await expect(canvas).toHaveAttribute('data-cbv1-mapbox-public-token', /^(configured|missing)$/);
      const configured=(await canvas.getAttribute('data-cbv1-mapbox-public-token'))==='configured';
      await expect(canvas).toHaveAttribute('data-cbv1-contours',
        configured?'installed':'unavailable');
      // The former 89px legacy SiteHeader covered MapLibre controls. Require
      // a genuinely compact floating menu and disjoint controls at all widths.
      const floating=page.locator('.cbv1-floating-nav-root .site-header');
      await expect(floating).toBeVisible();
      await expect.poll(async()=>page.evaluate(()=>{
        const nav=document.querySelector('.cbv1-floating-nav-root .site-header')?.getBoundingClientRect();
        const controls=document.querySelector('.cbv1-stage .maplibregl-ctrl-top-right')?.getBoundingClientRect();
        if(!nav||!controls)return false;
        const intersectionX=Math.min(nav.right,controls.right)-Math.max(nav.left,controls.left);
        const intersectionY=Math.min(nav.bottom,controls.bottom)-Math.max(nav.top,controls.top);
        return nav.height<=65 && nav.left>=-2 && nav.right<=innerWidth+2 &&
          (innerWidth<=730 ? nav.width>=innerWidth-2 : nav.width<=230) &&
          (intersectionX<=1 || intersectionY<=1);
      }),{timeout:15000,message:'Il menu Esplora deve restare compatto e non coprire i comandi cartografici'}).toBe(true);
      await canvas.evaluate(el => el.setAttribute('data-camera-qa', 'preserved'));
      const first = page.locator('.cbv1-row').first();
      await expect(first).toBeVisible({ timeout: 30_000 });
      await first.hover();
      await expect(canvas).toHaveAttribute('data-camera-qa', 'preserved');
      await first.hover({ force: true });
      await expect(canvas).toHaveAttribute('data-camera-qa', 'preserved');

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
      if (process.env.CB_CAPTURE_CBV1_CARTO === '1') {
        mkdirSync('build/cimabecco-v1', { recursive: true });
        await page.screenshot({path:`build/cimabecco-v1/rifugi-${width}-${test.info().project.name}.png`,fullPage:true});
        writeFileSync(`build/cimabecco-v1/tiles-${width}-${test.info().project.name}.json`,
          JSON.stringify({source:'Playwright browser',captured:tileReport.length,
            failed:tileReport.filter(x=>typeof x.status==='string'||x.status>=400),
            statuses:tileReport.reduce<Record<string,number>>((acc,x)=>{
              const key=x.host+' '+String(x.status);
              acc[key]=(acc[key]??0)+1;return acc;
            },{})},null,2));
      }
    });
  }

  test('home V1 con focus editoriale reale: 3D opzionale, preview e fallback coerente', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?design=cimabecco-v1');
    await expect(page.locator('.cbv1-home')).toBeVisible({ timeout: 30_000 });
    // The V1 dashboard must consume the VERIFIED dist projection produced after build.
    // Previously this test used Vite dev and silently accepted a missing JSON feed.
    const feed = await page.request.get('/data/home-editorial-v1.json');
    expect(feed.status(), 'V1 QA must serve generated dist home projection').toBe(200);
    const data = await feed.json() as {territories?:unknown[];policy?:string};
    expect(data.policy).toBe('published-source-only');
    expect(data.territories?.length).toBeGreaterThan(0);
    await expect(page.locator('.cbv1-home .featuredItem').first()).toBeVisible({timeout:30_000});
    await expect(page.locator('.editorialHero')).not.toContainText('La montagna,');
    const map = page.locator('.cbv1-home-map .cb-atlas-map-wrap[data-presentation="home"]');
    await expect(map).toBeVisible();
    const eligible = await map.getAttribute('data-dem-eligible');
    await page.locator('.cbv1-home-map-options summary').click();
    const activate3d = page.getByRole('button', { name: '3D', exact:true });
    await expect(activate3d).toBeVisible();
    if (eligible === 'false') await expect(activate3d).toBeDisabled();
    else await expect(activate3d).toBeEnabled();

    // Explicit 2D must remain available, including without Mapbox tiles.
    await page.getByRole('button', { name:'2D',exact:true }).click();
    await expect(page.getByRole('button', {name:'2D',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(map).toBeVisible();
    const items = page.locator('.cbv1-home .featuredItem');
    if (await items.count()) {
      const links = await items.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')||''));
      expect(links.every(link => link.startsWith('/') && !link.startsWith('//'))).toBe(true);
    }
    // La copertina reale, se presente nel feed, non deve sparire sul telefono.
    await page.setViewportSize({width:390,height:844});
    const documentedCover=page.locator('.cbv1-home-map .focusPhotoCard');
    if(await documentedCover.count()){
      await expect(documentedCover).toBeVisible();
      await expect(documentedCover).toHaveAttribute('href',new RegExp('^/'));
    }
    await expect(page.locator('.cbv1-home-map .cb-atlas-map-wrap')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(3);
    if (process.env.CB_CAPTURE_CBV1_CARTO === '1') {
      mkdirSync('build/cimabecco-v1', { recursive: true });
      await page.screenshot({path:`build/cimabecco-v1/home-390-${test.info().project.name}.png`,fullPage:true});
    }
  });

  test('dossier rifugio verificato: 3D solo se disponibile e ritorno al 2D', async ({page}) => {
    test.setTimeout(90_000);
    await page.setViewportSize({width:1440,height:900});
    await page.goto('/?design=cimabecco-v1#rifugi');
    const first = page.locator('.cbv1-row').first();
    await expect(first).toBeVisible({timeout:30_000});
    const href = await first.getAttribute('href');
    expect(href).toMatch(/^\/rifugi\/[^/]+\/$/);
    await page.goto(href!);
    const map = page.locator('.cb-atlas-map-wrap[data-presentation="detail"]');
    await expect(map).toBeVisible({timeout:30_000});
    const available = await map.getAttribute('data-dem-eligible');
    const cameraButton=map.getByRole('button',{name:'Passa alla vista 2D zenitale'});
    if (available === 'true') {
      await map.locator('.cb-map-layer-switches summary').click();
      await expect(cameraButton).toBeVisible();
      await expect(map.locator('.cb-basemap-control')).toHaveCount(0);
      await expect(map.locator('.cb-map-layer-switches').getByRole('button',{name:'Vista satellitare',exact:true})).toBeVisible();
      await cameraButton.click();
      await expect(map.getByRole('button',{name:'Attiva rilievo 3D'})).toBeVisible();
      await expect(map.locator('.cb-atlas-map')).toBeVisible();
    } else {
      await expect(cameraButton).toHaveCount(0);
    }
    const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(3);
  });

  test('home mobile: decodifica il rilievo senza token, col controllo 2D reversibile',async({page})=>{
    test.setTimeout(60_000);
    await page.setViewportSize({width:390,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    const png=demTile();
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**',
      route=>route.fulfill({body:png,headers:{'access-control-allow-origin':'*'},contentType:'image/png'}));
    await page.route(/tiles\.openfreemap\.org\/styles\/(positron|liberty)/,
      route=>route.fulfill({json:{version:8,sources:{},layers:[{
        id:'background',type:'background',paint:{'background-color':'#e4ede3'},
      }]}}));
    await page.goto('/');
    const home=page.locator('.cbv1-home-map'),container=home.locator('.cb-atlas-map');
    await expect(container).toBeVisible({timeout:25_000});
    test.skip(await home.locator('.cb-atlas-raster-fallback').isVisible(),'Browser senza WebGL: coperto dal test fallback');
    const pose=()=>container.evaluate(node=>{
      type Camera = { getCenter:()=>{lng:number;lat:number}; getPitch:()=>number; getBearing:()=>number;
        queryTerrainElevation:(point:number[])=>number|null; getTerrain:()=>unknown; getCenterElevation:()=>number; };
      // Test-only read of the real renderer owned by the React map ref.
      type Hook={memoizedState?:{current?:Camera};next?:Hook};
      type Fiber={memoizedState?:Hook;return?:Fiber};
      const host=node as unknown as Record<string,Fiber>;
      const key=Object.keys(host).find(k=>k.startsWith('__reactFiber$'));
      let fiber=key?host[key]:undefined;
      while(fiber){
        for(let hook=fiber.memoizedState;hook;hook=hook.next){
          const map=hook.memoizedState?.current;
          if(typeof map?.queryTerrainElevation!=='function')continue;
          const c=map.getCenter(),a=map.queryTerrainElevation([c.lng,c.lat]),
            b=map.queryTerrainElevation([c.lng+.01,c.lat+.006]);
          return {pitch:map.getPitch(),bearing:map.getBearing(),center:c,elevation:map.getCenterElevation(),
            relief:a!==null&&b!==null&&a>500&&b>500&&Math.abs(a-b)>2, terrain:Boolean(map.getTerrain())};
        }
        fiber=fiber.return;
      }
      return null;
    });
    await expect.poll(async()=> (await pose())?.relief,{timeout:22_000}).toBe(true);
    const original=await pose();
    expect(original).toMatchObject({pitch:60,bearing:0,terrain:true});
    await expect.poll(async()=> (await pose())?.elevation).toBeGreaterThan(500);
    const credits=home.locator('.maplibregl-ctrl-attrib');
    const info=credits.locator('summary');
    await expect(info).toBeVisible();
    await expect(credits).not.toHaveAttribute('open','');
    await info.click();
    await expect(credits.getByRole('link',{name:'Mapzen Terrain Tiles / AWS'})).toBeVisible();
    await info.click();
    await home.locator('.cbv1-home-map-options summary').click();
    await home.getByRole('button',{name:'2D',exact:true}).click();
    await expect.poll(pose).toMatchObject({pitch:0,bearing:0,terrain:false});
    await home.getByRole('button',{name:'3D',exact:true}).click();
    await expect.poll(async()=> (await pose())?.relief,{timeout:22_000}).toBe(true);
    const restored=await pose();
    expect(restored).toMatchObject({pitch:60,bearing:0,terrain:true});
    expect(restored!.center.lng).toBeCloseTo(original!.center.lng,4);
    expect(restored!.center.lat).toBeCloseTo(original!.center.lat,4);
  });

  test('SAT 3D senza annotazioni, Topo invariato, POI e tracce presenti',async({page})=>{
    test.setTimeout(75_000);
    await page.setViewportSize({width:390,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    const png=demTile();
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**',
      route=>route.fulfill({body:png,headers:{'access-control-allow-origin':'*'},contentType:'image/png'}));
    await page.route(/tiles\.openfreemap\.org\/styles\/(positron|liberty)/,
      route=>route.fulfill({json:{version:8,
        glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources:{context:{type:'geojson',data:{type:'FeatureCollection',features:[]}}},
        layers:[
          {id:'background',type:'background',paint:{'background-color':'#e4ede3'}},
          {id:'context-city',type:'symbol',source:'context',layout:{'text-field':'Test'}},
          {id:'context-disabled',type:'symbol',source:'context',layout:{visibility:'none','text-field':'Test'}},
          {id:'context-roads',type:'line',source:'context'},
        ]}}));
    const layers=[
      'background','context-city','context-disabled','context-roads',
      'cb-topographic-base','cb-satellite-base','cb-satellite-transport','cb-satellite-places',
      'cb-mapbox-outdoors-base','cb-mapbox-satellite-base','cbv1-contour-labels',
      'cb-atlas-natural-label','cb-atlas-natural-pins','cb-atlas-nearby-route-line',
    ];
    const snapshot=()=>page.locator('.cb-atlas-map[role="application"]').first().evaluate((node,layerIds)=>{
      type Camera = { getLayer:(id:string)=>unknown;getLayoutProperty:(id:string,key:string)=>string|undefined;
        getTerrain:()=>unknown;getPitch:()=>number;getStyle:()=>{sources:Record<string,{attribution?:string}>}; };
      type Hook={memoizedState?:{current?:Camera};next?:Hook};
      type Fiber={memoizedState?:Hook;return?:Fiber};
      const host=node as unknown as Record<string,Fiber>;
      const key=Object.keys(host).find(k=>k.startsWith('__reactFiber$'));
      let fiber=key?host[key]:undefined;
      while(fiber){
        for(let hook=fiber.memoizedState;hook;hook=hook.next){
          const map=hook.memoizedState?.current;
          if(typeof map?.getTerrain!=='function')continue;
          const layers=Object.fromEntries(layerIds.map(id=>[id,map.getLayer(id)?map.getLayoutProperty(id,'visibility')??'visible':null]));
          const sources=map.getStyle()?.sources;
          if(!sources)return null;
          return {layers,terrain:Boolean(map.getTerrain()),pitch:map.getPitch(),
            imageryCredit:sources['cb-satellite-tiles']?.attribution??null};
        }
        fiber=fiber.return;
      }
      return null;
    },layers);
    await page.goto('/');
    const home=page.locator('.cbv1-home-map');
    await expect(home.locator('.cb-atlas-map')).toBeVisible();
    test.skip(await home.locator('.cb-atlas-raster-fallback').isVisible(),'Browser senza WebGL: coperto dal test fallback');
    const sat=page.getByRole('button',{name:'Vista satellitare',exact:true});
    await home.locator('.cbv1-home-map-options summary').click();
    const topo=page.getByRole('button',{name:'Carta topografica con sentieri e isoipse',exact:true});
    await expect.poll(snapshot,{timeout:22_000}).toMatchObject({terrain:true});
    const routeLayer=(await snapshot())!.layers['cb-atlas-nearby-route-line'];
    expect(routeLayer).not.toBeNull();
    const editorial={'cb-atlas-natural-label':'visible','cb-atlas-natural-pins':'visible',
      'cb-atlas-nearby-route-line':routeLayer};
    await sat.click();
    await expect.poll(snapshot).toMatchObject({terrain:true,layers:{
      ...editorial,'context-city':'none','context-disabled':'none','context-roads':'none',
      'cb-satellite-base':'visible','cb-satellite-places':'none','cb-satellite-transport':'none',
    }});
    const clean=(await snapshot())!;
    expect(clean.imageryCredit).toMatch(/Esri World Imagery/);
    expect(clean.layers['cb-mapbox-satellite-base']).not.toBe('visible');
    await home.getByRole('button',{name:'2D',exact:true}).click();
    await expect.poll(snapshot).toMatchObject({terrain:false,pitch:0,layers:{
      ...editorial,'context-city':'visible','context-disabled':'none','context-roads':'visible',
    }});
    const sat2d=(await snapshot())!.layers;
    if(sat2d['cb-mapbox-satellite-base']!==null&&sat2d['cb-mapbox-satellite-base']==='visible'){
      expect(sat2d['cb-satellite-base']).toBe('none');
    }else{
      expect(sat2d['cb-satellite-places']).toBe('visible');
      expect(sat2d['cb-satellite-transport']).toBe('visible');
    }
    await topo.click();
    await expect.poll(snapshot).toMatchObject({terrain:false,layers:{...editorial,
      'context-city':'visible','context-roads':'visible','cb-satellite-base':'none'}});
    const topo2d=(await snapshot())!.layers;
    await home.getByRole('button',{name:'3D',exact:true}).click();
    await expect.poll(snapshot).toMatchObject({terrain:true,layers:topo2d});
    await sat.click();
    await expect.poll(snapshot).toMatchObject({terrain:true,layers:clean.layers});

    // Same controller on a direct dossier and on the north-up public index.
    await page.goto('/rifugi/abate-carestia-antonio-cai-921200206/');
    const dossierMap=page.locator('.cb-atlas-map-wrap[data-presentation="detail"]');
    await expect(dossierMap).toBeVisible();
    const dossierOptions=dossierMap.locator('.cb-map-layer-switches');
    await dossierOptions.getByText('Opzioni',{exact:true}).click();
    await dossierOptions.getByRole('button',{name:'Vista satellitare',exact:true}).click();
    await expect.poll(snapshot,{timeout:22_000}).toMatchObject({terrain:true,layers:{
      'context-city':'none','context-roads':'none','cb-satellite-base':'visible',
      'cb-atlas-natural-pins':'visible',
    }});
    await page.goto('/#rifugi');
    await expect(page.locator('.cb-atlas-map-wrap[data-presentation="index"]')).toBeVisible();
    await expect.poll(snapshot,{timeout:22_000}).toMatchObject({terrain:false,pitch:0,layers:{
      'context-city':'visible','context-roads':'visible',
    }});
  });

  for(const [code,mode,label,time,sun,light] of [
    [80,'rain','Rovesci di pioggia','17:55','17:45','dusk'],
    [75,'snow','Neve','07:21','17:45','dawn'],
    [45,'fog','Nebbia','23:14','17:45','night'],
    [null,null,'Servizio non disponibile',null,null,null],
  ] as const){
    test('meteo home al centro: '+label,async({page})=>{
      test.setTimeout(55_000);
      await page.setViewportSize({width:390,height:900});
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.route(/tiles\.openfreemap\.org\/styles\/(positron|liberty)/,
        route=>route.fulfill({json:{version:8,sources:{},layers:[{
          id:'background',type:'background',paint:{'background-color':'#e4ede3'},
        }]}}));
      const dem=demTile();
      await page.route('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**',
        route=>route.fulfill({body:dem,headers:{'access-control-allow-origin':'*'},contentType:'image/png'}));
      const requests:string[]=[];
      let heldKey:string|undefined,newKey:string|undefined,heldStarted=false,releaseHeld:()=>void=()=>{};
      const held=new Promise<void>(resolve=>{releaseHeld=resolve;});
      if(mode==='rain')await page.addInitScript(()=>{
        const realFetch=window.fetch;
        window.fetch=(input,init)=>{
          const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
          if(url.startsWith('https://api.open-meteo.com/v1/forecast?'))
            init?.signal?.addEventListener('abort',()=>{document.documentElement.dataset.abortedWeather=url;});
          return realFetch(input,init);
        };
      });
      await page.route('https://api.open-meteo.com/v1/forecast?*',async route=>{
        const url=new URL(route.request().url());
        const key=url.searchParams.get('latitude')+':'+url.searchParams.get('longitude');
        requests.push(key);
        expect(url.searchParams.get('daily')).toBe('sunrise,sunset');
        expect(url.searchParams.get('timezone')).toBe('auto');
        if(code===null)return route.fulfill({status:503,body:'Unavailable'});
        if(key===heldKey){heldStarted=true;await held;}
        const response=key===newKey?{temperature_2m:-5,weather_code:75,time:'2026-12-04T08:13'}:
          {temperature_2m:code===75?-4:7,weather_code:code,time:'2026-12-04T'+time};
        try{
          await route.fulfill({json:{current:response,
            daily:{sunrise:['2026-12-04T07:40'],sunset:['2026-12-04T'+sun]}}});
        }catch(error){if(key!==heldKey)throw error;}
      });
      await page.goto('/');
      const home=page.locator('.cbv1-home-map');
      await expect(home.locator('.cb-atlas-map')).toBeVisible();
      test.skip(await home.locator('.cb-atlas-raster-fallback').isVisible(),'Browser senza WebGL');
      const effect=home.locator('.cb-atlas-map');
      if(mode)await expect(home.locator('#weatherValue')).toContainText(label,{timeout:22_000});
      await home.locator('.cbv1-home-map-options summary').click();
      await home.getByRole('button',{name:'Vista satellitare',exact:true}).click();
      if(!mode){
        // The focus route may load after the initial camera, aborting its request.
        // Match retries for the final cell rather than counting a superseded location.
        await expect(home.locator('#weatherValue')).toContainText(label,{timeout:22_000});
        await expect(effect).toHaveAttribute('data-home-atmosphere','neutral');
        const last=requests.at(-1);
        let attempts=0;
        for(let i=requests.length-1;i>=0&&requests[i]===last;i--)attempts++;
        expect(attempts).toBe(2);
        return;
      }
      await expect(home.locator('.weatherSub')).toContainText(time+' locale');
      await expect(effect).toHaveAttribute('data-home-atmosphere',light+':'+mode);
      await expect(home.locator('canvas.maplibregl-canvas')).toHaveCount(1);
      await home.getByRole('button',{name:'Carta topografica con sentieri e isoipse',exact:true}).click();
      await expect(effect).toHaveAttribute('data-home-atmosphere','off');
      await home.getByRole('button',{name:'Vista satellitare',exact:true}).click();
      await home.getByRole('button',{name:'2D',exact:true}).click();
      await expect(effect).toHaveAttribute('data-home-atmosphere','off');
      await expect(home.locator('#weatherValue')).toContainText(label);
      await home.getByRole('button',{name:'3D',exact:true}).click();
      await expect(effect).toHaveAttribute('data-home-atmosphere',light+':'+mode);
      expect(requests.length).toBeGreaterThan(0);
      expect(new Set(requests).size).toBe(requests.length);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
      if(mode==='rain'){
        const shift=async(offset:number|null,point?:{lat:number;lng:number})=>
          home.locator('.cb-atlas-map[role="application"]').evaluate((node,{offset,point})=>{
            type Camera={getCenter:()=>{lat:number;lng:number};jumpTo:(options:{center:[number,number]})=>void};
            type Hook={memoizedState?:{current?:Camera};next?:Hook};
            type Fiber={memoizedState?:Hook;return?:Fiber};
            const host=node as unknown as Record<string,Fiber>;
            const key=Object.keys(host).find(k=>k.startsWith('__reactFiber$'));
            let fiber=key?host[key]:undefined;
            while(fiber){
              for(let hook=fiber.memoizedState;hook;hook=hook.next){
                const map=hook.memoizedState?.current;
                if(typeof map?.jumpTo!=='function')continue;
                const current=map.getCenter();
                if(offset!==null&&point)map.jumpTo({center:[point.lng+offset,point.lat]});
                return {lat:current.lat,lng:current.lng};
              }
              fiber=fiber.return;
            }
            throw new Error('Renderer non montato');
          },{offset,point});
        const start=await shift(null);
        const key=(offset:number)=>Math.round(start.lat*20)/20+':'+Math.round((start.lng+offset)*20)/20;
        heldKey=key(.4);newKey=key(.8);
        try{
          await shift(.4,start);
          await expect.poll(()=>heldStarted).toBe(true);
          await expect(effect).toHaveAttribute('data-home-atmosphere',light+':rain');
          await expect(home.locator('#weatherValue')).toContainText('In aggiornamento');
          await shift(.8,start);
          await expect(home.locator('#weatherValue')).toContainText('Neve');
          await expect(home.locator('.weatherSub')).toContainText('08:13 locale');
          await expect(effect).toHaveAttribute('data-home-atmosphere','dawn:snow');
          const aborted=await page.locator('html').getAttribute('data-aborted-weather');
          const abortedUrl=new URL(aborted??'https://example.invalid');
          expect(abortedUrl.searchParams.get('latitude')+':'+abortedUrl.searchParams.get('longitude')).toBe(heldKey);
        }finally{releaseHeld();}
        await expect(effect).toHaveAttribute('data-home-atmosphere','dawn:snow');
        const count=requests.length;
        await shift(0,start);
        await expect(effect).toHaveAttribute('data-home-atmosphere',light+':rain');
        expect(requests.length).toBe(count);
      }
    });
  }

  test('meteo SAT/3D: conserva A durante la fetch e miscela pioggia, neve e luce sul renderer',async({page})=>{
    test.setTimeout(60_000);
    await page.setViewportSize({width:390,height:900});
    await page.addInitScript(()=>{
      const stats={samples:[] as {rain:number;snow:number;fog:number;light:number}[]};
      Object.assign(window,{__testWeather:stats});
      const native=window.setTimeout.bind(window);
      window.setTimeout=((fn:TimerHandler,ms?:number,...args:unknown[])=>native(fn,
        document.documentElement?.dataset.testSlowRenderer&&(ms===42||ms===85)?ms+185:ms,
        ...args,
      )) as typeof window.setTimeout;
      if(!window.WebGL2RenderingContext)return;
      const ctx=WebGL2RenderingContext.prototype, locate=ctx.getUniformLocation, write=ctx.uniform3f,writeTone=ctx.uniform4fv;
      const weather=new WeakSet<WebGLUniformLocation>(),tone=new WeakSet<WebGLUniformLocation>();
      let light=0;
      ctx.getUniformLocation=function(program,name){
        const result=locate.call(this,program,name);
        if(result&&name==='weather')weather.add(result);
        if(result&&name==='tone')tone.add(result);
        return result;
      };
      ctx.uniform4fv=function(location,values,offset?,length?){
        if(location&&tone.has(location))light=values[3];
        return writeTone.call(this,location,values,offset,length);
      };
      ctx.uniform3f=function(location,rain,snow,fog){
        if(location&&weather.has(location)&&stats.samples.length<350)stats.samples.push({rain,snow,fog,light});
        return write.call(this,location,rain,snow,fog);
      };
    });
    await page.route(/tiles\.openfreemap\.org\/styles\/(positron|liberty)/,
      route=>route.fulfill({json:{version:8,sources:{},layers:[{
        id:'background',type:'background',paint:{'background-color':'#e4ede3'},
      }]}}));
    const dem=demTile();
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**',
      route=>route.fulfill({body:dem,headers:{'access-control-allow-origin':'*'},contentType:'image/png'}));
    // Independent of the imagery provider's network delay: coverage of
    // real imagery bytes and native layer visibility is in the SAT probe.
    await page.route(/World_Imagery\/MapServer\/tile\//,
      route=>route.fulfill({body:dem,headers:{'access-control-allow-origin':'*'},contentType:'image/png'}));
    let wet=true,unavailable=false,held=false;
    let release:()=>void=()=>{};
    const pending=new Promise<void>(resolve=>{release=resolve;});
    const weatherKeys:string[]=[];
    await page.route('https://api.open-meteo.com/v1/forecast?*',async route=>{
      const url=new URL(route.request().url());
      weatherKeys.push(url.searchParams.get('latitude')+':'+url.searchParams.get('longitude'));
      if(unavailable)return route.fulfill({status:503,body:'Unavailable'});
      if(!wet){held=true;await pending;}
      return route.fulfill({json:{current:{temperature_2m:wet?3:-4,weather_code:wet?80:75,
        time:wet?'2026-12-04T17:55':'2026-12-04T07:20'},
        daily:{sunrise:['2026-12-04T07:40'],sunset:['2026-12-04T17:45']}}});
    });
    await page.goto('/');
    const home=page.locator('.cbv1-home-map'),effect=home.locator('.cb-atlas-map');
    await expect(effect).toBeVisible();
    test.skip(await home.locator('.cb-atlas-raster-fallback').isVisible(),'Browser senza WebGL');
    const options=home.locator('.cbv1-home-map-options');
    await expect(options.locator('summary')).toHaveText('Opzioni',{useInnerText:true});
    await expect(home.getByRole('button',{name:'3D',exact:true})).toBeHidden();
    await options.locator('summary').click();
    await home.getByRole('button',{name:'Vista satellitare',exact:true}).click();
    await expect(effect).toHaveAttribute('data-home-atmosphere','dusk:rain',{timeout:22_000});
    const samples=()=>page.evaluate(()=>((window as unknown as {__testWeather:{
      samples:{rain:number;snow:number;light:number}[]}}).__testWeather.samples));
    await expect.poll(async()=> (await samples()).some(v=>v.rain===1&&v.snow===0)).toBe(true);
    await expect(page.locator('.featuredItem').first()).toBeVisible();
    const move=()=>effect.evaluate(node=>{
      type Camera={getCenter:()=>{lat:number;lng:number};jumpTo:(options:{center:[number,number]})=>void};
      type Hook={memoizedState?:{current?:Camera};next?:Hook};
      type Fiber={memoizedState?:Hook;return?:Fiber};
      const host=node as unknown as Record<string,Fiber>;
      const key=Object.keys(host).find(k=>k.startsWith('__reactFiber$'));
      let fiber=key?host[key]:undefined;
      while(fiber){
        for(let hook=fiber.memoizedState;hook;hook=hook.next){
          const map=hook.memoizedState?.current;
          if(typeof map?.jumpTo!=='function')continue;
          const {lat,lng}=map.getCenter();
          map.jumpTo({center:[lng+.45,lat]});
          return Math.round(lat*20)/20+':'+Math.round((lng+.45)*20)/20;
        }
        fiber=fiber.return;
      }
      throw new Error('Renderer non montato');
    });
    const previousKey=weatherKeys.at(-1);
    wet=false;
    const targetKey=await move();
    try{
      await expect.poll(()=>held,{timeout:10_000}).toBe(true);
      // Read both observable states together before releasing the mocked request.
      // Two separate round trips can exhaust the deadline on a slow WebKit worker.
      const during=await home.evaluate(node=>({
        text:node.querySelector('#weatherValue')?.textContent,
        atmosphere:node.querySelector('.cb-atlas-map')?.getAttribute('data-home-atmosphere'),
      }));
      expect(during).toEqual({text:expect.stringContaining('In aggiornamento'),atmosphere:'dusk:rain'});
    }finally{release();}
    // The app may retry once after 4 s + 1.8 s; retain the final-state and
    // mixed shader checks, but allow that existing retry window in the probe.
    await expect(effect).toHaveAttribute('data-home-atmosphere','dawn:snow',{timeout:12_000});
    const intermediate=async()=> (await samples()).filter(v=>v.rain>.01&&v.rain<.99&&v.snow>.01&&v.snow<.99);
    await expect.poll(async()=> (await intermediate()).length).toBeGreaterThan(0);
    expect(weatherKeys.at(-1)).toBe(targetKey);
    expect(targetKey).not.toBe(previousKey);
    await expect.poll(async()=> (await samples()).some(v=>v.rain===0&&v.snow===1)).toBe(true);
    const all=await samples(),oldLight=all.find(v=>v.rain===1&&v.snow===0)!.light,
      newLight=all.find(v=>v.rain===0&&v.snow===1)!.light;
    expect(oldLight).not.toBe(newLight);
    expect((await intermediate()).some(v=>v.light>Math.min(oldLight,newLight)&&v.light<Math.max(oldLight,newLight))).toBe(true);

    // Slow the renderer's existing repaint requests, not the API or UI.
    // The accessible map state stays SAT/3D, but the texture stops moving.
    await page.evaluate(()=>{document.documentElement.dataset.testSlowRenderer='true';});
    await expect(effect).toHaveAttribute('data-home-atmosphere-quality','static',{timeout:10_000});
    await expect(effect).toHaveAttribute('data-home-atmosphere','dawn:snow');
    await expect(home.getByRole('button',{name:'3D',exact:true})).toHaveAttribute('aria-pressed','true');

    unavailable=true;
    const failedKey=await move();
    await expect(home.locator('#weatherValue')).toContainText('Servizio non disponibile',{timeout:13_000});
    await expect(effect).toHaveAttribute('data-home-atmosphere','neutral');
    expect(weatherKeys.filter(key=>key===failedKey)).toHaveLength(2);
    await home.getByRole('button',{name:'2D',exact:true}).click();
    await expect(effect).toHaveAttribute('data-home-atmosphere','off');
    await expect(effect).toHaveAttribute('data-home-atmosphere-quality','off');
    await home.getByRole('button',{name:'2D',exact:true}).press('Escape');
    await expect(options.locator('summary')).toBeFocused();
  });

  test('home espone solo 2D quando WebGL è realmente indisponibile', async ({page})=>{
    let requestedCenter='';
    await page.route('https://api.open-meteo.com/v1/forecast?*',route=>{
      const url=new URL(route.request().url());
      requestedCenter=url.searchParams.get('latitude')+','+url.searchParams.get('longitude');
      return route.fulfill({json:{current:{temperature_2m:4,weather_code:0,time:'2026-12-04T09:00',is_day:1}}});
    });
    await page.addInitScript(()=>{
      const getContext=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type:string,...options:unknown[]){
        if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;
        return Reflect.apply(getContext,this,[type,...options]);
      } as typeof getContext;
    });
    await page.goto('/');
    const home=page.locator('.cbv1-home-map');
    await expect(home.locator('.cb-atlas-raster-fallback')).toBeVisible({timeout:30_000});
    await home.locator('.cbv1-home-map-options summary').click();
    await expect(home.getByRole('button',{name:'3D',exact:true})).toBeDisabled();
    await expect(home.getByRole('button',{name:'3D',exact:true})).toHaveAttribute('aria-pressed','false');
    await expect(home.getByRole('button',{name:'2D',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(home.locator('.cbv1-home-atmosphere')).toHaveCount(0);
    await expect(home.locator('#weatherValue')).toContainText('4° · Sereno',{timeout:22_000});
    const iframe=home.locator('.cb-atlas-raster-fallback iframe');
    const fallbackCenter=()=>{
      const src=iframe.getAttribute('src');
      return src.then(value=>new URL(value!).searchParams.get('marker')!.split(',')
        .map(n=>Math.round(Number(n)*20)/20).join(','));
    };
    await expect.poll(async()=>requestedCenter===await fallbackCenter()).toBe(true);
    await expect(home.locator('.weatherLocalTime')).toHaveText('09:00 locale');
  });

  test('URL storico mantiene V1 e il fallback cartografico', async ({page}) => {
    await page.goto('/?design=classic#rifugi');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
    await expect(page.locator('.cbv1-stage__media .cb-atlas-map-wrap')).toHaveAttribute('data-presentation','index');
  });
});
