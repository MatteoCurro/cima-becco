import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.describe('CimaBecco V1 · cime G2 verificate e GeoNames G0 non promossi',()=>{
  for(const width of [390,1440]){
    test(`unico AtlasShell, G2 veri, filtri e stessa mappa a ${width}px`,async({page})=>{
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/cime/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-summit-shell.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:40_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('CIME.');
      const g2=shell.locator('a.cbv1-row').first();
      await expect(g2).toBeVisible({timeout:40_000});
      expect(await g2.getAttribute('href')).toMatch(/^\/cime\/[a-z0-9-]+\/$/);
      const source=await page.request.get('/data/atlas/summits-v1.json');
      expect(source.status()).toBe(200);
      const release=await source.json() as {releaseChannel:string;isPublished:boolean;entities:unknown[]};
      expect(release.releaseChannel).toBe('GEONAMES_SUMMITS_G2');
      expect(release.isPublished).toBe(true);
      expect(release.entities.length).toBeGreaterThanOrEqual(80);
      await expect(shell.locator('.cbv1-summits__counts')).toContainText('dossier G2');
      // Credit metadata remains in the source, displayed at /fonti-e-crediti/.
      await expect(shell.locator('.cbv1-row__media figcaption')).toHaveCount(0);

      const map=shell.locator('.cbv1-route__map .map');
      await expect(map).toBeVisible({timeout:40_000});
      await expect(map).toHaveAttribute('data-cbv1-render-phase',
        /^(ready|slow|degraded)$/,{timeout:17_000});
      await expect(map).toHaveCount(1);
      await map.evaluate(el=>el.setAttribute('data-summits-map-instance','stable'));
      const quality=shell.locator('#cbv1-summit-quality');
      const search=shell.locator('#cbv1-summit-query');
      const sort=shell.locator('#cbv1-summit-sort');
      await expect(quality).toBeVisible();
      await expect(search).toBeVisible();
      await expect(sort).toBeVisible();
      await quality.selectOption('G2');
      await sort.selectOption('height');
      await expect(shell.locator('a.cbv1-row').first()).toBeVisible();
      await expect(map).toHaveAttribute('data-summits-map-instance','stable');
      await search.fill('ricerca-impossibile-vetta-987654321');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await search.fill('');
      await expect(shell.locator('a.cbv1-row').first()).toBeVisible();
      await expect(map).toHaveAttribute('data-summits-map-instance','stable');

      await quality.selectOption('G0');
      await expect(shell.locator('a.cbv1-row[href^="/cime/"]')).toHaveCount(0);
      // Source-only records are selectable on the map, never SEO-canonical.
      const sourceRow=shell.locator('.cbv1-row--source').first();
      if(await sourceRow.count()){
        await expect(sourceRow).toContainText('G0');
        await sourceRow.getByRole('button',{name:/Inquadra la cima di fonte sulla mappa/}).click();
        await expect(map).toHaveAttribute('data-summits-map-instance','stable');
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))
        .toBeLessThanOrEqual(3);
      if(process.env.CB_CAPTURE_CBV1_CARTO==='1'){
        mkdirSync('build/cimabecco-v1',{recursive:true});
        await page.screenshot({
          path:`build/cimabecco-v1/cime-${width}-${test.info().project.name}.png`,
          fullPage:false,
        });
      }
    });
  }

  test('hover non rimonta la mappa, G2 mantiene permalink e licenza',async({page})=>{
    await page.goto('/cime/?design=cimabecco-v1');
    const shell=page.locator('.cbv1-summit-shell');
    await expect(shell).toBeVisible({timeout:40_000});
    const first=shell.locator('a.cbv1-row').first();
    await expect(first).toBeVisible({timeout:40_000});
    await first.hover();
    await expect(shell.locator('.cbv1-route__map .map')).toHaveCount(1);
    const url=await first.getAttribute('href');
    expect(url).toMatch(/^\/cime\/[a-z0-9-]+\/$/);
    const caption=shell.locator('.cbv1-row__media figcaption').first();
    if(await caption.count())expect((await caption.innerText()).trim()).toBeTruthy();
    await expect(shell.locator('.cbv1-summits__focus').first()).toBeVisible();
  });

  test('mappa fullscreen mobile V1 e classic reversibile',async({page})=>{
    await page.setViewportSize({width:390,height:850});
    await page.goto('/cime/?design=cimabecco-v1');
    const shell=page.locator('.cbv1-summit-shell');
    await expect(shell).toBeVisible({timeout:40_000});
    const map=shell.locator('.cbv1-route__map .map');
    await expect(map).toBeVisible({timeout:40_000});
    await map.evaluate(el=>el.setAttribute('data-summits-map-instance','stable'));
    await shell.getByRole('button',{name:'Expand map'}).click();
    await expect(shell).toHaveClass(/is-expanded/);
    await expect(map).toHaveAttribute('data-summits-map-instance','stable');
    await shell.getByRole('button',{name:'Show list'}).click();
    await expect(shell).not.toHaveClass(/is-expanded/);
    await page.goto('/cime/?design=classic');
    await expect(page.locator('.cbv1-summit-shell')).toHaveCount(0);
    await expect(page.locator('.app.map-page')).toBeVisible({timeout:30_000});
    // Classic mobile is deliberately list-first: the map exists but is hidden
    // until the original view-toggle is activated. Assert the real workflow.
    const classicToggle=page.locator('.view-toggle');
    await expect(classicToggle).toBeVisible();
    await expect(page.locator('.map-wrap .map')).toBeHidden();
    await classicToggle.click();
    await expect(page.locator('.map-wrap .map')).toBeVisible({timeout:15_000});
    await expect(classicToggle).toContainText('Show list');
  });
});
