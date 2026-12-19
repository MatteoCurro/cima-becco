import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.describe('CimaBecco V1 — un unico indice laghi senza inventare equivalenze G0/G1/G2',()=>{
  for(const width of [390,1440]){
    test(`dati G2, G1 e G0 autentici su stessa shell a ${width}px`,async({page})=>{
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/laghi/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('Laghi');
      const map=shell.locator('.cbv1-lakes__stage .cb-atlas-map');
      await expect(map).toBeVisible({timeout:30_000});
      await map.evaluate(el=>el.setAttribute('data-lakes-map-instance','stable'));

      const quality=shell.locator('#cb-lake-quality');
      const search=shell.locator('#cb-lake-query');
      const type=shell.locator('#cb-lake-type');
      const sort=shell.locator('#cb-lake-sort');
      await expect(quality).toBeVisible();
      await expect(search).toBeVisible();
      await expect(type).toBeVisible();
      await expect(shell.locator('#cb-lake-provider')).toHaveCount(0);
      await expect(sort).toBeVisible();

      // All datasets are loaded under their original strict quality readers.
      await quality.selectOption('G2');
      await expect(shell.locator('.cbv1-row__media figcaption')).toHaveCount(0);
      const g2=shell.locator('a.cbv1-row').first();
      await expect(g2).toBeVisible({timeout:30_000});
      expect(await g2.getAttribute('href')).toMatch(/^\/laghi\/[a-z0-9-]+\/$/);
      await expect(shell.locator('a.cbv1-row[href*="/laghi/censiti/"],button.cbv1-row--button')).toHaveCount(0);

      await quality.selectOption('G1');
      const g1=shell.locator('a.cbv1-row').first();
      await expect(g1).toBeVisible({timeout:30_000});
      expect(await g1.getAttribute('href')).toMatch(/^\/laghi\/identificati\/[a-z0-9-]+\/$/);
      await expect(shell.locator('a.cbv1-row[href^="/laghi/"]:not([href*="/laghi/identificati/"]):not([href*="/laghi/censiti/"])')).toHaveCount(0);

      await quality.selectOption('G0');
      await expect(shell.locator('.cbv1-row__eyebrow',{hasText:'CENSIMENTO REGIONALE'}).first()).toBeVisible({timeout:30_000});
      await expect(shell.locator('a.cbv1-row[href^="/laghi/"]:not([href*="/laghi/identificati/"]):not([href*="/laghi/censiti/"])')).toHaveCount(0);
      // Select a real anonymous source ID from the published census (G0):
      // sorting/pagination must not make a test depend on first-page accidents.
      const response=await page.request.get('/data/atlas/natural-lake-census-map-v1.json');
      expect(response.ok()).toBeTruthy();
      const raw=await response.json() as {records:Array<{previewSlug:string|null;sourceFeatureId:string}>};
      const anonymous=raw.records.find(x=>x.previewSlug===null);
      expect(anonymous).toBeTruthy();
      await search.fill(anonymous!.sourceFeatureId);
      const sourceButton=shell.locator('button.cbv1-row--button').first();
      await expect(sourceButton).toBeVisible({timeout:30_000});
      await sourceButton.click();
      await expect(shell.locator('.cbv1-lakes__source-detail')).toBeVisible();
      await expect(shell.locator('.cbv1-lakes__source-detail')).toContainText('PERIMETRO DOCUMENTALE');
      await expect(map).toHaveAttribute('data-lakes-map-instance','stable');

      await search.fill('nome-lago-impossibile-cbv1-123');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await expect(map).toHaveAttribute('data-lakes-map-instance','stable');
      await search.fill('');
      await sort.selectOption('height');
      await expect(shell.locator('.cbv1-row').first()).toBeVisible();
      await expect(map).toHaveAttribute('data-lakes-map-instance','stable');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
      if(process.env.CB_CAPTURE_CBV1_CARTO==='1'){
        mkdirSync('build/cimabecco-v1',{recursive:true});
        await page.screenshot({path:`build/cimabecco-v1/laghi-${width}-${test.info().project.name}.png`,fullPage:false});
      }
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
    await page.getByText('Legenda cartografica',{exact:true}).click();
    await expect(page.locator('.cbv1-lakes__legend-inline')).toContainText('Perimetro di fonte');
    await expect(page.locator('.cbv1-lakes__legend-inline')).toContainText('Lago identificato');
    await expect(page.locator('.cbv1-lakes__legend-inline')).toContainText('Scheda completa');
  });


  for (const width of [390, 1440]) {
    test('@dossier lago G2: mappa, shell unica e URL storico a '+width+'px', async ({page}) => {
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:900});
      await page.goto('/laghi/?design=cimabecco-v1');
      await page.locator('#cb-lake-quality').selectOption('G2');
      const lake=page.locator('a.cbv1-row').first();
      await expect(lake).toBeVisible({timeout:30_000});
      const href=await lake.getAttribute('href');
      expect(href).toMatch(/^\/laghi\/[a-z0-9-]+\/$/);
      await page.goto(href+'?design=cimabecco-v1');
      const shell=page.locator('.cbv1-dossier-shell');
      await expect(shell).toHaveCount(1);
      await expect(shell.locator('h1')).toHaveCount(1);
      await expect(shell.locator('#cb-lake-map .cb-atlas-map')).toBeVisible({timeout:30_000});
      await expect(shell.getByRole('link',{name:/Tutti i laghi/})).toBeVisible();
      await expect(page.locator('.cb-location-body')).toHaveCount(0);
      await expect(page.locator('.cb-atlas-page > .site-header')).toHaveCount(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
      await page.goto(href+'?design=classic');
      await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
      await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
      await expect(page.locator('.cbv1-shell--balanced')).toBeVisible({timeout:40_000});
    });
  }
  test('@dossier laghi G0: il censimento conserva il solo perimetro di fonte',async({page})=>{
    await page.goto('/laghi/?design=cimabecco-v1');
    await page.locator('#cb-lake-quality').selectOption('G0');
    const preview=page.locator('a.cbv1-row[href*="/laghi/censiti/"]').first();
    await expect(preview).toBeVisible({timeout:30_000});
    const href=await preview.getAttribute('href');
    await page.goto(href+'?design=cimabecco-v1');
    const shell=page.locator('.cbv1-dossier-shell');
    await expect(shell).toHaveCount(1);
    await expect(shell).toContainText('CENSIMENTO REGIONALE');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content',/noindex/i);
    await expect(shell.locator('#cb-lake-source-map')).toBeVisible();
    await expect(shell.getByRole('link',{name:/Torna all’atlante dei laghi/})).toBeVisible();
    await expect(shell.locator('h1')).toHaveCount(1);
  });

  test('parametro storico inerte conserva filtri e pagine originarie',async({page})=>{
    await page.goto('/laghi/?design=cimabecco-v1');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:30_000});
    await page.goto('/laghi/?design=classic');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
    await expect(page.locator('#cb-lake-query')).toBeVisible();
  });
});
