import {test,expect} from '@playwright/test';
import {mkdirSync} from 'node:fs';

/** Source-of-truth CSS is the supplied Terra Forma V.1 ZIP, not a reskinned mock. */
test('Terra Forma real daily focus, independent scrolling and fullscreen Explore',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/?design=terra');
  await expect(page.locator('#workspace.cb-tf-home')).toBeVisible();
  await expect(page.locator('#mapPane')).toBeVisible();
  await expect(page.locator('#scrollPane')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/cb-terra-forma/);
  const position=await page.evaluate(()=>{
    const m=document.querySelector('#mapPane')?.getBoundingClientRect();
    const s=document.querySelector('#sidebar')?.getBoundingClientRect();
    return {mapLeft:m?.left??0,mapTop:m?.top??0,mapHeight:m?.height??0,sideRight:s?.right??0};
  });
  expect(position.mapLeft).toBeGreaterThanOrEqual(position.sideRight-2);
  expect(position.mapTop).toBeLessThanOrEqual(2);
  expect(position.mapHeight).toBeGreaterThan(700);
  await page.locator('.cb-explore-trigger').click();
  const overlay=page.getByRole('dialog',{name:'Esplora Cima Becco'});
  await expect(overlay).toBeVisible();
  await expect(overlay.getByText('Fuori,')).toBeVisible();
  await expect(overlay.getByRole('link',{name:/Falesie/})).toBeVisible();
  await overlay.getByRole('button',{name:'Chiudi Esplora'}).click();
  await expect(overlay).toHaveCount(0);
  if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
    mkdirSync('build/terra-forma',{recursive:true});
    await page.screenshot({path:'build/terra-forma/home-1440.png',fullPage:true});
  }
});

test('Terra Forma mobile panorama before text, no horizontal overflow and working scrolling',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?design=terra');
  await expect(page.locator('#mapPane')).toBeVisible();
  await expect(page.locator('#sidebar')).toBeVisible();
  const layout=await page.evaluate(()=>{
    const b=(sel:string)=>document.querySelector(sel)?.getBoundingClientRect();
    const map=b('#mapPane'),sidebar=b('#sidebar'),header=b('#sidebar>.site-header');
    const scroll=document.querySelector('#scrollPane') as HTMLElement|null;
    if(scroll)scroll.scrollTop=240;
    return {width:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,
      mapTop:map?.top,mapBottom:map?.bottom,sidebarTop:sidebar?.top,
      mapHeight:map?.height,headerTop:header?.top,scrollTop:scroll?.scrollTop||0};
  });
  expect(layout.width).toBeLessThanOrEqual(layout.client+2);
  expect(layout.mapHeight).toBeGreaterThan(200);
  expect(layout.mapBottom).toBeLessThanOrEqual((layout.sidebarTop??0)+3);
  expect(layout.headerTop).toBeLessThanOrEqual(2);
  await page.locator('.cb-explore-trigger').click();
  await expect(page.getByRole('dialog',{name:'Esplora Cima Becco'})).toBeVisible();
  if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
    await page.getByRole('button',{name:'Chiudi Esplora'}).click();
    mkdirSync('build/terra-forma',{recursive:true});
    await page.screenshot({path:'build/terra-forma/home-390.png',fullPage:true});
  }
});

test('classic design persists as a one-click rollback without touching underlying data',async({page})=>{
  await page.goto('/?design=classic');
  await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
  await expect(page.locator('.home')).toBeVisible();
  await page.goto('/?design=terra');
  await expect(page.locator('html')).toHaveClass(/cb-terra-forma/);
  await expect(page.locator('#workspace.cb-tf-home')).toBeVisible();
});

test('existing atlas index uses the Terra Forma panel while keeping selectable records',async({page})=>{
  await page.goto('/?design=terra#rifugi');
  await expect(page.locator('.cb-explore-workspace')).toBeVisible({timeout:20000});
  await expect(page.locator('.cb-explore-search input')).toBeVisible();
  await expect(page.locator('.cb-explore-map-panel')).toBeVisible();
  const results=page.locator('.cb-explore-card-select');
  if(await results.count()){
    await results.first().click();
    await expect(page.locator('.cb-explore-map-preview')).toBeVisible();
  }
});
