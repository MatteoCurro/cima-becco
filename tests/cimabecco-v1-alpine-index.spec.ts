import { expect, test } from '@playwright/test';

const sections = [
  { hash: 'rifugi', label: 'RIFUGI.', href: /^\/(?:rifugi)\/[^/]+\/$/ },
  { hash: 'bivacchi', label: 'BIVACCHI E RICOVERI.', href: /^\/(?:bivacchi)\/[^/]+\/$/ },
  { hash: 'paesi', label: 'PAESI.', href: /^\/(?:borghi|comuni|paesi)\/[^/]+\/$/ },
] as const;

test('Comune diretto: lo stato di caricamento non mostra un falso dossier mancante',async({page})=>{
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/data/atlas/municipalities-v1.json',async route=>{
    await pending;
    await route.continue();
  });
  try {
    await page.goto('/comuni/cassago-brianza/',{waitUntil:'domcontentloaded'});
    const loading=page.getByRole('status').filter({hasText:'Caricamento della scheda'});
    await expect(loading).toBeVisible({timeout:30_000});
    await expect(page.getByRole('heading',{name:'Questa tappa ci sfugge.'})).toHaveCount(0);
  } finally { release(); }
  await expect(page.locator('.cbv1-dossier-shell').getByRole('heading',{name:'Cassago Brianza',exact:true}))
    .toBeVisible({timeout:40_000});
  await expect(page).toHaveURL('/comuni/cassago-brianza/');
  await expect(page.getByRole('status').filter({hasText:'Caricamento della scheda'})).toHaveCount(0);
});

test.describe('CimaBecco V1 — un unico indice sui cataloghi reali', () => {
  for (const section of sections) {
    for (const width of [390, 1440]) {
      test(`${section.hash}: stesso template, filtro reale e mappa persistente a ${width}px`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height: 850 });
        await page.goto('/?design=cimabecco-v1#' + section.hash);
        const shell = page.locator('.cbv1-shell--index');
        await expect(shell).toBeVisible({ timeout: 30_000 });
        await expect(shell.locator('.cbv1-index__title')).toHaveText(section.label);
        const first = shell.locator('a.cbv1-row').first();
        await expect(first).toBeVisible({ timeout: 30_000 });
        expect(await first.getAttribute('href')).toMatch(section.href);

        const search = shell.locator('.cbv1-rail__filters input[type=search]');
        await expect(search).toBeVisible();
        const map = shell.locator('.cbv1-stage__media .cb-atlas-map').first();
        await expect(map).toBeVisible({ timeout: 30_000 });
        await map.evaluate(el => el.setAttribute('data-cbv1-map-instance', 'persistent'));

        // Search never tears down the map or the shared shell.
        await search.fill('ricerca-di-prova-cbv1-senza-risultati-9999');
        await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
        await expect(map).toHaveAttribute('data-cbv1-map-instance', 'persistent');
        await search.fill('');
        await expect(first).toBeVisible();

        const dimensions = await page.evaluate(() => {
          const stage = document.querySelector('.cbv1-stage')!.getBoundingClientRect();
          const rail = document.querySelector('.cbv1-rail')!.getBoundingClientRect();
          return { stageTop: stage.top, stageHeight: stage.height, railTop: rail.top,
            overflow: document.documentElement.scrollWidth - window.innerWidth };
        });
        expect(dimensions.overflow).toBeLessThanOrEqual(3);
        if (width > 730) {
          expect(dimensions.stageHeight).toBeGreaterThanOrEqual(840);
        } else {
          expect(dimensions.stageTop).toBeLessThan(dimensions.railTop);
        }
      });
    }
  }


  for(const section of sections.slice(0,2)){
    test(section.hash+': @dossier V1 usa un solo stage e ritorno all’indice',async({page})=>{
      test.setTimeout(110_000);
      await page.setViewportSize({width:390,height:850});
      await page.goto('/?design=cimabecco-v1#'+section.hash);
      const first=page.locator('.cbv1-shell--index a.cbv1-row').first();
      await expect(first).toBeVisible({timeout:30_000});
      const href=await first.getAttribute('href');
      expect(href).toMatch(section.href);
      await page.goto(href+'?design=cimabecco-v1');
      const shell=page.locator('.cbv1-dossier-shell');
      await expect(shell).toHaveCount(1);
      await expect(shell.locator('h1')).toHaveCount(1);
      await expect(shell.locator('#cb-place-map .cb-atlas-map')).toBeVisible({timeout:30_000});
      await expect(shell.locator('a.cbv1-dossier__back')).toHaveAttribute('href','/#'+section.hash);
      await expect(page.locator('.cb-location-body')).toHaveCount(0);
      await expect(page.locator('.cb-explore-page > .site-header')).toHaveCount(0);
      await expect(page.locator('.cbv1-floating-nav-root .site-header')).toHaveCount(1);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
      await page.goto(href+'?design=classic');
      await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
      await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
      await expect(page.locator('.cbv1-shell--balanced')).toBeVisible({timeout:40_000});
    });
  }

  test('la selezione categoria con link canonico mantiene il layout condiviso', async ({page}) => {
    await page.goto('/?design=cimabecco-v1#rifugi');
    await expect(page.locator('.cbv1-index__title')).toHaveText('RIFUGI.');
    const tabs = page.locator('.cbv1-rail__categories');
    await tabs.getByRole('tab', {name:'Bivacchi'}).click();
    await expect(page).toHaveURL(/#bivacchi$/);
    await expect(page.locator('.cbv1-index__title')).toHaveText('BIVACCHI E RICOVERI.');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
  });

  test('parametro storico inerte conserva gli indici legacy senza cancellare i dati', async ({page}) => {
    await page.goto('/?design=cimabecco-v1#paesi');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
    await page.goto('/?design=classic#paesi');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
  });
});
