import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 · valichi G2 sul template unico',()=>{
  for(const width of [390,1440]){
    test(`passi autentici, filtro, sort e mappa persistente a ${width}px`,async({page})=>{
      test.setTimeout(90_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/passi/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('PASSI E VALICHI.');
      const first=shell.locator('a.cbv1-row').first();
      await expect(first).toBeVisible({timeout:30_000});
      expect(await first.getAttribute('href')).toMatch(/^\/passi\/[a-z0-9-]+\/$/);
      const canvas=shell.locator('.cbv1-explore__map .cb-atlas-map');
      await expect(canvas).toBeVisible({timeout:30_000});
      await canvas.evaluate(el=>el.setAttribute('data-pass-map-instance','stable'));
      const search=shell.locator('#cb-pass-query');
      const sort=shell.locator('#cb-pass-sort');
      await expect(search).toBeVisible();
      await expect(sort).toBeVisible();
      await search.fill('ricerca-impossibile-passo-987654321');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await expect(canvas).toHaveAttribute('data-pass-map-instance','stable');
      await search.fill('');
      await sort.selectOption('height');
      await expect(first).toBeVisible();
      await expect(canvas).toHaveAttribute('data-pass-map-instance','stable');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(3);
    });
  }

  test('permalink invariato e dossier V1 con 3D reversibile se autorizzato',async({page})=>{
    await page.goto('/passi/?design=cimabecco-v1');
    const first=page.locator('.cbv1-row').first();
    await expect(first).toBeVisible({timeout:30_000});
    const href=await first.getAttribute('href');
    await page.goto(href!);
    await expect(page.locator('.cb-atlas-map-wrap[data-presentation="detail"]')).toBeVisible({timeout:30_000});
    const map=page.locator('.cb-atlas-map-wrap[data-presentation="detail"]');
    if((await map.getAttribute('data-dem-eligible'))==='true'){
      await map.locator('.cb-map-layer-switches summary').click();
      await expect(map.getByRole('button',{name:'Passa alla vista 2D zenitale'})).toBeVisible();
    }
    await page.goto('/passi/?design=classic');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
    await expect(page.locator('#cb-pass-query')).toBeVisible();
  });
});
