import {test,expect,type Page} from '@playwright/test';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
const release=JSON.parse(readFileSync('public/data/atlas/climbing-curated-public-v1.json','utf8'));
const links=buildClimbingPermalinks(release.records);
const site=release.records.find((x:{kind:string})=>x.kind==='site');
const route=release.records.find((x:{kind:string})=>x.kind==='route');
const get=(id:string)=>links.byRecord.get(id)?.path;
test('verified crag dossier has canonical direct URL, histogram and map satellite',async({page})=>{
  test.skip(!site,'No published G1 crag');
  await page.goto(get(site.id)!);
  await expect(page.getByRole('heading',{level:1,name:site.name})).toBeVisible();
  if(await page.locator('.cb-photo-topo-section').count()){
    await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
    await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  }else{
    await expect(page.locator('.cb-climb-map-frame')).toHaveAttribute('aria-label','Mappa satellitare della falesia');
    await expect(page.locator('.cb-climb-map-frame')).toBeVisible();
  }
  await expect(page.locator('.cb-climb-dossier-g1 .cbv1-dossier__header')).toBeVisible();
  const bar=page.locator('.cb-climb-grade-filter button').first();
  if(await bar.count())await expect(bar).toHaveAttribute('aria-pressed','true');
});
test('individual climbing route loads without a generated GPS attack pin',async({page})=>{
  test.skip(!route,'No published G1 route');
  await page.goto(get(route.id)!);
  await expect(page.getByRole('heading',{level:1,name:route.name})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Scheda tecnica della via'})).toBeVisible();
  if(await page.locator('.cb-photo-topo-section').count()){
    await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
    await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  }else{
    await expect(page.locator('.cb-climb-map-frame')).toBeVisible();
    await expect(page.getByText('Attacco della via',{exact:true})).toHaveCount(0);
  }
});
test('grade filter removes nonmatching sector groups',async({page})=>{
  const byId=new Map(release.records.map((r:{id:string})=>[r.id,r]));
  const siteFor=(route:any)=>{
    let id=route.parentId;
    while(id){const p:any=byId.get(id);if(!p)return null;if(p.kind==='site')return p;id=p.parentId;}
    return null;
  };
  const chosen:any=release.records.find((r:any)=>r.kind==='route'&&r.gradeReported&&siteFor(r));
  test.skip(!chosen,'No graded routes');
  const target=siteFor(chosen);
  await page.goto(get(target.id)!);
  const filter=page.locator('.cb-climb-grade-filter button').filter({hasText:chosen.gradeReported}).first();
  await expect(filter).toBeVisible();
  await filter.click();
  await expect(filter).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.cb-climb-result-count')).not.toContainText('0 vie');
  const groups=page.locator('.cb-climb-sector-group');
  for(let index=0;index<await groups.count();index++){
    const grades=groups.nth(index).locator('.cb-climb-grade');
    for(let j=0;j<await grades.count();j++)await expect(grades.nth(j)).toHaveText(chosen.gradeReported);
  }
});

/** Deterministic Commons fixture: browser screenshot tests must not race a remote JPEG. */
const photoFixture='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780" viewBox="0 0 1200 780"><rect width="1200" height="780" fill="#bbccc4"/><path d="M0 780L260 260L470 470L710 110L940 390L1200 180V780Z" fill="#819c89"/><path d="M260 260L315 325L370 307L425 395L470 470M710 110L751 160L800 192L850 302L940 390" fill="none" stroke="#577867" stroke-width="5"/></svg>';
async function mockApprovedPhotos(page:Page):Promise<void>{
  await page.route('**/wiki/Special:FilePath/**',route=>
    route.fulfill({status:200,contentType:'image/svg+xml',body:photoFixture}));
}
const approvedPath='public/data/atlas/climbing-photo-topos-approved-v1.json';
const approved=existsSync(approvedPath)?JSON.parse(readFileSync(approvedPath,'utf8')):null;
test('G1 photographed lines appear only for approved Commons evidence',async({page})=>{
  test.skip(!approved?.photos?.length,'Reviewed Commons photo manifest not yet published');
  const photo=approved.photos[0];
  const route=photo.routes[0];
  const site=links.byRecord.get(route.curatedRouteId)?.siteId;
  expect(site).toBeTruthy();
  await mockApprovedPhotos(page);
  await page.goto(get(site!)!);
  const gallery=page.locator('.cb-photo-topo-section');
  await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  await expect(page.getByRole('button',{name:/Vedi la posizione sulla mappa/})).toBeVisible();
  await page.getByRole('button',{name:/Vedi la posizione sulla mappa/}).click();
  await expect(page.locator('.cb-climb-map-frame')).toBeVisible();
  await page.getByRole('button',{name:'Foto e vie',exact:true}).click();
  await expect(gallery).toBeVisible();
  await expect(gallery.locator('svg.cb-photo-topo-overlay line').first()).toBeAttached();
  await expect(gallery.getByRole('link',{name:photo.media.author})).toHaveCount(0);
  await expect(gallery.getByRole('link',{name:photo.media.license})).toHaveCount(0);
  await expect(gallery.locator('polyline[role="button"]').first()).toBeAttached();
  // The SVG draws the selected path last to keep it on top: DOM order is
  // intentionally different from the manifest order. Select the named route.
  const targetLine=gallery.getByRole('button',{name:'Seleziona '+route.name+
    (route.gradeReported?' '+route.gradeReported:'')});
  await expect(targetLine).toBeAttached();
  await targetLine.dispatchEvent('click');
  await expect(gallery.locator('.cb-photo-topo-tip')).toContainText(route.name);
});
for(const width of [390,1440]){
  test('CimaBecco V1 crag dossier reuses one hero and verified photo-topos at '+width+'px',async({page})=>{
    test.skip(!approved?.photos?.length,'No approved photo-topos');
    const photo=approved.photos[0];
    const siteId=links.byRecord.get(photo.routes[0].curatedRouteId)?.siteId;
    test.skip(!siteId,'No verified site for the topo');
    const name=release.records.find((row:{id:string})=>row.id===siteId)?.name;
    await page.setViewportSize({width,height:900});
    await mockApprovedPhotos(page);
    await page.goto(get(siteId!)+'?design=cimabecco-v1');
    const hero=page.locator('.cb-climb-dossier-g1 .cbv1-dossier__header');
    await expect(hero).toBeVisible();
    const shell=page.locator('.cbv1-dossier-shell');
    await expect(shell).toHaveCount(1);
    await expect(shell).toHaveClass(/cbv1-dossier-shell--scroll-stage/);
    await expect(page.locator('.cb-curated-page > .site-header')).toHaveCount(0);
    await expect(page.locator('.cbv1-floating-nav-root .site-header')).toHaveCount(1);
    const stageOverflow=await shell.locator('.cbv1-stage__media').evaluate(el=>getComputedStyle(el).overflowY);
    expect(stageOverflow).toBe(width>730?'auto':'visible');
    await expect(shell.locator('.cbv1-stage .cb-climb-map-column')).toHaveCount(1);
    await expect(shell.getByRole('link',{name:/Tutte le falesie/})).toBeVisible();
    await expect(page.locator('.cb-location-body')).toHaveCount(0);
    await expect(shell.locator('.cbv1-dossier')).toHaveCount(1);
    await expect(hero.locator('.cbv1-dossier__title')).toHaveText(name);
    await expect(hero.locator('h1')).toHaveCount(1);
    await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
    await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
    await expect(page.locator('.cb-climb-detail-section#cb-climb-facts')).toBeVisible();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    expect(overflow).toBeLessThanOrEqual(3);
    if(process.env.CB_CAPTURE_CLIMBING_SCREENSHOTS==='1'){
      mkdirSync('build/climbing-layout',{recursive:true});
      await page.screenshot({path:'build/climbing-layout/v1-photo-dossier-'+width+'.png'});
    }
    await page.goto(get(siteId!)+'?design=classic');
    await expect(page.locator('.cbv1-dossier')).toHaveCount(1);
    await expect(page.locator('.cb-curated-page > .site-header')).toHaveCount(0);
    await expect(page.locator('.cb-climb-dossier-g1 .cbv1-dossier__header h1')).toHaveText(name);
  });
}

test('phone widths do not clip the map and topo column or overflow route names',async({page})=>{
  const target:any=release.records.find((r:any)=>r.kind==='site'&&r.name==='Sass De Stria')??site;
  test.skip(!target,'No G1 site');
  await page.setViewportSize({width:375,height:812});
  await page.goto(get(target.id)!);
  await expect(page.locator('.cb-climb-dossier-g1 .cbv1-dossier__header')).toBeVisible();
  if(await page.locator('.cb-photo-topo-section').count()){
    await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
    await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  }else{
    await expect(page.locator('.cb-climb-map-frame')).toBeVisible();
  }
  const state=await page.locator('.cbv1-dossier-shell .cbv1-stage__media').evaluate(el=>({
    overflow:getComputedStyle(el).overflowY,
    height:el.getBoundingClientRect().height,
    content:el.scrollHeight,
    width:el.getBoundingClientRect().width,
  }));
  expect(state.overflow).not.toBe('hidden');
  expect(state.height).toBeGreaterThan(300);
  expect(state.width).toBeLessThanOrEqual(375);
  const metrics=page.locator('.cbv1-dossier__header .cbv1-metrics');
  if(await metrics.count()){
    const geometry=await metrics.evaluate(el=>{
      const first=el.children[0]?.getBoundingClientRect(),second=el.children[1]?.getBoundingClientRect();
      return {width:el.getBoundingClientRect().width, parent:el.parentElement!.getBoundingClientRect().width,
        sameRow:!second||Math.abs(first!.top-second.top)<3};
    });
    expect(geometry.width).toBeGreaterThan(geometry.parent-3);
    expect(geometry.sameRow).toBe(true);
  }
  const row=page.locator('.cb-climb-route-row').first();
  if(await row.count()){
    const edge=await row.evaluate(el=>{
      const button=el.querySelector('.cb-climb-tick');
      return button?Math.abs(el.getBoundingClientRect().right-button.getBoundingClientRect().right):Infinity;
    });
    expect(edge).toBeLessThan(3);
  }
});

test('desktop shows reviewed photo lines in place of map and keeps grid tracks aligned',async({page})=>{
  test.skip(!approved?.photos?.length,'No verified photo overlays');
  const photo=approved.photos.find((p:any)=>p.routes.length>=20)??approved.photos[0];
  const siteId=links.byRecord.get(photo.routes[0].curatedRouteId)?.siteId;
  expect(siteId).toBeTruthy();
  await page.setViewportSize({width:1440,height:900});
  await mockApprovedPhotos(page);
  await page.goto(get(siteId!)!);
  const gallery=page.locator('.cb-photo-topo-section');
  await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  await expect(gallery).toBeVisible();
  await expect(gallery.locator('svg.cb-photo-topo-overlay line').first()).toBeAttached();
  const geometry=await page.evaluate(()=>{
    const b=(selector:string)=>document.querySelector(selector)?.getBoundingClientRect();
    const left=b('.cbv1-dossier-shell .cbv1-rail__body');
    const right=b('.cbv1-dossier-shell .cbv1-stage__media');
    const topo=b('.cb-photo-topo-section');
    return {viewport:innerWidth,
      left:left?{x:left.x,right:left.right,width:left.width}:null,
      right:right?{x:right.x,right:right.right,width:right.width}:null,
      topo:topo?{x:topo.x,right:topo.right,top:topo.top,width:topo.width}:null};
  });
  expect(geometry.left).toBeTruthy();
  expect(geometry.right).toBeTruthy();
  expect(geometry.topo).toBeTruthy();
  // The content must inherit the shared DetailLayout's horizontal padding.
  const padding=await page.locator('.cbv1-dossier-shell .cbv1-rail__body').evaluate(el=>({
    left:parseFloat(getComputedStyle(el).paddingLeft),
    right:parseFloat(getComputedStyle(el).paddingRight),
  }));
  expect(padding.left).toBeGreaterThanOrEqual(16);
  expect(padding.right).toBeGreaterThanOrEqual(16);
  expect(geometry.left!.right).toBeLessThanOrEqual(geometry.right!.x+2);
  expect(geometry.topo!.x).toBeGreaterThanOrEqual(geometry.right!.x-2);
  expect(geometry.topo!.right).toBeLessThanOrEqual(geometry.viewport+2);
  expect(geometry.topo!.top).toBeLessThan(850);
  if(process.env.CB_CAPTURE_CLIMBING_SCREENSHOTS==='1'){
    mkdirSync('build/climbing-layout',{recursive:true});
    await page.screenshot({path:'build/climbing-layout/photo-topo-desktop-1440.png'});
  }
  await expect(gallery).toBeVisible();
});
test('phone photo gallery is visible without a fixed-height sidebar or horizontal overflow',async({page})=>{
  test.skip(!approved?.photos?.length,'No approved topos');
  const photo=approved.photos.find((p:any)=>p.routes.length>=20)??approved.photos[0];
  const siteId=links.byRecord.get(photo.routes[0].curatedRouteId)?.siteId;
  await page.setViewportSize({width:390,height:844});
  await mockApprovedPhotos(page);
  await page.goto(get(siteId!)!);
  await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
  await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  const rect=await page.locator('.cbv1-dossier-shell .cbv1-stage__media').evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {width:r.width,overflow:getComputedStyle(el).overflowY,height:r.height};
  });
  const mobilePadding=await page.locator('.cbv1-dossier-shell .cbv1-rail__body').evaluate(el=>
    parseFloat(getComputedStyle(el).paddingLeft));
  expect(mobilePadding).toBeGreaterThanOrEqual(14);
  expect(rect.width).toBeLessThanOrEqual(391);
  expect(rect.overflow).not.toBe('hidden');
  expect(rect.height).toBeGreaterThan(500);
  if(process.env.CB_CAPTURE_CLIMBING_SCREENSHOTS==='1'){
    mkdirSync('build/climbing-layout',{recursive:true});
    await page.locator('.cbv1-dossier-shell .cbv1-stage__media').scrollIntoViewIfNeeded();
    await page.screenshot({path:'build/climbing-layout/photo-topo-mobile-390.png'});
  }
});

test('anonymous readers can see verified topos but cannot save ascent or edit a line',async({page})=>{
  test.skip(!approved?.photos?.length,'No G1 approved photo');
  const photo=approved.photos[0];
  const route=photo.routes[0];
  const siteId=links.byRecord.get(route.curatedRouteId)?.siteId;
  test.skip(!siteId,'No G1 parent site');
  await mockApprovedPhotos(page);
  await page.goto(get(siteId!)!);
  await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
  const tick=page.getByRole('button',{name:/Accedi per registrare/}).first();
  await expect(tick).toBeVisible();
  const authoring=page.locator('.cb-climb-authoring-toggle').first();
  await expect(authoring).toBeVisible();
  await expect(authoring).toContainText('Disegna una via');
  await authoring.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.cb-photo-topo-inline-editor')).toHaveCount(0);
});

test('approved OSM route nodes appear in satellite map with organic sector group when available',async({page})=>{
  const path='public/data/atlas/climbing-route-osm-verified-points-v1.json';
  test.skip(!existsSync(path),'No independently verified OSM route node manifest yet');
  const geo=JSON.parse(readFileSync(path,'utf8'));
  test.skip(!geo.points?.length,'No approved route points');
  const siteId=geo.points.find((p:any)=>geo.points.filter((q:any)=>q.siteId===p.siteId).length>=3)?.siteId;
  test.skip(!siteId,'No site with sufficient route locations');
  await page.setViewportSize({width:1440,height:900});
  await page.goto(get(siteId)!);
  await expect(page.locator('.cb-climb-dossier-g1 .cbv1-dossier__header')).toBeVisible();
  // With reviewed photo-topos the satellite map is intentionally replaced,
  // while GPS nodes are retained in the data and used when no photo exists.
  if(await page.locator('.cb-photo-topo-section').count()){
    await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
    await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  }else{
    await page.locator('.cb-climb-map-provenance summary').click();
    await expect(page.locator('.cb-climb-map-note')).toBeVisible();
    await expect(page.locator('.cb-climb-map-note')).toContainText('punti di vie da nodi OSM');
    await expect(page.locator('.cb-climb-map-frame .maplibregl-canvas')).toBeVisible();
  }
});

test('G1 sector dossier itself has mapped OSM route points (not only the parent site)',async({page})=>{
  const path='public/data/atlas/climbing-route-osm-verified-points-v1.json';
  test.skip(!existsSync(path),'No reviewed route coordinates');
  const geo=JSON.parse(readFileSync(path,'utf8'));
  const bySector=new Map<string,any[]>();
  for(const p of geo.points??[]){if(!p.sectorId)continue;
    const a=bySector.get(p.sectorId)??[];a.push(p);bySector.set(p.sectorId,a);}
  const selected=[...bySector.entries()].find(([,pts])=>pts.length>=3&&
    new Set(pts.map(p=>p.lat+','+p.lng)).size>=3);
  test.skip(!selected,'No mapped sector');
  const url=get(selected![0]);
  test.skip(!url,'No G1 sector permalink');
  // Independent manifests load after React mounts; the reviewed photo
  // takes precedence without erasing independently verified GPS nodes.
  const sourceReady=Promise.all([
    page.waitForResponse(response=>response.url().includes('/data/atlas/climbing-photo-topos-approved-v1.json')),
    page.waitForResponse(response=>response.url().includes('/data/atlas/climbing-route-osm-verified-points-v1.json')),
  ]);
  await page.goto(url!);
  await sourceReady;
  await expect(page.locator('.cb-climb-dossier-g1 .cbv1-dossier__header')).toBeVisible();
  if(await page.locator('.cb-photo-topo-section').count()){
    await expect(page.locator('.cb-photo-topo-section')).toBeVisible();
    await expect(page.locator('.cb-climb-map-frame')).toHaveCount(0);
  }else{
    await page.locator('.cb-climb-map-provenance summary').click();
    await expect(page.locator('.cb-climb-map-note')).toBeVisible();
    await expect(page.locator('.cb-climb-map-note')).toContainText('punti di vie da nodi OSM');
    await expect(page.locator('.cb-climb-map-frame .maplibregl-canvas')).toBeVisible({timeout:15000});
  }
});

test('index shows reviewed photo previews and loads falesie progressively',async({page})=>{
  await mockApprovedPhotos(page);
  await page.goto('/falesie/');
  const curated=page.locator('.cbv1-row').filter({has:page.locator('.cbv1-row__eyebrow',{hasText:'FALESIA VERIFICATA'})});
  await expect(curated.first()).toBeVisible();
  const n=await curated.count();
  expect(n).toBeLessThanOrEqual(16);
  if(approved?.photos?.length){
    const photo=approved.photos[0];
    const siteId=links.byRecord.get(photo.routes[0].curatedRouteId)?.siteId;
    if(siteId){
      const input=page.locator('.cb-curated-search input');
      const s=release.records.find((r:any)=>r.id===siteId);
      if(s){await input.fill(s.name);
        await expect(page.locator('.cbv1-row__media img').first()).toBeVisible();
      }
    }
  }
  await page.locator('.cb-curated-search input').fill('');
  const button=page.getByRole('button',{name:/Carica altre falesie/});
  if(await button.count()){await button.click();
    await expect.poll(()=>curated.count()).toBeGreaterThan(n);}
});


test('Climbing metadata uses accessible SVG for length and bolts, not printed glyphs',async({page})=>{
  const sample=release.records.find((record:{kind:string;lengthReportedM?:number;boltsCountReported?:number})=>
    record.kind==='route' && Number.isFinite(record.lengthReportedM) && Number.isFinite(record.boltsCountReported));
  expect(sample).toBeTruthy();
  await page.goto(get(sample.id)!);
  const facts=page.locator('.cb-detail-facts');
  const length=facts.locator('dt').filter({hasText:'Lunghezza'}).locator('svg[data-atlas-icon="ruler"]');
  const bolts=facts.locator('dt').filter({hasText:'Spit riportati'}).locator('svg[data-atlas-icon="anchor"]');
  await expect(length).toHaveAttribute('aria-hidden','true');
  await expect(bolts).toHaveAttribute('aria-hidden','true');
  await expect(facts.getByText('Non equivale ai rinvii consigliati',{exact:false})).toHaveCount(0);
});
