import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 · un solo indice ferrate per G2 verificati e G0 Cortina', () => {
  for (const width of [390, 1440]) {
    test(`dati veri, ricerca, pin e layout senza overflow a ${width}px`, async ({page}) => {
      test.setTimeout(100_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/ferrate/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('Ferrate');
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
        has:page.locator('.cbv1-row__eyebrow',{hasText:'DOCUMENTO CORTINA'}),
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
      await expect(shell.locator('.cbv1-ferrata__stage-note')).toHaveCount(0);
      await expect(shell.locator('footer').getByRole('link',{name:'Sicurezza'})).toHaveCount(1);
      await expect(shell.getByText('Fonti e sicurezza',{exact:true})).toHaveCount(0);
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
    await expect(page.locator('.cbv1-row__eyebrow',{hasText:'DOCUMENTO CORTINA'})).toHaveCount(0);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
  });


  for (const width of [390, 1440]) {
    test('@dossier ferrata G2: shell unica e URL storico inerte a '+width+'px', async ({page}) => {
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:900});
      await page.goto('/ferrate/?design=cimabecco-v1');
      const official=page.locator('a.cbv1-row[href^="/ferrate/"]:not([href*="/fonti/"])').first();
      await expect(official).toBeVisible({timeout:30_000});
      const href=await official.getAttribute('href');
      expect(href).toMatch(/^\/ferrate\/[a-z0-9-]+\/$/);
      await page.goto(href+'?design=cimabecco-v1');
      const shell=page.locator('.cbv1-dossier-shell');
      await expect(shell).toHaveCount(1);
      await expect(shell.locator('.cbv1-stage .cb-location-side-map')).toHaveCount(1);
      await expect(shell.locator('h1')).toHaveCount(1);
      await expect(shell.getByRole('link',{name:/Tutte le ferrate/})).toBeVisible();
      await expect(page.locator('.cb-location-body')).toHaveCount(0);
      await expect(page.locator('.cb-explore-page > .site-header')).toHaveCount(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
      await page.goto(href+'?design=classic');
      await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
      await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
      await expect(page.locator('.cbv1-shell--balanced')).toBeVisible({timeout:40_000});
    });
  }

  test('solo i G2 hanno link e preview geografica; il il parametro storico non cambia tema',async ({page})=>{
    await page.goto('/ferrate/?design=cimabecco-v1');
    const official=page.locator('a.cbv1-row[href^="/ferrate/"]:not([href*="/fonti/"])').first();
    await expect(official).toBeVisible({timeout:30_000});
    const href=await official.getAttribute('href');
    expect(href).toMatch(/^\/ferrate\/[a-z0-9-]+\/$/);
    await page.goto('/ferrate/?design=classic');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
  });
  for (const [width,query,slug] of [
    [390,'Via ferrata Colodri – Colt','colodri-colt'],
    [1440,'Centenario al Pian Serrada','ferrata-centenario-pian-serrada-resegone'],
  ] as const) {
    test(`Ferrate: filtri allineati e click del pin apre il permalink pubblicato a ${width}px`,async({page})=>{
      test.setTimeout(60_000);
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.setViewportSize({width,height:900});
      // Render real MapLibre geometry and actual pointer clicks without making
      // this regression depend on third-party tiles. The catalog is not mocked.
      await page.route(/tiles\.openfreemap\.org\/styles\/(positron|liberty)/,
        route=>route.fulfill({json:{version:8,sources:{},layers:[{
          id:'background',type:'background',paint:{'background-color':'#e4ede3'},
        }]}}));
      const index=await page.goto('/ferrate/');
      expect(index?.status()).toBe(200);
      const shell=page.locator('.cbv1-shell--index');
      const filters=shell.locator('.cb-ferrata-index-controls');
      const search=filters.getByRole('searchbox',{name:'Cerca ferrata'});
      const grade=filters.getByRole('combobox',{name:'Grado nella scala della fonte'});
      await expect(search).toBeVisible();
      await expect(grade).toBeVisible();
      const bounds=await filters.boundingBox();
      expect(bounds!.height).toBeLessThan(235);
      const a=await search.boundingBox(),b=await grade.boundingBox();
      if(width>=1100) expect(Math.abs(a!.y-b!.y)).toBeLessThanOrEqual(3);
      else expect(b!.y-(a!.y+a!.height)).toBeGreaterThanOrEqual(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);

      await search.fill(query);
      const canonical='/ferrate/'+slug+'/';
      const row=shell.locator('a.cbv1-row[href="'+canonical+'"]');
      await expect(row).toBeVisible();
      await expect(shell.locator('a.cbv1-row:not([href*="/fonti/"])')).toHaveCount(1);
      const canvas=shell.locator('.cb-atlas-map canvas.maplibregl-canvas');
      await expect(canvas).toBeVisible();
      const preview=shell.getByRole('complementary',{name:'Ferrata selezionata sulla mappa'});
      await expect.poll(async()=>{
        if(await preview.isVisible())return true;
        await canvas.scrollIntoViewIfNeeded();
        const box=await canvas.boundingBox();
        if(!box)return false;
        await canvas.click({position:{x:box.width/2,y:box.height/2},force:true,timeout:4000});
        return await preview.isVisible();
      },{timeout:20_000,intervals:[400,800,1200]}).toBe(true);
      const link=preview.getByRole('link',{name:'Apri scheda documentata'});
      await expect(link).toHaveAttribute('href',canonical);
      await expect(link.locator('svg[aria-hidden="true"]')).toHaveCount(1);
      await expect(search).toHaveValue(query);
      const detail=page.waitForNavigation();
      await link.click();
      expect((await detail)?.status()).toBe(200);
      await expect(page).toHaveURL(canonical);
      await expect(page.locator('.cbv1-dossier-shell h1')).toBeVisible();
    });
  }

});
