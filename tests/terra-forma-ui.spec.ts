import {test,expect} from '@playwright/test';
import {mkdirSync} from 'node:fs';

/** Legacy filename retained for the workflow only; the runtime has one theme. */
for(const width of [320,390,768,1024,1440]) {
  test('Demo canonica: shell, navigazione e scroll a '+width+'px', async ({page})=>{
    // The full home boots WebGL and background atlas data on shared CI runners.
    // Keep every assertion; allow adequate time for the complete interaction.
    test.setTimeout(60_000);
    await page.setViewportSize({width,height:900});
    await page.goto('/',{waitUntil:'domcontentloaded'});
    const shell=page.locator('.cbv1-home');
    await expect(shell).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    const rail=shell.locator('.cbv1-rail'),stage=shell.locator('.cbv1-stage');
    const left=await rail.boundingBox(),right=await stage.boundingBox();
    expect(left).not.toBeNull();expect(right).not.toBeNull();
    if(width>730){
      expect(Math.abs(left!.x+left!.width-right!.x)).toBeLessThan(3);
      expect(right!.height).toBeGreaterThan(800);
      if(width>980)expect(Math.abs(left!.width/width-.42)).toBeLessThan(.02);
    }else{
      expect(right!.y+right!.height).toBeLessThanOrEqual(left!.y+3);
      const brand=page.locator('.cbv1-floating-nav-root .cbv1-mobile-brand');
      await expect(brand).toBeVisible();
      const expand=shell.locator('.cbv1-stage__expand');
      await expand.click();
      await expect(expand).toHaveAttribute('aria-expanded','true');
      expect((await stage.boundingBox())!.height).toBeGreaterThan(750);
      await expand.click();
      await expect(expand).toHaveAttribute('aria-expanded','false');
      await expect.poll(async()=> (await stage.boundingBox())?.height??0).toBeLessThan(800);
      await page.evaluate(()=>window.scrollTo(0,300));
      await expect(brand).toBeInViewport();
      await page.evaluate(()=>window.scrollTo(0,0));
    }
    await expect(page.locator('.cbv1-floating-nav-root .cb-explore-trigger')).toBeVisible();
    await page.locator('.cb-explore-trigger').click();
    const menu=page.getByRole('dialog',{name:'Esplora Cima Becco'});
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('heading')).toContainText('Esplora.');
    await expect(menu.getByRole('link',{name:/Falesie/})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+3);
    if(process.env.CB_CAPTURE_TERRA_SCREENSHOTS==='1'){
      mkdirSync('build/terra-forma',{recursive:true});
      await page.screenshot({path:'build/terra-forma/home-'+width+'.png',fullPage:true});
    }
  });
}
test('Parametri e preferenze storiche non riattivano temi archiviati',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('cimabecco:design','classic'));
  for(const path of ['/?design=classic','/?design=terra','/falesie/','/?design=classic#rifugi']){
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('.cbv1-shell')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
  }
});
test('Indice: gerarchia e scala tipografica editoriale',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/#rifugi');
  const index=page.locator('.cbv1-index');
  await expect(index).toBeVisible();
  const typography=await index.locator('h1').evaluate(el=>{
    const css=getComputedStyle(el);
    return {font:css.fontFamily,size:parseFloat(css.fontSize),weight:css.fontWeight};
  });
  expect(typography.font).toContain('Archivo');
  expect(typography.size).toBeCloseTo(63.36,0);
  expect(typography.weight).toBe('900');
  const heading=await index.locator('.cbv1-index__heading').boundingBox();
  const filters=await index.locator('.cbv1-rail__filters').boundingBox();
  const results=await index.locator('.cbv1-index__count').boundingBox();
  expect(heading!.y+heading!.height).toBeLessThanOrEqual(filters!.y+1);
  expect(filters!.y+filters!.height).toBeLessThanOrEqual(results!.y+1);
});
