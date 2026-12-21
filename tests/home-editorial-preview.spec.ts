import { test, expect } from '@playwright/test';

// Questa verifica richiede gli asset generati da npm run build.
test.skip(!process.env.CB_HOME_PREVIEW, 'Richiede preview della build pubblicata');
test('Home: focus editoriale stabile nel giorno e senza vette GeoNames legacy',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/Cime delle Dolomiti|Le vette più alte/})).toHaveCount(0);
  await expect(page.locator('.cbv1-home')).toBeVisible({timeout:30_000});
  await expect(page.locator('.cbv1-home .featuredItem').first()).toBeVisible({timeout:30_000});
  const hero=page.locator('.cbv1-home .editorialHero');
  await expect(hero).not.toContainText('La montagna, in primo piano.');
  const title=await hero.innerText();
  const links=await page.locator('.cbv1-home .featuredItem[href]').evaluateAll(items=>
    items.map(item=>item.getAttribute('href')||''));
  expect(links.some(href=>/\/route\/[^/]+\/$/.test(href))).toBe(true);
  expect(links.some(href=>/\/(comuni|borghi)\/[^/]+\/$/.test(href))).toBe(true);
  expect(links.some(href=>/\/rifugi\/[^/]+\/$/.test(href))).toBe(true);
  expect(links.every(href=>!href.includes('/place/gn'))).toBe(true);
  await page.reload();
  await expect(page.locator('.cbv1-home')).toBeVisible({timeout:30_000});
  await expect(hero).toHaveText(title,{timeout:30_000});
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('.cbv1-home .featuredList')).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
});

for(const width of [320,390,1440]){
  test(`Home: symbols are SVG and the arrow never covers editorial copy at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    const home=page.locator('.cbv1-home');
    const row=home.locator('.featuredItem').first();
    await expect(row).toBeVisible({timeout:30_000});
    await expect(row.locator('svg.featuredArrow')).toHaveAttribute('aria-hidden','true');
    await expect(row.locator('svg.featuredGlyph')).toHaveAttribute('aria-hidden','true');
    await expect(row).not.toContainText('↗');
    const ctas=home.locator('.homeSecondary a');
    await expect(ctas.locator('svg')).toHaveCount(2);
    await expect(home.getByRole('link',{name:"Fonti dell'Atlante"})).toHaveCount(0);
    await expect(page.locator('.site-footer').getByRole('link',{name:'Fonti e crediti'})).toHaveCount(1);
    const overlaps=await home.locator('.featuredItem').evaluateAll(rows=>rows.some(item=>{
      const copy=item.querySelector('.featuredCopy')?.getBoundingClientRect();
      const arrow=item.querySelector('.featuredArrow')?.getBoundingClientRect();
      return !copy||!arrow||copy.width<=0||copy.right>arrow.left;
    }));
    expect(overlaps).toBe(false);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(2);
  });
}


test('Public atlas links keep human labels while the back symbol is SVG',async({page})=>{
  await page.goto('/comuni/montorso-vicentino/');
  const header=page.locator('.cbv1-dossier-shell');
  await expect(header.getByRole('heading',{name:'Montorso Vicentino',exact:true})).toBeVisible({timeout:30_000});
  const back=header.getByRole('link',{name:'Esplora i paesi'});
  await expect(back.locator('svg[data-atlas-icon="arrow-left"]')).toHaveAttribute('aria-hidden','true');
  await expect(back).not.toContainText('←');
});
