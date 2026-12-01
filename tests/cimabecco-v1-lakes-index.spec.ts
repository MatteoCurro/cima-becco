import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 — un unico indice laghi senza inventare equivalenze G0/G1/G2',()=>{
  for(const width of [390,1440]){
    test(`dati G2, G1 e G0 autentici su stessa shell a ${width}px`,async({page})=>{
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/laghi/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('LAGHI.');
      const map=shell.locator('.cbv1-lakes__stage .cb-atlas-map');
      await expect(map).toBeVisible({timeout:30_000});
      await map.evaluate(el=>el.setAttribute('data-lakes-map-instance','stable'));

      const quality=shell.locator('#cb-lake-quality');
      const search=shell.locator('#cb-lake-query');
      const provider=shell.locator('#cb-lake-provider');
      const sort=shell.locator('#cb-lake-sort');
      await expect(quality).toBeVisible();
      await expect(search).toBeVisible();
      await expect(provider).toBeVisible();
      await expect(sort).toBeVisible();

      // All datasets are loaded under their original strict quality readers.
      await quality.selectOption('G2');
      const g2=shell.locator('a.cbv1-row').first();
      await expect(g2).toBeVisible({timeout:30_000});
      expect(await g2.getAttribute('href')).toMatch(/^\/laghi\/[a-z0-9-]+\/$/);
      await expect(shell.locator('.cbv1-row__eyebrow',{hasText:'G0'})).toHaveCount(0);

      await quality.selectOption('G1');
      const g1=shell.locator('a.cbv1-row').first();
      await expect(g1).toBeVisible({timeout:30_000});
      expect(await g1.getAttribute('href')).toMatch(/^\/laghi\/identificati\/[a-z0-9-]+\/$/);
      await expect(shell.locator('.cbv1-row__eyebrow',{hasText:'G2'})).toHaveCount(0);

      await quality.selectOption('G0');
      await expect(shell.locator('.cbv1-row__eyebrow',{hasText:'G0'}).first()).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-row__eyebrow',{hasText:'G2'})).toHaveCount(0);
      // The many anonymous source polygons must not have fake canonical URLs.
      const sourceButton=shell.locator('button.cbv1-row--button').first();
      await expect(sourceButton).toBeVisible();
      await sourceButton.click();
      await expect(shell.locator('.cbv1-lakes__source-detail')).toBeVisible();
      await expect(shell.locator('.cbv1-lakes__source-detail')).toContainText('G0');
      await expect(map).toHaveAttribute('data-lakes-map-instance','stable');

      await search.fill('nome-lago-impossibile-cbv1-123');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await expect(map).toHaveAttribute('data-lakes-map-instance','stable');
      await search.fill('');
      await sort.selectOption('height');
      await expect(shell.locator('.cbv1-row').first()).toBeVisible();
      await expect(map).toHaveAttribute('data-lakes-map-instance','stable');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
    });
  }

  test('i G0 con preview noindex non diventano URL canonici G2',async({page})=>{
    await page.goto('/laghi/?design=cimabecco-v1');
    const quality=page.locator('#cb-lake-quality');
    await expect(quality).toBeVisible();
    await quality.selectOption('G0');
    const preview=page.locator('a.cbv1-row[href*="/laghi/censiti/"]').first();
    await expect(preview).toBeVisible({timeout:30_000});
    expect(await preview.getAttribute('href')).toMatch(/^\/laghi\/censiti\/[a-z0-9-]+\/$/);
    await expect(page.locator('.cbv1-lakes__legend')).toContainText('G0');
    await expect(page.locator('.cbv1-lakes__legend')).toContainText('G1');
    await expect(page.locator('.cbv1-lakes__legend')).toContainText('G2');
  });

  test('rollback classic conserva filtri e pagine originarie',async({page})=>{
    await page.goto('/laghi/?design=cimabecco-v1');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:30_000});
    await page.goto('/laghi/?design=classic');
    await expect(page.locator('.cbv1-shell')).toHaveCount(0);
    await expect(page.locator('.cb-lake-census-toolbar #cb-lake-query')).toBeVisible();
    await expect(page.locator('.cb-lake-census-list')).toBeVisible({timeout:30_000});
  });
});
