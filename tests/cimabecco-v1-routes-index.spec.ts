import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.describe('CimaBecco V1 · indice sentieri con unico MapView e GPX originali',()=>{
  for(const width of [390,1440]){
    test(`ricerca, filtri e hover non rimontano il motore mappa a ${width}px`,async({page})=>{
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/?design=cimabecco-v1#routes');
      const shell=page.locator('.cbv1-route-shell.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:40_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('SENTIERI.');
      const row=shell.locator('.cbv1-row').first();
      await expect(row).toBeVisible({timeout:40_000});
      const map=shell.locator('.cbv1-route__map .map');
      await expect(map).toBeVisible({timeout:40_000});
      await expect(map).toHaveCount(1);
      await map.evaluate(el=>el.setAttribute('data-trails-map-instance','stable'));
      await row.hover();
      await expect(map).toHaveAttribute('data-trails-map-instance','stable');
      await expect(shell.locator('.cbv1-route__filters .categories')).toBeVisible();
      // The reusable classic control provides both full and short labels;
      // responsive V1 must never show both at once ("EscursioniEscursioni").
      const full=shell.locator('.cbv1-route__filters .category-label').first();
      const short=shell.locator('.cbv1-route__filters .category-label-short').first();
      if(width<=730){
        await expect(full).toBeHidden();
        await expect(short).toBeVisible();
      }else{
        await expect(full).toBeVisible();
        await expect(short).toBeHidden();
      }
      const available=page.locator('.cbv1-route__filters .categories button:not([disabled])').first();
      await expect(available).toBeVisible();
      await available.click();
      await expect(map).toHaveAttribute('data-trails-map-instance','stable');
      // Keep the existing MapView expand action functional in V1, never a dead icon.
      const expand=shell.getByRole('button',{name:'Expand map'});
      await expect(expand).toBeVisible({timeout:25_000});
      // Legacy CSS hides this control below 900px; V1 must explicitly restore it.
      if(width<=730){
        expect(await expand.evaluate(el=>getComputedStyle(el.closest('.map-expand-ctrl')!).display))
          .not.toBe('none');
      }
      await expand.click();
      await expect(shell).toHaveClass(/is-expanded/);
      await expect(map).toHaveAttribute('data-trails-map-instance','stable');
      await shell.getByRole('button',{name:'Show list'}).click();
      await expect(shell).not.toHaveClass(/is-expanded/);
      const search=shell.locator('.cbv1-route__filters input[type=search]').first();
      await expect(search).toBeVisible();
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
      if(process.env.CB_CAPTURE_CBV1_CARTO==='1'){
        mkdirSync('build/cimabecco-v1',{recursive:true});
        await page.screenshot({path:`build/cimabecco-v1/sentieri-${width}-${test.info().project.name}.png`,fullPage:false});
      }
    });
  }

  test('un GPX importato resta distinto dai censimenti fisici G0',async({page})=>{
    await page.goto('/?design=cimabecco-v1#routes');
    const shell=page.locator('.cbv1-route-shell');
    await expect(shell).toBeVisible({timeout:40_000});
    const rows=shell.locator('.cbv1-row');
    await expect(rows.first()).toBeVisible({timeout:40_000});
    // A curated route may have an SEO permalink. A community or local route
    // uses the original controller; neither receives an invented CAI grade.
    for(const row of await rows.all()){
      const eyebrow=await row.locator('.cbv1-row__eyebrow').innerText();
      expect(eyebrow).toMatch(/GPX|COMMUNITY|DISPOSITIVO/);
      const href=await row.getAttribute('href');
      if(href)expect(href).toMatch(/^\/route\/[a-zA-Z0-9_-]+\/$/);
    }
    await expect(shell.locator('.cbv1-index__description')).toContainText('non certifica');
  });

  test('rollback classic non perde filtri, mappa e accesso ai GPX',async({page})=>{
    await page.goto('/?design=cimabecco-v1#routes');
    await expect(page.locator('.cbv1-route-shell')).toBeVisible({timeout:40_000});
    await page.goto('/?design=classic#routes');
    await expect(page.locator('.cbv1-route-shell')).toHaveCount(0);
    await expect(page.locator('.app.map-page')).toBeVisible({timeout:30_000});
    await expect(page.locator('.map-wrap .map')).toBeVisible({timeout:30_000});
    await expect(page.locator('.map-filters')).toBeVisible();
    // The classic mobile mode deliberately keeps the legacy Show map/list UI.
    await page.setViewportSize({width:390,height:850});
    await expect(page.locator('.view-toggle')).toBeVisible();
    const classicExpand=page.locator('.map-expand-ctrl');
    if(await classicExpand.count()){
      await expect(classicExpand).toBeHidden();
    }
  });
});
