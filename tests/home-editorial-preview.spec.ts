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
