import {personPermalink} from '../src/lib/personPermalink.mjs';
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
  await expect(page.locator('.cbv1-rail__categories')).toHaveCount(0);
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
   else await expect(page.locator('.cbv1-row').first()).toHaveAttribute('href',personPermalink(item.name,item.id));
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
  const synthetic=!item;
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
  await expect(page.getByRole('link',{name:'Scarica GPX'})).toHaveAttribute('href','/'+item.gpxPath);
  const sitemap=await (await page.request.get('/sitemap.xml')).text();
  // A synthetic dossier is served the directory shell, so its robots tag
  // follows that shell's real URL rather than the deliberately fake path.
  const seoPath=synthetic?'/'+kind+'/':item.path;
  const listed=sitemap.includes('<loc>https://www.cimabecco.it'+seoPath+'</loc>');
  if(listed)await expect(page.locator('meta[name=robots][content*=noindex]')).toHaveCount(0);
  else await expect(page.locator('meta[name=robots]')).toHaveAttribute('content','noindex,follow');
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
 await page.goto('/alpinisti/#wikidata-'+data.rows[0].id.toLowerCase());
 await expect(page.locator('.cbv1-dossier__title')).toHaveText(data.rows[0].name);
});

test('Relations use the common dossier rail, exact shard, clear labels and responsive layout',async({page})=>{
 test.setTimeout(90000); // Real terrain rendering in software WebGL can starve the browser on shared CI runners.
 const {relationShard}=await import('../src/lib/atlasRelations.mjs');
 const path='/itinerari/qa-relazioni-c2c-900000001/';
 const secondary='/itinerari/qa-collegato-c2c-900000002/';
 const make=(path:string,id:number,name:string)=>({path,id:'c2c:route:'+id,name,source:'Camptocamp',coordinate:[11,46],distance:1200,gain:null,loss:null,technical:[],sourceFacts:[],titleAdaptation:false,gpxPath:'data/atlas/c2c-route-gpx/c2c-'+id+'.gpx'});
 const primary=make(path,900000001,'Percorso sintetico di collaudo');
 const other=make(secondary,900000002,'Percorso correlato di collaudo');
 const shell=await (await page.request.get('/itinerari/')).text();
 await page.route('**'+path,r=>r.fulfill({contentType:'text/html',body:shell}));
 await page.route('**/data/atlas/activity-dossiers-v1.json',r=>r.fulfill({json:{schema:'cimabecco.activity-dossiers.v1',rows:[primary,other]}}));
 const gpx='<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="46" lon="11"/><trkpt lat="46.01" lon="11.01"/></trkseg></trk></gpx>';
 await page.route('**/'+primary.gpxPath,r=>r.fulfill({contentType:'application/gpx+xml',body:gpx}));
 let secondaryFetches=0;
 await page.route('**/'+other.gpxPath,r=>{secondaryFetches++;return r.fulfill({contentType:'application/gpx+xml',body:gpx});});
 const shard=String(relationShard(path)).padStart(2,'0');
 const links=[{p:secondary,n:other.name,t:'alternative_to',d:'both',k:'itinerary'},
  {p:'/cime/qa-relazione/',n:'Cima citata nella fonte',t:'destination_summit',d:'out',k:'summit'},
  {p:'/cime/qa-relazione/',n:'Cima citata nella fonte',t:'related_to',d:'both',k:'summit'},
  ...Array.from({length:6},(_,i)=>({p:'/rifugi/qa-rifugio-'+i+'/',n:'Rifugio '+i,t:'serves',d:'out',k:'refuge'}))];
 await page.route('**/data/atlas/relations-v1/'+shard+'.json',r=>r.fulfill({json:{schema:'cimabecco.atlas-relations-public.v1',entries:{[path]:links}}}));
 await page.setViewportSize({width:1440,height:850});await page.goto(path);
 const related=page.getByRole('region',{name:'Collegamenti nell’atlante'});
 await expect(related).toBeVisible({timeout:30000});
 await expect(related.getByRole('link',{name:/Cima citata nella fonte/})).toHaveCount(1);
 await expect(related.getByText('Cima richiamata nel titolo della fonte')).toBeVisible();
 expect(secondaryFetches).toBe(0);
 await related.getByText('Mostra altri 2 collegamenti').click();
 await expect(related.getByRole('link',{name:/Rifugio 5/})).toBeVisible();
 // A real MapLibre stage may fall back on platforms with no WebGL. The
 // interface must not offer an inert action in that case.
 const preview=related.getByRole('button',{name:/Mostra traccia sulla mappa:/});
 if(await preview.count()){
  await preview.scrollIntoViewIfNeeded();
  await preview.click({timeout:30000});
  await expect(related.getByRole('button',{name:/Chiudi anteprima:/})).toBeVisible({timeout:30000});
  await expect(related.getByRole('status')).toContainText('Traccia collegata',{timeout:30000});
  expect(secondaryFetches).toBe(1);
  await related.getByRole('button',{name:/Chiudi anteprima:/}).click();
  await expect(related.getByRole('status')).toHaveCount(0);
 }
 for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:850});
  expect(await related.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
 }
});
