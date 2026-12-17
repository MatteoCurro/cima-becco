import { test, expect } from '@playwright/test';

test('Home: i collegamenti principali aprono la categoria giusta',async({page})=>{
  await page.goto('/');
  await page.locator('.cbv1-home .sideNav a[href="/itinerari/"]').click();
  await expect(page).toHaveURL(/itinerari\/$/);
  await expect(page.locator('.cb-browse-tabs a.is-active')).toHaveText('Itinerari',{timeout:30_000});
  await expect(page.locator('.cb-browse-tabs a[href="/#routes"]')).toHaveCount(0);
  // The secondary network URL remains reachable, without being a primary tab.
  await page.goto('/#routes');
  await expect(page.locator('.cb-browse-tabs [aria-selected=true]')).toHaveText('Rete sentieristica',{timeout:30_000});
  // Switch within the already mounted MapApp: #map must no longer keep routes.
  await page.evaluate(()=>{window.location.hash='#map';});
  await expect(page.locator('.cb-browse-tabs a.is-active')).toHaveText('Cime',{timeout:30_000});
});

test('Home: un click su Cime ignora la precedente modalità Sentieri',async({page})=>{
  await page.addInitScript(()=>sessionStorage.setItem('hillgpx:mode','routes'));
  await page.goto('/');
  await page.locator('.cb-explore-trigger').click();
  await page.getByRole('dialog',{name:'Esplora Cima Becco'}).getByRole('link',{name:/Cime/}).first().click();
  await expect(page).toHaveURL(/#map$/);
  await expect(page.locator('.cb-browse-tabs a.is-active')).toHaveText('Cime',{timeout:30_000});
});

test('Menu Esplora: chiusura con Escape e comando esplicito',async({page})=>{
  await page.goto('/');
  const trigger=page.locator('.cb-explore-trigger');
  const menu=page.locator('#cb-explore-menu');
  await trigger.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await expect(menu).toBeVisible();
  await menu.getByRole('button',{name:'Chiudi Esplora'}).click();
  await expect(menu).toHaveCount(0);
});

test('Rotellina: scorrimento indipendente del rail della home',async({page})=>{
  await page.setViewportSize({width:1280,height:500});
  await page.goto('/');
  const rail=page.locator('.cbv1-home .cbv1-rail__scroll');
  await expect(rail).toBeVisible();
  const before=await rail.evaluate(el=>el.scrollTop);
  await rail.hover();
  await page.mouse.wheel(0,410);
  await expect.poll(()=>rail.evaluate(el=>el.scrollTop)).toBeGreaterThan(before);
});

test('Ricerca cime: trova una vetta non presente fra le 74 vette in evidenza',async({page})=>{
  await page.goto('/');
  await page.locator('.cb-explore-trigger').click();
  const search=page.getByRole('searchbox',{name:/Cerca una cima, un sentiero/});
  await search.fill('Monte Piana');
  await expect(page.locator('.searchbar-results .result-name').filter({hasText:/^Monte Piana$/}).first())
    .toBeVisible({timeout:30_000});
});

