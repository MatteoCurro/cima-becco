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
  const byId=new Map(inventory.records.map(r=>[r.id,r]));
  const counts=new Map<string,number>();
  for(const route of inventory.records){
    if(route.sourceKind!=='route'||route.uniqueCragParentSourceIds.length!==1)continue;
    const parent=route.uniqueCragParentSourceIds[0];
    counts.set(parent,(counts.get(parent)||0)+1);
  }
  const crag=inventory.records.find(r=>r.sourceKind==='crag'&&r.name&&
    (counts.get(r.id)||0)>=5);
  expect(crag,'Italy export must contain a real crag with directly linked routes').toBeTruthy();
  const route=inventory.records.find(r=>r.sourceKind==='route'&&
    r.uniqueCragParentSourceIds.length===1&&r.uniqueCragParentSourceIds[0]===crag!.id&&r.name);
  expect(route).toBeTruthy();

  await page.setViewportSize({width:1440,height:900});
  await page.goto('/falesie/?luogo='+encodeURIComponent(crag!.id));
  await expect(page.locator('.cb-climb-hero h1')).toContainText(crag!.name!,{timeout:30_000});
  await expect(page.locator('.cb-climb-topographic')).toBeVisible();
  await expect(page.locator('.cb-climb-illustrated-facts svg').first()).toBeVisible();
  await expect(page.locator('#cb-climb-children .cb-climb-route-tile').first()).toBeVisible();
  await expect(page.locator('#cb-climb-nearby')).toBeAttached();
  await expect(page.locator('#cb-climb-map-panel .cb-atlas-map')).toBeVisible();
  await expect(page.locator('#cb-climb-map-panel')).toContainText('Vie di fonte OSM');
  const tile=page.locator('#cb-climb-children .cb-climb-route-tile').filter({hasText:route!.name!}).first();
  await expect(tile).toBeVisible();
  await tile.locator('button.cb-climb-route-focus').click();
  await expect(page.locator('.cb-climb-map-selected')).toContainText(route!.name!);
  await page.locator('.cb-climb-map-selected a').click();
  await expect(page.locator('.cb-climb-hero h1')).toContainText(route!.name!,{timeout:30_000});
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
    }));
    expect(info.scroll,JSON.stringify({width,info})).toBeLessThanOrEqual(width+2);
    expect(info.map).toBeGreaterThan(width<900?width*.9:width*.35);
    expect(info.content).toBeGreaterThan(0);
  }
});
