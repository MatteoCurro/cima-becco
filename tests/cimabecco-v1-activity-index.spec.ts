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
   else await page.locator('.cbv1-row--button').first().click();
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
