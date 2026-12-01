import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 · un solo indice ferrate per G2 verificati e G0 Cortina', () => {
  for (const width of [390, 1440]) {
    test(`dati veri, ricerca, pin e layout senza overflow a ${width}px`, async ({page}) => {
      test.setTimeout(100_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/ferrate/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('FERRATE.');
      await expect(shell.locator('.cbv1-index__results a.cbv1-row').first()).toBeVisible({timeout:30_000});

      const mapped=shell.locator('.cbv1-explore__map .cb-atlas-map');
      await expect(mapped).toBeVisible({timeout:30_000});
      await mapped.evaluate(el=>el.setAttribute('data-ferrata-map-instance','same'));
      const search=shell.locator('.cbv1-rail__filters input[type=search]');
      await expect(search).toBeVisible();
      await search.fill('cb-v1-ricerca-impossibile-0123456');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await expect(mapped).toHaveAttribute('data-ferrata-map-instance','same');
      await search.fill('');
      await expect(shell.locator('.cbv1-row').first()).toBeVisible();

      // Documentary G0 rows never have fabricated coordinates or a G2 canonical href.
      const source=shell.locator('.cbv1-row').filter({
        has:page.locator('.cbv1-row__eyebrow',{hasText:'DOCUMENTO CORTINA · G0'}),
      }).first();
      // The G0 documents may follow >40 verified G2 dossiers. Test the real
      // pagination instead of assuming they are visible in the first batch.
      for(let pageIndex=0;pageIndex<20 && await source.count()===0;pageIndex++){
        const more=shell.getByRole('button',{name:/Mostra altri risultati/});
        if(!(await more.count()))break;
        await more.click();
      }
      await expect(source).toBeVisible({timeout:30_000});
      expect(await source.getAttribute('href')).toMatch(/^\/ferrate\/fonti\/cortina\/[a-z0-9-]+\/$/);
      const note=shell.locator('.cbv1-ferrata__stage-note');
      await expect(note).toContainText('non attacchi');
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
    });
  }

  test('filtro grado tecnico non attribuisce gradi ai documenti G0',async ({page})=>{
    await page.goto('/ferrate/?design=cimabecco-v1');
    const select=page.locator('.cbv1-rail__filters select').first();
    await expect(select).toBeVisible();
    // The verified G2 grade options are populated by async catalog fetches.
    // WebKit can paint the select before the data arrives: await a REAL option.
    const options=select.locator('option:not([value=""])');
    await expect.poll(()=>options.count(),{timeout:30_000}).toBeGreaterThan(0);
    const value=await options.first().getAttribute('value');
    expect(value).toBeTruthy();
    await select.selectOption(value!);
    await expect(page.locator('.cbv1-row__eyebrow',{hasText:'DOCUMENTO CORTINA · G0'})).toHaveCount(0);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
  });


  for (const width of [390, 1440]) {
    test('@dossier G2 delle ferrate usa una sola shell V1 e mantiene classic a '+width+'px', async ({page}) => {
      test.setTimeout(100_000);
      await page.setViewportSize({width,height:900});
      await page.goto('/ferrate/?design=cimabecco-v1');
      const official=page.locator('.cbv1-row').filter({
        has:page.locator('.cbv1-row__eyebrow',{hasText:'G2'}),
      }).first();
      await expect(official).toBeVisible({timeout:30_000});
      const href=await official.getAttribute('href');
      expect(href).toMatch(new RegExp('^/ferrate/[a-z0-9-]+/
      await page.goto(href+'?design=cimabecco-v1');
      const shell=page.locator('.cbv1-dossier-shell');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-stage .cb-location-side-map')).toHaveCount(1);
      await expect(shell.getByRole('link',{name:/Tutte le ferrate/})).toBeVisible();
      await expect(page.locator('.cb-location-body')).toHaveCount(0);
      await expect(shell.locator('h1')).toHaveCount(1);
      await expect(page.locator('.cb-explore-page > .site-header')).toHaveCount(0);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
      await page.goto(href+'?design=classic');
      await expect(page.locator('.cbv1-dossier-shell')).toHaveCount(0);
      await expect(page.locator('.cb-location-body')).toHaveCount(1);
      await expect(page.locator('.cb-explore-page > .site-header')).toHaveCount(1);
    });
  }

  test('solo i G2 hanno link e preview geografica; il classic resta reversibile',async ({page})=>{
    await page.goto('/ferrate/?design=cimabecco-v1');
    const official=page.locator('.cbv1-row').filter({
      has:page.locator('.cbv1-row__eyebrow',{hasText:'G2'}),
    }).first();
    await expect(official).toBeVisible({timeout:30_000});
    const href=await official.getAttribute('href');
    expect(href).toMatch(/^\/ferrate\/[a-z0-9-]+\/$/);
    await page.goto('/ferrate/?design=classic');
    await expect(page.locator('.cbv1-shell')).toHaveCount(0);
    await expect(page.locator('.cb-ferrata-catalogue .cb-ferrata-filters')).toBeVisible();
  });
});
));
      await page.goto(href+'?design=cimabecco-v1');
      const shell=page.locator('.cbv1-dossier-shell');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-stage .cb-location-side-map')).toHaveCount(1);
      await expect(shell.getByRole('link',{name:/Tutte le ferrate/})).toBeVisible();
      await expect(page.locator('.cb-location-body')).toHaveCount(0);
      await expect(shell.locator('h1')).toHaveCount(1);
      await expect(page.locator('.cb-explore-page > .site-header')).toHaveCount(0);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
      await page.goto(href+'?design=classic');
      await expect(page.locator('.cbv1-dossier-shell')).toHaveCount(0);
      await expect(page.locator('.cb-location-body')).toHaveCount(1);
      await expect(page.locator('.cb-explore-page > .site-header')).toHaveCount(1);
    });
  }

  test('solo i G2 hanno link e preview geografica; il classic resta reversibile',async ({page})=>{
    await page.goto('/ferrate/?design=cimabecco-v1');
    const official=page.locator('.cbv1-row').filter({
      has:page.locator('.cbv1-row__eyebrow',{hasText:'G2'}),
    }).first();
    await expect(official).toBeVisible({timeout:30_000});
    const href=await official.getAttribute('href');
    expect(href).toMatch(/^\/ferrate\/[a-z0-9-]+\/$/);
    await page.goto('/ferrate/?design=classic');
    await expect(page.locator('.cbv1-shell')).toHaveCount(0);
    await expect(page.locator('.cb-ferrata-catalogue .cb-ferrata-filters')).toBeVisible();
  });
});
