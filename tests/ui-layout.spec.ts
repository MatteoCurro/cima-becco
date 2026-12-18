import { test, expect } from '@playwright/test';

const categories = [
  { hash:'#rifugi', heading:'RIFUGI.' },
  { hash:'#bivacchi', heading:'BIVACCHI.' },
  { hash:'#paesi', heading:'PAESI.' },
] as const;

for (const item of categories) {
  test('esplorazione '+item.heading+' desktop, mappa e risultati nello stesso viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/'+item.hash);
    await expect(page.locator('.cb-browse-tabs a.is-active')).toHaveText(item.heading.replace('.','')==='PAESI'?'Paesi':item.heading==='RIFUGI.'?'Rifugi':'Bivacchi');
    const bar = await page.locator('.cb-browse-bar').boundingBox();
    const work = await page.locator('.cbv1-shell').boundingBox();
    const list = await page.locator('.cbv1-rail').boundingBox();
    const map = await page.locator('.cbv1-stage').boundingBox();
    expect(bar).not.toBeNull();expect(work).not.toBeNull();
    expect(list).not.toBeNull();expect(map).not.toBeNull();
    expect(bar!.height).toBeLessThan(120);
    expect(work!.height).toBeGreaterThan(650);
    expect(Math.abs((work!.y + work!.height)-900)).toBeLessThan(4);
    expect(Math.abs((list!.x + list!.width)-map!.x)).toBeLessThan(3);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
    expect(overflow).toBe(false);
  });
}

test('mobile: mappa prima del rail, filtri accessibili senza overflow', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#rifugi');
  await expect(page.locator('.cb-browse-tabs a.is-active')).toHaveText('Rifugi');
  const shell=page.locator('.cbv1-shell--index');
  await expect(shell).toBeVisible();
  const map=await shell.locator('.cbv1-stage').boundingBox();
  const rail=await shell.locator('.cbv1-rail').boundingBox();
  expect(map!.width).toBeGreaterThanOrEqual(388);
  expect(map!.y+map!.height).toBeLessThanOrEqual(rail!.y+3);
  await expect(shell.locator('.cbv1-rail__filters')).toBeVisible();
  await expect(shell.locator('.cbv1-index__results')).toBeVisible({timeout:30000});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
});

test('home: focus reale e navigazione responsive',async({page})=>{
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    await expect(page.locator('.cbv1-home h1.editorialHero')).toBeVisible();
    await expect(page.locator('.cbv1-home-map .cb-atlas-map-wrap')).toBeVisible();
    await expect(page.locator('.cbv1-home .sideNav a[href="/itinerari/"]')).toBeVisible();
    await expect(page.locator('.cbv1-home .sideNav a[href="/#routes"]')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
  }
});

for(const section of ['rifugi','bivacchi','paesi'] as const){
  test('scheda '+section+': layout condiviso e larghezza corretta',async({page})=>{
    await page.setViewportSize({width:390,height:844});
    await page.goto('/#'+section);
    const first=page.locator('a.cbv1-row').first();
    await expect(first).toBeVisible({timeout:20000});
    await first.click();
    await expect(page.locator('.cbv1-dossier-shell h1')).toBeVisible();
    await expect(page.locator('.cb-detail-metrics')).toBeVisible();
    if(section==='paesi')await expect(page.locator('.cb-detail-facts').first()).toBeVisible();
    else {
      await expect(page.locator('.cbv1-dossier__header')).toBeVisible();
      await expect(page.locator('#cb-refuge-stay')).toBeAttached();
    }
    for(const width of [320,375,390,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      const sizes=await page.evaluate(()=>({
        viewport:window.innerWidth,
        scroll:document.documentElement.scrollWidth,
        content:document.querySelector('.cbv1-rail__body')?.getBoundingClientRect().width ?? 0,
      }));
      expect(sizes.scroll).toBeLessThanOrEqual(sizes.viewport+2);
      expect(sizes.content).toBeGreaterThan(0);
      expect(sizes.content).toBeLessThanOrEqual(sizes.viewport+1);
    }
  });
}
test('trekking: scheda condivisa senza overflow',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.goto('/#atlante/trekking');
  const first=page.locator('a.cbv1-row').first();
  await expect(first).toBeVisible({timeout:20000});
  await first.click();
  await expect(page.locator('.cb-trek-profile h1')).toBeVisible();
  await expect(page.locator('.cb-trek-profile .cb-detail-metrics')).toBeVisible();
  for(const width of [320,375,768,1024]){
    await page.setViewportSize({width,height:812});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2)).toBe(false);
  }
});

// Keep independent mobile widths isolated: the heavy map can consume the
// shared test budget on a slow browser shard before later widths are exercised.
for(const width of [320,375,390,430,730]) {
  test(`permalink percorso: mappa e stage occupano la larghezza mobile a ${width}px`, async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await page.goto('/route/osm-hiking-13956722/');
    await expect(page.locator('.cbv1-dossier-shell')).toBeVisible();
    await page.setViewportSize({width,height:844});
    for(const selector of ['.cbv1-dossier-shell','#cb-route-map']) {
      const box=await page.locator(selector).boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(width-2);
    }
  });
}

test('navbar: comando flottante coerente in home, cataloghi e permalink',async({page})=>{
  test.setTimeout(120000);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    for(const url of ['/','/#rifugi','/#routes','/route/osm-hiking-13956722/']){
      await page.goto(url);
      const nav=page.locator('.cbv1-floating-nav-root .site-header');
      await expect(nav).toHaveCount(1,{timeout:45000});
      await expect(nav).toBeVisible();
      // React can replace the header while the route is hydrating. Wait for
      // the actual measured layout, retaining all original geometry limits.
      await expect.poll(async()=>{
        const bounds=await nav.boundingBox();
        return !!bounds&&bounds.height<=65&&bounds.x>=-2&&bounds.x+bounds.width<=width+2&&
          bounds.width>=width-2;
      },{timeout:15000,message:'Floating navbar bounds '+url+' at '+width+'px'}).toBe(true);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
    }
  }
});


test('permalink: scheda sentiero completa, mappa responsive e un solo titolo', async ({page}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/route/osm-hiking-13956722/');
  await page.emulateMedia({reducedMotion:'reduce'});
  const panel=page.locator('.route-panel.in-sidebar.is-full-detail');
  await expect(panel).toBeVisible({timeout:45_000});
  await expect(panel.locator('h1.route-title-heading')).toBeVisible();
  await expect(panel.getByLabel('Dati principali del percorso')).toBeVisible();
  await expect(panel.getByLabel('Quote e pendenze del percorso')).toBeVisible();
  await expect(panel.locator('.route-more-toggle')).toHaveCount(0);
  await page.locator('.cb-explore-trigger').click();
  await expect(page.locator('#cb-explore-menu input[type=search]')).toBeVisible();
  await page.keyboard.press('Escape');
  for(const width of [320,375,390,768,1024,1440]){
    await page.setViewportSize({width,height:844});
    const sizes=await page.evaluate(()=>{
      const stage=document.querySelector('.cbv1-dossier-shell')!.getBoundingClientRect();
      const panel=document.querySelector('.route-panel.in-sidebar')!.getBoundingClientRect();
      const map=document.querySelector('#cb-route-map')!.getBoundingClientRect();
      const offenders=[...document.querySelectorAll<HTMLElement>('body, #root, .map-page, .map-page *')]
        .map(el=>{
          const rect=el.getBoundingClientRect();
          const css=getComputedStyle(el);
          return {tag:el.tagName,cls:typeof el.className==='string'?el.className.slice(0,65):'',
            right:Math.round(rect.right),left:Math.round(rect.left),width:Math.round(rect.width),
            scroll:el.scrollWidth,client:el.clientWidth,position:css.position,overflow:css.overflowX};
        })
        .filter(item=>(item.scroll>item.client+3 && item.client>0)||item.right>innerWidth+2)
        .sort((a,b)=>(b.scroll-b.client)-(a.scroll-a.client)).slice(0,22);
      return {scroll:document.documentElement.scrollWidth,viewport:innerWidth,stage:stage.width,panel:panel.width,map:map.width,offenders};
    });
    expect(sizes.scroll, JSON.stringify({width,offenders:sizes.offenders})).toBeLessThanOrEqual(width+2);
    expect(sizes.stage).toBeGreaterThanOrEqual(width-2);
    expect(sizes.panel).toBeGreaterThan(width<=730?width*.83:width*.35);
    expect(sizes.map).toBeGreaterThan(width<=730?width*.9:width*.35);
  }
});

test('esplorazione sentieri: la scheda completa apre un permalink reale e conserva GPX',async({page})=>{
  test.setTimeout(80000);
  await page.setViewportSize({width:1280,height:850});
  await page.goto('/#routes');
  const first=page.locator('a.cbv1-row[href*="/route/"]').first();
  await expect(first).toBeVisible({timeout:45000});
  const href=await first.getAttribute('href');
  expect(href).toMatch(/^\/(?:route\/|#route\/)/);
  await first.click();
  const panel=page.locator('.route-panel.in-sidebar.is-full-detail');
  await expect(panel).toBeVisible({timeout:45000});
  await expect(panel.getByRole('button',{name:'Download GPX'})).toBeVisible();
  expect(new URL(page.url()).pathname+new URL(page.url()).hash).toContain('route/');
});

test('ricerca da URL con parametri: collegamento assoluto alla scheda locale', async ({page}) => {
  test.setTimeout(80_000);
  await page.goto('/?utm_source=regressione#routes');
  await page.locator('.cb-explore-trigger').click();
  const dialog=page.getByRole('dialog',{name:'Esplora Cima Becco'});
  const search=dialog.getByRole('searchbox',{name:/Cerca una cima, un sentiero/});
  await expect(search).toBeVisible();
  await search.fill('Bivacco Comici');
  const suggestion=dialog.locator('.searchbar-results button').filter({hasText:'Bivacco Comici'}).first();
  await expect(suggestion).toBeVisible({timeout:30_000});
  await suggestion.click();
  await expect(page).toHaveURL(/\/bivacchi\/[^/]+\/$/,{timeout:30_000});
  await expect(page.locator('.cb-refuge-profile--bivacco h1')).toContainText('Bivacco Comici');
});

test('navbar: ricerca globale disponibile da Esplora in tutte le sezioni',async({page})=>{
  test.setTimeout(100000);
  for(const url of ['/','/#rifugi','/#paesi','/#atlante/trekking','/route/osm-hiking-13956722/']){
    await page.setViewportSize({width:390,height:844});
    await page.goto(url);
    await page.locator('.cb-explore-trigger').click();
    const menu=page.getByRole('dialog',{name:'Esplora Cima Becco'});
    await expect(menu.getByRole('searchbox')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  }
});

test('permalink borgo privo di metadati: pagina vera e mappa locale',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/borghi/osm-n-240044790/');
  await expect(page.locator('.cbv1-dossier-shell h1')).toContainText('Abfaltersbach',{timeout:30_000});
  await expect(page.locator('.cbv1-stage__media .cb-atlas-map')).toBeVisible();
  await expect(page.locator('.cbv1-stage__media .cb-map-layer-switches')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(392);
});

test('unico selettore: cambia categoria e mostra solo i filtri pertinenti',async({page})=>{
  await page.setViewportSize({width:1280,height:850});
  await page.goto('/#rifugi');
  const selector=page.getByRole('navigation',{name:'Esplora e filtra le risorse'});
  await expect(selector.getByRole('tab',{name:'Rifugi'})).toHaveAttribute('aria-selected','true');
  // Le faccette appaiono solo se supportate dai dati: non imporre il filtro
  // «Con recapiti» quando nessun rifugio pubblicato ne dispone.
  const sourceFilters=page.locator('.cbv1-rail .filterPanel');
  await expect(sourceFilters).toBeVisible();
  await expect(sourceFilters.locator('select').last()).toBeVisible();
  await expect(selector.getByRole('tab',{name:'Rete sentieristica'})).toHaveCount(0);
  await selector.getByRole('tab',{name:'Itinerari',exact:true}).click();
  await expect(page).toHaveURL(/itinerari\/$/);
  await expect(page.locator('.cb-browse-tabs a.is-active')).toHaveText('Itinerari');
  await page.goto('/#routes');
  await expect(page.locator('.cb-browse-tabs [aria-selected=true]')).toHaveText('Rete sentieristica');
  await expect(page.getByRole('group',{name:'Tipologia di sentiero'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Con recapiti'})).toHaveCount(0);
});

test('cima: dossier comune, dati reali, foto e mappa nello stage',async({page})=>{
  test.setTimeout(90000);
  const response=await page.request.get('/data/peaks/index.json');
  expect(response.ok()).toBeTruthy();
  const index=await response.json() as {top:[number,string,number,number,...unknown[]][]};
  const [id,,lat,lng]=index.top[0];
  const tile=(n:number)=>Math.floor(n/5)*5;
  const token=(n:number)=>n<0?'m'+(-n):String(n);
  const slug=`gn${id}-${token(tile(lat))}x${token(tile(lng))}`;
  await page.setViewportSize({width:1366,height:800});
  await page.goto('/#venue/'+slug);
  const shell=page.locator('.cbv1-venue-overlay .cbv1-dossier-shell');
  await expect(shell).toBeVisible({timeout:45000});
  await expect(shell.locator('h1')).toHaveCount(1);
  await expect(shell.locator('.cb-venue-hero-media')).toBeVisible();
  await expect(shell.locator('.cb-venue-map-pane .mini-map')).toBeVisible();
  const rail=await shell.locator('.cbv1-rail').boundingBox(),stage=await shell.locator('.cbv1-stage').boundingBox();
  expect(rail!.width / (rail!.width + stage!.width)).toBeCloseTo(0.42,2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(1369);
  await page.setViewportSize({width:390,height:844});
  expect((await shell.locator('.cbv1-stage').boundingBox())!.width).toBeGreaterThanOrEqual(388);
});

test('navigazione senza overflow: filtri nel loro pannello, non sovrapposti alla mappa',async({page})=>{
  test.setTimeout(150_000);
  for(const width of [1024,1440]){
    await page.setViewportSize({width,height:900});
    for(const path of ['/#routes','/#map','/#rifugi','/#paesi']){
      await page.goto(path);
      await expect(page.locator('.site-header')).toBeVisible({timeout:20000});
      const nav=page.getByRole('navigation',{name:'Esplora e filtra le risorse'});
      await expect(nav).toBeVisible({timeout:20000});
      // Nei cataloghi geografici Esplora appartiene al rail; nella mappa
      // centrale appartiene alla toolbar. I tab eccedenti scorrono dentro
      // il proprio pannello, senza allargare la pagina o invadere la mappa.
      await expect.poll(async()=>page.evaluate(()=>{
        const header=document.querySelector('.site-header')?.getBoundingClientRect();
        const nav=document.querySelector('.cb-browse-bar')?.getBoundingClientRect();
        const tabs=document.querySelector('.cb-browse-tabs');
        const leftRail=document.querySelector('.cbv1-rail')?.getBoundingClientRect();
        const context=leftRail??document.querySelector('.map-top')?.getBoundingClientRect();
        if(!header||!nav||!tabs||!context)return false;
        const tolerance=3;
        return header.left>=-tolerance&&header.right<=innerWidth+tolerance&&
          nav.width>100&&nav.left>=context.left-tolerance&&
          nav.right<=context.right+tolerance&&
          tabs.getBoundingClientRect().right<=context.right+tolerance&&
          document.documentElement.scrollWidth<=innerWidth+tolerance;
      }),{timeout:20000,message:'Navigazione dentro il rail/toolbar '+path+' a '+width+'px'}).toBe(true);
    }
  }
});

test('mappe: canvas full-bleed nello stage per indici e dossier',async({page})=>{
  test.setTimeout(120000);
  await page.setViewportSize({width:1440,height:900});
  for(const url of ['/#routes','/#rifugi','/#paesi','/route/osm-hiking-13956722/']){
    await page.goto(url);
    const stage=page.locator('.cbv1-stage');
    const map=stage.locator('.cb-atlas-map-wrap, .map-wrap > .map').first();
    await expect(stage).toBeVisible({timeout:45000});
    await expect(map).toBeVisible({timeout:45000});
    // Measure both boxes in the same frame; WebKit may detach either node
    // during route hydration. Never accept a missing box or relaxed bounds.
    await expect.poll(async()=>page.evaluate(()=>{
      const stage=document.querySelector('.cbv1-stage');
      const map=stage?.querySelector('.cb-atlas-map-wrap, .map-wrap > .map');
      if(!stage||!map)return false;
      const outer=stage.getBoundingClientRect(),inner=map.getBoundingClientRect();
      return outer.width>0&&outer.height>0&&inner.width>0&&inner.height>0&&
        outer.right>=1437&&Math.abs(outer.width-inner.width)<=3&&Math.abs(outer.height-inner.height)<=3&&
        getComputedStyle(map).borderRadius==='0px';
    }),{timeout:20000,message:'Full-bleed map bounds '+url}).toBe(true);
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#rifugi');
  await expect(page.locator('.cbv1-stage .cb-atlas-map-wrap')).toBeVisible();
  expect((await page.locator('.cbv1-stage .cb-atlas-map-wrap').boundingBox())!.width).toBeGreaterThanOrEqual(388);
});

test('scheda luogo: gli strumenti dei livelli non si sovrappongono a note flottanti',async({page})=>{
  await page.setViewportSize({width:1280,height:850});
  await page.goto('/borghi/osm-n-240044790/');
  await expect(page.locator('.cbv1-dossier-shell h1')).toContainText('Abfaltersbach');
  const map=page.locator('.cbv1-stage__media');
  await expect(map.locator('.cb-map-context')).toHaveClass(/visually-hidden/);
  const options=map.locator('.cb-map-layer-switches');
  await expect(options.locator('summary')).toBeVisible();
  await expect(options).not.toHaveAttribute('open','');
  await expect(map.locator('.cb-location-map-note')).toHaveCount(0);
  await options.locator('summary').click();
  await expect(options.locator('button').first()).toBeVisible();
  await options.locator('summary').click();
  await expect(options.locator('button').first()).not.toBeVisible();
});

test('permalink rifugio: shell comune, mappa flush e breadcrumb nel rail',async({page})=>{
  test.setTimeout(100000);
  for(const width of [1664,1280,390]){
    await page.setViewportSize({width,height:914});
    await page.goto('/rifugi/osm-w-39173072/');
    const shell=page.locator('.cbv1-dossier-shell');
    await expect(shell.locator('h1')).toContainText('Karlsbader Hütte',{timeout:40000});
    await expect(shell.locator('.cbv1-dossier__back')).toBeVisible();
    const box=await shell.boundingBox(),stage=await shell.locator('.cbv1-stage').boundingBox(),rail=await shell.locator('.cbv1-rail').boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(width-3);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
    if(width>980){
      expect(rail!.width / (rail!.width + stage!.width)).toBeCloseTo(0.42,2);
      expect(Math.abs(rail!.y-stage!.y)).toBeLessThanOrEqual(3);
    }else{
      expect(stage!.width).toBeGreaterThanOrEqual(width-3);
      expect(stage!.y+stage!.height).toBeLessThanOrEqual(rail!.y+3);
    }
  }
});

test('altimetro permalink: grafico muove il cursore sulla mappa e lo azzera uscendo',async({page})=>{
  test.setTimeout(100_000);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/route/osm-hiking-13956722/');
  const cursor=page.locator('#cb-route-map .cb-atlas-map-wrap');
  await expect(cursor).toHaveAttribute('data-cursor-ready','true',{timeout:50_000});
  const chart=page.locator('.route-panel .profile-chart').first();
  await expect(chart.locator('svg')).toBeVisible({timeout:70_000});
  const hit=chart.locator('.profile-chart__hit');
  await expect(hit).toBeVisible();
  await hit.scrollIntoViewIfNeeded();
  async function moveOnChart(fraction:number){
    const bounds=await hit.boundingBox();
    if(!bounds||bounds.width<=0||bounds.height<=0)throw Error('Missing chart hit surface');
    await hit.hover({position:{x:Math.floor(bounds.width*fraction),y:Math.floor(bounds.height*.5)}});
  }
  // Real pointer movement, not dispatchEvent. The guide confirms chart input;
  // the map marker confirms cross-component synchronization.
  await moveOnChart(.23);
  await expect(chart.locator('.profile-guide')).toBeAttached({timeout:15000});
  await expect.poll(async()=>{const marker=await cursor.getAttribute('data-route-cursor');return Boolean(marker&&marker!=='none');}).toBe(true);
  const before=await cursor.getAttribute('data-route-cursor');
  await moveOnChart(.78);
  await expect.poll(async()=>{const marker=await cursor.getAttribute('data-route-cursor');return Boolean(marker&&marker!=='none'&&marker!==before);}).toBe(true);
  await page.mouse.move(10,10);
  await expect(cursor).toHaveAttribute('data-route-cursor','none');
});

test('header documenti: ricerca fullscreen entro viewport e navigabile',async({page})=>{
  test.setTimeout(100000);
  for(const url of ['/rifugi/osm-w-39173072/','/route/osm-hiking-13956722/']){
    for(const width of [390,1280,1664]){
      await page.setViewportSize({width,height:900});
      // The menu does not depend on map/third-party assets completing the load event.
      // Retry only the known WebKit internal navigation failure, then require the real menu.
      try { await page.goto(url,{waitUntil:'domcontentloaded'}); }
      catch(error) {
        if(!String(error).includes('WebKit encountered an internal error'))throw error;
        await page.goto(url,{waitUntil:'domcontentloaded'});
      }
      await page.locator('.cb-explore-trigger').click();
      const menu=page.getByRole('dialog',{name:'Esplora Cima Becco'});
      await expect(menu.getByRole('searchbox')).toBeVisible({timeout:45000});
      const box=await menu.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(width-3);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    }
  }
});

test('hero rifugio: emblema dentro la foto e attribuzione leggibile',async({page})=>{
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto('/rifugi/osm-w-39173072/');
    const hero=page.locator('.cb-refuge-hero-media');
    await expect(hero).toBeVisible({timeout:45_000});
    const logo=hero.locator('.cb-refuge-avatar');
    const gallery=hero.locator('.cb-refuge-gallery');
    await expect(logo).toBeVisible();
    await expect(gallery).toBeVisible();
    const credit=hero.locator('.cb-refuge-gallery-caption');
    if(await credit.count()){
      await expect(credit).toBeVisible();
      const a=await logo.boundingBox(),b=await credit.boundingBox();
      expect(a).not.toBeNull();expect(b).not.toBeNull();
      expect(a!.y+a!.height).toBeLessThan(b!.y);
    }else await expect(hero.locator('.cb-place-visual')).toBeVisible();
  }
});


test('catalogo rifugi: filtri quota e posti non allargano il documento',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#rifugi');
  const altitude=page.getByRole('combobox',{name:'Quota minima'});
  await expect(altitude).toBeVisible({timeout:30000});
  await altitude.selectOption('1500');
  await expect(page.getByRole('button',{name:/Azzera filtri/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  await page.getByRole('button',{name:/Azzera filtri/}).click();
  await expect(altitude).toHaveValue('');
});

test('catalogo trekking: categorie contenute nel rail a ogni larghezza',async({page})=>{
  for(const width of [390,1024,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto('/#atlante/trekking');
    const rail=page.locator('.cbv1-rail'),nav=rail.locator('.cb-browse-bar');
    await expect(nav).toBeVisible();
    const r=await rail.boundingBox(),n=await nav.boundingBox();
    expect(n!.x).toBeGreaterThanOrEqual(r!.x-2);
    expect(n!.x+n!.width).toBeLessThanOrEqual(r!.x+r!.width+2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
  }
});


test('site chrome: una sola navigazione e fonti accessibili senza doppio header',async({page})=>{
  test.setTimeout(120000);
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    for(const url of ['/','/#rifugi','/route/osm-hiking-13956722/']){
      await page.goto(url);
      await expect(page.locator('.cbv1-floating-nav-root')).toHaveCount(1,{timeout:45000});
      await page.locator('.cb-explore-trigger').click();
      const overlay=page.getByRole('dialog',{name:'Esplora Cima Becco'});
      await expect(overlay.getByRole('link',{name:/Carica GPX/})).toBeVisible();
      await expect(overlay.getByRole('link',{name:/Fonti e crediti/})).toHaveCount(0);
      await expect(page.locator('.site-footer').getByRole('link',{name:'Fonti e crediti'})).toHaveCount(1);
      await page.keyboard.press('Escape');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
    }
  }
});

test('dossier: Vai a non cambia il permalink e porta la sezione sotto la testata',async({page})=>{
  test.setTimeout(90_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#rifugi');
  const first=page.locator('a.cbv1-row').first();
  await expect(first).toBeVisible({timeout:20000});
  await first.click();
  const original=page.url();
  const nav=page.getByRole('navigation',{name:'Naviga questa scheda'});
  await expect(nav.getByRole('button',{name:/Ospitalità/})).toBeVisible();
  await nav.getByRole('button',{name:/Ospitalità/}).click();
  expect(page.url()).toBe(original);
  const top=await page.locator('#cb-refuge-stay').evaluate(el=>el.getBoundingClientRect().top);
  const header=await page.locator('.cbv1-rail__categories').evaluate(el=>el.getBoundingClientRect().height);
  expect(top).toBeGreaterThanOrEqual(header-2);
  expect(top).toBeLessThan(header+60);
  await nav.getByRole('button',{name:/Mappa/}).click();
  expect(page.url()).toBe(original);
  const map=await page.locator('#cb-place-map').boundingBox();
  expect(map?.y ?? 0).toBeGreaterThanOrEqual(-3);
  expect(map?.y ?? 10000).toBeLessThan(120);
});

test('Font Awesome: simboli inline SVG, nessun emoji di fallback nelle schede',async({page})=>{
  await page.goto('/#rifugi');
  await page.locator('a.cbv1-row').first().click();
  await expect(page.locator('.cb-refuge-avatar svg.cb-fa-icon')).toBeVisible();
  const links=page.locator('.cb-detail-jump button .cb-fa-icon');
  expect(await links.count()).toBeGreaterThan(3);
  const computed=await links.first().evaluate(el=>({
    viewBox:el.getAttribute('viewBox'),paths:el.querySelectorAll('path').length,
    width:el.getBoundingClientRect().width,
  }));
  expect(computed.paths).toBeGreaterThan(0);
  expect(computed.viewBox).toMatch(/^0 0 /);
  expect(computed.width).toBeGreaterThan(5);
});


test('scheda bivacco: dossier coerente, accesso e mappa responsive',async({page})=>{
  test.setTimeout(100_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#bivacchi');
  const first=page.locator('a.cbv1-row').first();
  await expect(first).toBeVisible({timeout:30_000});
  await first.click();
  await expect(page.locator('.cb-refuge-profile--bivacco h1')).toBeVisible({timeout:30_000});
  await expect(page.locator('.cb-refuge-gallery')).toBeVisible();
  await expect(page.locator('.cb-hut-safety-notice')).toBeVisible();
  await expect(page.locator('#cb-refuge-stay')).toBeAttached();
  await expect(page.locator('#cb-place-map')).toBeAttached();
  await expect(page.locator('.cb-refuge-profile')).not.toContainText('Il luogo, secondo le fonti');
  await expect(page.locator('.cb-refuge-profile')).not.toContainText("La disponibilità d'acqua non ne certifica la potabilità");
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:900});
    await expect(page.locator('.cb-refuge-profile h1')).toBeVisible();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    expect(overflow,'overflow bivacco '+width).toBeLessThanOrEqual(3);
  }
});

test('scheda rifugio: profilo completo CAI, mappa non ridimensionata e sezioni navigabili',async({page})=>{
  test.setTimeout(90_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#rifugi');
  await expect(page.locator('a.cbv1-row').first()).toBeVisible({timeout:20000});
  await page.locator('a.cbv1-row').first().click();
  await expect(page.locator('.cb-refuge-profile h1')).toBeVisible();
  await expect(page.locator('.cb-refuge-gallery')).toBeVisible();
  await expect(page.locator('#cb-refuge-stay')).toBeVisible();
  await expect(page.locator('#cb-refuge-access')).toBeAttached();
  const original=page.url();
  const nav=page.getByRole('navigation',{name:'Naviga questa scheda'});
  await nav.getByRole('button',{name:/Ospitalità/}).click();
  expect(page.url()).toBe(original);
  const top=await page.locator('#cb-refuge-stay').evaluate(el=>el.getBoundingClientRect().top);
  const header=await page.locator('.cbv1-rail__categories').evaluate(el=>el.getBoundingClientRect().height);
  expect(top).toBeGreaterThanOrEqual(header-4);
  expect(top).toBeLessThan(header+80);
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:850});
    // Viewport resize is asynchronous; enforce the original bounds together
    // after the layout has settled, rather than sampling a transient column.
    await expect.poll(async()=>page.evaluate(({width})=>{
      const map=document.querySelector('.cbv1-stage__media');
      return Boolean(map&&document.documentElement.scrollWidth<=width+2&&
        map.getBoundingClientRect().width>(width>730?width*.48:width-3));
    },{width}),{timeout:10000,message:'Larghezza mappa rifugio a '+width+'px'}).toBe(true);
  }
});

