import {test,expect} from '@playwright/test';

type Inventory={records:Array<{
  id:string;sourceKind:string;name:string|null;gradeReported:string|null;
  uniqueCragParentSourceIds:string[];
}>};

test('falesia source G0: editorial hero, technical icons, ALL route links and interactive source map',async({page,request})=>{
  test.setTimeout(100_000);
  const response=await request.get('/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json');
  expect(response.ok()).toBeTruthy();
  const inventory=await response.json() as Inventory;
  const counts=new Map<string,number>();
  for(const route of inventory.records){
    if(route.sourceKind!=='route'||route.uniqueCragParentSourceIds.length!==1)continue;
    const parent=route.uniqueCragParentSourceIds[0];
    counts.set(parent,(counts.get(parent)||0)+1);
  }
  const crag=inventory.records.find(r=>r.sourceKind==='crag'&&r.name&&
    (counts.get(r.id)||0)>=5);
  expect(crag,'Italy export must contain a real crag with directly linked routes').toBeTruthy();
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/falesie/?luogo='+encodeURIComponent(crag!.id));
  await expect(page.locator('.cb-climb-hero h1')).toContainText(crag!.name!,{timeout:30_000});
  await expect(page.locator('.cb-climb-topographic')).toBeVisible();
  await expect(page.locator('.cb-climb-illustrated-facts svg').first()).toBeVisible();
  await expect(page.locator('#cb-climb-children .cb-climb-route-tile').first()).toBeVisible();
  await expect(page.locator('#cb-climb-nearby')).toBeAttached();
  await expect(page.locator('#cb-climb-map-panel .cb-atlas-map')).toBeVisible();
  await expect(page.locator('#cb-climb-map-panel')).toContainText('Vie di fonte OSM');
  const tile=page.locator('#cb-climb-children .cb-climb-route-tile').first();
  await expect(tile).toBeVisible();
  const routeName=await tile.locator('.cb-climb-route-copy strong').innerText();
  await tile.locator('button.cb-climb-route-focus').click();
  await expect(page.locator('.cb-climb-map-selected')).toContainText(routeName);
  await page.locator('.cb-climb-map-selected a').click();
  await expect(page.locator('.cb-climb-hero h1')).toContainText(routeName,{timeout:30_000});
  await expect(page.locator('.cb-climb-route-pager-parent')).toContainText(crag!.name!);
  await expect(page.locator('#cb-climb-climbing-links')).toContainText('Tutte le vie');
  await page.locator('.cb-climb-route-pager-parent').click();
  await expect(page.locator('.cb-climb-hero h1')).toContainText(crag!.name!,{timeout:30_000});

  for(const width of [320,375,390,768,1024,1440]){
    await page.setViewportSize({width,height:844});
    await expect(page.locator('.cb-climb-hero')).toBeVisible();
    await expect(page.locator('#cb-climb-map-panel')).toBeVisible();
    const info=await page.evaluate(()=>({
      width:innerWidth,scroll:document.documentElement.scrollWidth,
      map:document.querySelector('#cb-climb-map-panel .cb-atlas-map')?.getBoundingClientRect().width??0,
      content:document.querySelector('.cb-climb-dossier-main')?.getBoundingClientRect().width??0,
      screenOverflow:getComputedStyle(document.querySelector('.cb-climb-dossier .cb-explore-screen')!).overflowY,
      screenHeight:document.querySelector('.cb-climb-dossier .cb-explore-screen')!.getBoundingClientRect().height,
      docHeight:document.documentElement.scrollHeight,
      headingTop:document.querySelector('.cb-climb-hero')!.getBoundingClientRect().top,
      mapTop:document.querySelector('#cb-climb-map-panel')!.getBoundingClientRect().top,
    }));
    expect(info.scroll,JSON.stringify({width,info})).toBeLessThanOrEqual(width+2);
    expect(info.map).toBeGreaterThan(width<900?width*.9:width*.35);
    expect(info.content).toBeGreaterThan(0);
    if(width<=900){
      expect(info.screenOverflow,'Mobile dossier must not inherit fixed app shell overflow:hidden').not.toBe('hidden');
      expect(info.docHeight,'Whole mobile dossier must scroll at document level').toBeGreaterThan(844+150);
      expect(info.mapTop,'Content must be presented BEFORE the full-height map on mobile')
        .toBeGreaterThan(info.headingTop+120);
      await page.locator('#cb-climb-source').scrollIntoViewIfNeeded();
      expect(await page.evaluate(()=>window.scrollY),
        'Source/nearby facts should be reachable by normal document scrolling').toBeGreaterThan(80);
      await page.locator('#cb-climb-map-panel').scrollIntoViewIfNeeded();
      await expect(page.locator('#cb-climb-map-panel .cb-atlas-map')).toBeVisible();
      await page.locator('.cb-climb-hero').scrollIntoViewIfNeeded();
    }
  }
});

test('mobile catalog: crag and route cards open full dossiers rather than trapping user on map',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/falesie/');
  const crag=page.locator('.cb-climbing-census-card .cb-climbing-card-primary').first();
  await expect(crag).toBeVisible({timeout:30000});
  await expect(crag).toContainText('Apri scheda falesia');
  await crag.click();
  await expect(page.locator('.cb-climb-hero h1')).toBeVisible({timeout:30000});
  // Even real crags with zero documented routes must open a valid dossier.
  await expect(page.locator('#cb-climb-tech')).toBeAttached();
  await expect(page.locator('#cb-climb-nearby')).toBeAttached();
  await page.goto('/falesie/?view=vie');
  const first=page.locator('.cb-climbing-route-card')
    .filter({has:page.locator('.cb-explore-card-kicker',{hasText:'OSM'})})
    .locator('.cb-climbing-card-primary').first();
  await expect(first).toBeVisible({timeout:30000});
  await expect(first).toContainText('Apri scheda della via');
  const href=await first.getAttribute('href');
  expect(href).toContain('/falesie/?via=');
  await first.click();
  await expect(page.locator('.cb-climb-hero h1')).toBeVisible({timeout:30000});
  await expect(page.locator('.cb-climb-illustrated-facts')).toBeAttached();
  await expect(page.locator('#cb-climb-nearby')).toBeAttached();
  const box=await page.evaluate(()=>({
    scrollable:document.documentElement.scrollHeight>window.innerHeight+120,
    scroll:document.documentElement.scrollWidth,
    viewport:window.innerWidth,
    overflow:getComputedStyle(document.querySelector('.cb-climb-dossier .cb-explore-screen')!).overflowY,
  }));
  expect(box.scrollable).toBe(true);
  expect(box.scroll).toBeLessThanOrEqual(box.viewport+2);
  expect(box.overflow).not.toBe('hidden');
  await page.locator('#cb-climb-source').scrollIntoViewIfNeeded();
  expect(await page.evaluate(()=>window.scrollY)).toBeGreaterThan(60);
});
