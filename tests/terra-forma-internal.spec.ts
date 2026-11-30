import {test,expect} from '@playwright/test';
import {mkdirSync} from 'node:fs';

/**
 * End-to-end acceptance for the ACTUAL React Atlas (not the HTML prototype).
 * All assertions use classes reused across verticals, not fixture data counts.
 */
test('refuge index has monumental heading, 2D map and related indices in the content',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/?design=terra#rifugi');
  await expect(page.locator('html')).toHaveClass(/cb-terra-forma/);
  const list=page.locator('.cb-explore-list');
  await expect(list).toBeVisible({timeout:25_000});
  await expect(list.locator('.cb-contextual-index-nav')).toBeVisible();
  await expect(list.locator('.cb-contextual-index-nav a[href*="bivacchi"]')).toBeVisible();
  await expect(list.locator('.cb-explore-search input')).toBeVisible();
  await expect(page.locator('.cb-explore-map-panel')).toBeVisible();
  const geometry=await page.evaluate(()=>{
    const left=document.querySelector('.cb-explore-list')?.getBoundingClientRect();
    const right=document.querySelector('.cb-explore-map-panel')?.getBoundingClientRect();
    return {leftRight:left?.right??0,rightLeft:right?.left??0,
      rightHeight:right?.height??0,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2};
  });
  expect(geometry.rightLeft).toBeGreaterThanOrEqual(geometry.leftRight-3);
  expect(geometry.rightHeight).toBeGreaterThan(450);
  expect(geometry.overflow).toBe(false);
  if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
    mkdirSync('build/terra-forma',{recursive:true});
    await page.screenshot({path:'build/terra-forma/refuge-index-1440.png',fullPage:true});
  }
});

test('ferrata index uses SAME editorial/map split and contextual links',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/ferrate/?design=terra');
  await expect(page.locator('.cb-ferrata-index-column')).toBeVisible({timeout:25_000});
  await expect(page.locator('.cb-ferrata-map')).toBeVisible();
  await expect(page.locator('.cb-ferrata-index-column .cb-contextual-index-nav')).toBeVisible();
  await expect(page.locator('.cb-ferrata-index-column input')).toBeVisible();
  const geometry=await page.evaluate(()=>{
    const left=document.querySelector('.cb-ferrata-index-column')!.getBoundingClientRect();
    const right=document.querySelector('.cb-ferrata-map')!.getBoundingClientRect();
    return {leftRight:left.right,rightLeft:right.left,rightHeight:right.height};
  });
  expect(geometry.rightLeft).toBeGreaterThanOrEqual(geometry.leftRight-3);
  expect(geometry.rightHeight).toBeGreaterThan(450);
  if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
    mkdirSync('build/terra-forma',{recursive:true});
    await page.screenshot({path:'build/terra-forma/ferrata-index-1440.png',fullPage:true});
  }
});

test('all mapped natural indexes have links inside the document, not a global-only menu',async({page})=>{
  for(const category of ['passi','laghi']){
    await page.goto('/'+category+'/?design=terra');
    await expect(page.locator('.cb-atlas-shell.cb-tf-index-root')).toBeVisible({timeout:25_000});
    await expect(page.locator('.cb-atlas-shell .cb-contextual-index-nav')).toBeVisible();
    await expect(page.locator('.cb-atlas-intro h1')).toBeVisible();
  }
});

test('ferrata index on mobile shows map panorama above its list, no double-scroll',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/ferrate/?design=terra');
  await expect(page.locator('.cb-ferrata-index-column')).toBeVisible({timeout:25_000});
  await expect(page.locator('.cb-ferrata-map')).toBeVisible();
  const geometry=await page.evaluate(()=>{
    const list=document.querySelector('.cb-ferrata-index-column')!.getBoundingClientRect();
    const map=document.querySelector('.cb-ferrata-map')!.getBoundingClientRect();
    return {mapTop:map.top,mapBottom:map.bottom,listTop:list.top,
      totalWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,
      listOverflow:getComputedStyle(document.querySelector('.cb-ferrata-index-column')!).overflowY};
  });
  expect(geometry.mapTop).toBeLessThan(geometry.listTop);
  expect(geometry.mapBottom).toBeLessThanOrEqual(geometry.listTop+3);
  expect(geometry.totalWidth).toBeLessThanOrEqual(geometry.clientWidth+2);
  expect(geometry.listOverflow).not.toBe('scroll');
  if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
    mkdirSync('build/terra-forma',{recursive:true});
    await page.screenshot({path:'build/terra-forma/ferrata-index-390.png',fullPage:true});
  }
});


test('crag catalog mobile puts verified map panorama before editorial hero and route rows',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/falesie/?design=terra');
  await expect(page.locator('.cb-curated-map')).toBeVisible({timeout:25_000});
  await expect(page.locator('.cb-curated-hero')).toBeVisible();
  await expect(page.locator('.cb-contextual-index-nav')).toBeVisible();
  const geometry=await page.evaluate(()=>{
    const map=document.querySelector('.cb-curated-map')!.getBoundingClientRect();
    const hero=document.querySelector('.cb-curated-hero')!.getBoundingClientRect();
    const body=document.documentElement;
    return {mapTop:map.top,mapBottom:map.bottom,heroTop:hero.top,
      totalWidth:body.scrollWidth,width:body.clientWidth};
  });
  expect(geometry.mapTop).toBeLessThan(geometry.heroTop);
  expect(geometry.mapBottom).toBeLessThanOrEqual(geometry.heroTop+4);
  expect(geometry.totalWidth).toBeLessThanOrEqual(geometry.width+2);
  if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
    mkdirSync('build/terra-forma',{recursive:true});
    await page.screenshot({path:'build/terra-forma/falesie-index-390.png',fullPage:true});
  }
});
