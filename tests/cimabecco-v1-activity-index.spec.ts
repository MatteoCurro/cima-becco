import {expect,test} from '@playwright/test';

const sections=['itinerari','sci-alpinismo','vie-alpinistiche','alpinisti'] as const;
for(const kind of sections){
 test('Activity index shares the V1 layout, navigation and filter: '+kind,async({page})=>{
  await page.setViewportSize({width:1440,height:850});
  const response=await page.request.get('/data/atlas/activity-'+kind+'-v1.json');
  expect(response.ok()).toBeTruthy();
  const data=await response.json() as {kind:string;rows:{name:string;id:string;path?:string;gpxPath?:string}[]};
  expect(data.kind).toBe(kind);
  await page.goto('/'+kind+'/');
  await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:30000});
  await expect(page.locator('.cbv1-rail__categories [aria-selected=true]')).toHaveAttribute('href','/'+kind+'/');
  await expect(page.locator('.cbv1-floating-nav-root .cb-explore-trigger')).toBeVisible();
  await expect(page.locator('.cbv1-rail__filters input[type=search]')).toBeVisible();
  await expect(page.locator('.cima-directory')).toHaveCount(0);
  if(kind!=='alpinisti')await expect(page.locator('.cbv1-stage__media .cb-atlas-map')).toBeVisible();
  if(data.rows.length){
   const first=page.locator('.cbv1-row').first();
   await expect(first).toBeVisible({timeout:20000});
   const item=data.rows[0];
   await page.locator('.cbv1-rail__filters input[type=search]').fill(item.name);
   await expect(page.locator('.cbv1-row').first()).toContainText(item.name);
   if(item.path)await expect(page.locator('.cbv1-row').first()).toHaveAttribute('href',item.path);
   else await expect(page.locator('.cbv1-row').first()).toHaveAttribute('href','/alpinisti/#wikidata-'+item.id.toLowerCase());
   await page.locator('.cbv1-rail__filters input[type=search]').fill('nonexistent-zzzzzzzz');
   await expect(page.locator('.cbv1-row')).toHaveCount(0);
  }
  await page.setViewportSize({width:390,height:850});
  await expect(page.locator('.cbv1-shell--index')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
 });
}
test('An itinerary preview loads the existing verified route rather than a new catalog identity',async({page})=>{
 const response=await page.request.get('/data/atlas/activity-itinerari-v1.json');
 const data=await response.json() as {rows:{name:string;path:string}[]};
 expect(data.rows.length).toBeGreaterThan(0);
 await page.goto('/itinerari/');
 await expect(page.locator('.cbv1-row').first()).toBeVisible({timeout:30000});
 const map=page.locator('.cbv1-stage__media .cb-atlas-map');
 await expect(map).toBeVisible();await map.evaluate(el=>el.setAttribute('data-test-map','same'));
 await page.getByRole('button',{name:/Mostra sulla mappa:/}).first().click();
 await expect(page.locator('.cbv1-explore__preview')).toBeVisible();
 await expect(page.locator('.cbv1-explore__preview a')).toHaveAttribute('href',data.rows[0].path);
 await expect(map).toHaveAttribute('data-test-map','same');
});

for(const kind of sections.filter(k=>k!=='alpinisti')){
 test('Single '+kind+' dossier shares the V1 shell on desktop and mobile',async({page})=>{
  const response=await page.request.get('/data/atlas/activity-dossiers-v1.json');
  expect(response.ok()).toBeTruthy();
  const data=await response.json() as {rows:{name:string;path:string;gpxPath:string}[]};
  // Private production C2C rows are intentionally absent from PR previews.
  // Exercise the same app route and transport against a clearly synthetic fixture
  // only in that case; production smoke still uses the real published record.
  let item=data.rows.find(r=>r.path.startsWith('/'+kind+'/'));
  if(!item){
   item={name:'Percorso sintetico di collaudo',path:'/'+kind+'/test-c2c-900000000/',gpxPath:'data/atlas/c2c-route-gpx/c2c-900000000.gpx'};
   const shell=await (await page.request.get('/'+kind+'/')).text();
   const fixture={...item,id:'c2c:route:900000000',source:'Camptocamp',coordinate:[11,46],distance:1200,gain:null,loss:null,technical:[],sourceFacts:[],titleAdaptation:false};
   await page.route('**'+item.path,route=>route.fulfill({contentType:'text/html',body:shell}));
   await page.route('**/data/atlas/activity-dossiers-v1.json',route=>route.fulfill({json:{schema:'cimabecco.activity-dossiers.v1',rows:[fixture]}}));
   await page.route('**/'+item.gpxPath,route=>route.fulfill({contentType:'application/gpx+xml',body:'<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="46" lon="11"/><trkpt lat="46.01" lon="11.01"/></trkseg></trk></gpx>'}));
  }
  await page.setViewportSize({width:1440,height:850});
  await page.goto(item.path);
  await expect(page.locator('.cbv1-dossier-shell')).toBeVisible({timeout:30000});
  await expect(page.locator('.cbv1-dossier__title')).toHaveText(item.name);
  await expect(page.locator('.cbv1-metrics')).toBeVisible();
  await expect(page.locator('.cb-atlas-map-wrap[data-presentation=detail]')).toBeVisible();
  await expect(page.getByRole('link',{name:'Scarica GPX originale convertito'})).toHaveAttribute('href','/'+item.gpxPath);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content','noindex,follow');
  await page.setViewportSize({width:390,height:850});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await expect(page.locator('.cbv1-dossier__title')).toBeVisible();
 });
}
test('A documented mountaineer opens a real V1 dossier at the existing deep link',async({page})=>{
 const response=await page.request.get('/data/atlas/activity-alpinisti-v1.json');
 const data=await response.json() as {rows:{id:string;name:string}[]};
 expect(data.rows.length).toBeGreaterThan(0);
 await page.goto('/alpinisti/');
 await expect(page.locator('.cbv1-row').first()).toBeVisible({timeout:30000});
 await page.locator('.cbv1-row').first().click();
 await expect(page.locator('.cbv1-dossier-shell')).toBeVisible();
 await expect(page.locator('.cbv1-dossier__title')).toHaveText(data.rows[0].name);
 await expect(page.locator('.cb-atlas-map-wrap')).toHaveCount(0);
 await page.setViewportSize({width:390,height:850});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
 await page.getByRole('link',{name:'Tutti gli alpinisti'}).click();
 await expect(page.locator('.cbv1-shell--index')).toBeVisible();
});
