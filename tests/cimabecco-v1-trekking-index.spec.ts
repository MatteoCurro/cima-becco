import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.describe('CimaBecco V1 · trekking documentati e GPX delle singole tappe',()=>{
  for(const width of [390,1440]){
    test(`unico indice e mappa fonte, ricerca, ordinamento, tappe distinte da OSM a ${width}px`,async({page})=>{
      test.setTimeout(110_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/?design=cimabecco-v1#atlante/trekking');
      const shell=page.locator('.cbv1-trekking-shell.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:35_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('TREKKING.');
      const first=shell.locator('a.cbv1-row').first();
      await expect(first).toBeVisible({timeout:35_000});
      expect(await first.getAttribute('href')).toMatch(/^\/trekking\/[a-z0-9-]+\/$/);
      const map=shell.locator('.cbv1-trek__stage .cb-atlas-map');
      await expect(map).toBeVisible({timeout:35_000});
      // Rendering readiness is different from DOM visibility: external raster
      // hosts may be delayed or incomplete despite a mounted WebGL canvas.
      await expect(map).toHaveAttribute('data-cbv1-render-phase',
        /^(ready|slow|degraded)$/,{timeout:17_000});
      await map.evaluate(el=>el.setAttribute('data-trek-map-instance','stable'));
      await expect(shell.locator('.cbv1-trek__map-caption')).toContainText('Seleziona un trekking');
      const query=shell.locator('#cbv1-trek-search');
      const quality=shell.locator('#cbv1-trek-quality');
      const sort=shell.locator('#cbv1-trek-sort');
      await expect(query).toBeVisible();
      await expect(quality).toBeVisible();
      await expect(sort).toBeVisible();
      await quality.selectOption('source-stages');
      await expect(shell.locator('.cbv1-index__results a.cbv1-row').first()).toBeVisible();
      await expect(map).toHaveAttribute('data-trek-map-instance','stable');
      await quality.selectOption('all');
      await sort.selectOption('stages');
      await query.fill('nome-trekking-inesistente-cbv1');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await query.fill('');
      await expect(first).toBeVisible();
      await expect(map).toHaveAttribute('data-trek-map-instance','stable');
      await expect(shell.locator('.cbv1-index__description')).toContainText('segmenti OpenStreetMap');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))
        .toBeLessThanOrEqual(3);
      if(process.env.CB_CAPTURE_CBV1_CARTO==='1'){
        mkdirSync('build/cimabecco-v1',{recursive:true});
        await page.screenshot({
          path:`build/cimabecco-v1/trekking-${width}-${test.info().project.name}.png`,
          fullPage:false,
        });
      }
    });
  }

  test('anteprima GPX seleziona esclusivamente una tappa documentata',async({page})=>{
    await page.goto('/?design=cimabecco-v1#atlante/trekking');
    const shell=page.locator('.cbv1-trekking-shell');
    await expect(shell).toBeVisible({timeout:35_000});
    const source=await page.request.get('/data/trekking-projects.json');
    expect(source.status()).toBe(200);
    const data=await source.json() as {projects:Array<{
      slug:string;routeSlugs:string[];documentedStages?:Array<{number:number;geometryPath?:string;sourceUrl:string}>;
    }>};
    expect(data.projects.length).toBeGreaterThan(0);
    const withGeometry=data.projects.find(project=>
      project.documentedStages?.some(stage=>Boolean(stage.geometryPath)));
    if(withGeometry){
      const quality=shell.locator('#cbv1-trek-quality');
      await quality.selectOption('with-gpx');
      const trigger=shell.getByRole('button',{name:/Mostra sulla mappa la traccia documentata/}).first();
      await expect(trigger).toBeVisible({timeout:30_000});
      await trigger.click();
      await expect(shell.locator('.cbv1-trek__map-caption')).toContainText('Tappa');
      const sourcePath=withGeometry.documentedStages!.find(x=>x.geometryPath)?.geometryPath;
      expect(sourcePath).toMatch(/^\/data\/trekking-tracks\/[a-z0-9-]+\/[a-z0-9-]+\.json$/);
      // When missing or invalid, the real loader may report no line; the UI
      // must then say so instead of inventing a polyline or promising a complete trek.
      await expect(shell.locator('.cbv1-trek__map-caption')).toContainText(
        /NON INTERO TREKKING|GEOMETRIA NON DISPONIBILE/,{timeout:30_000});
      await shell.getByRole('button',{name:'Chiudi anteprima'}).click();
      await expect(shell.locator('.cbv1-trek__map-caption')).toContainText('Seleziona un trekking');
    }
    // A real multi-stage source must let users browse separately documented
    // stages without joining GPX fragments or remounting MapLibre.
    const multiple=data.projects.find(project=>
      (project.documentedStages??[]).filter(stage=>Boolean(stage.geometryPath)).length>=2);
    if(multiple){
      await shell.locator('#cbv1-trek-quality').selectOption('with-gpx');
      await shell.locator('#cbv1-trek-search').fill(multiple.slug.replace(/-/g,' '));
      const projectRow=shell.locator('[data-trek-project="'+multiple.slug+'"]');
      if(await projectRow.count()===0){
        // The user-facing title may differ materially from its URL slug.
        await shell.locator('#cbv1-trek-search').fill('');
      }
      await expect(projectRow).toBeVisible({timeout:25_000});
      await projectRow.getByRole('button',{name:/Apri tappe documentate/}).click();
      const stageChoices=projectRow.locator('.cbv1-trek__stage-choice button');
      await expect.poll(()=>stageChoices.count()).toBeGreaterThan(1);
      const map=shell.locator('.cbv1-trek__stage .cb-atlas-map');
      await map.evaluate(el=>el.setAttribute('data-trek-switch-stable','yes'));
      await stageChoices.nth(0).click();
      const firstId=await stageChoices.nth(0).locator('xpath=../..').getAttribute('data-source-stage-id');
      await stageChoices.nth(1).click();
      const secondId=await stageChoices.nth(1).locator('xpath=../..').getAttribute('data-source-stage-id');
      expect(firstId).toBeTruthy();
      expect(secondId).toBeTruthy();
      expect(firstId).not.toBe(secondId);
      await expect(stageChoices.nth(1)).toHaveAttribute('aria-pressed','true');
      await expect(map).toHaveAttribute('data-trek-switch-stable','yes');
      await projectRow.getByRole('button',{name:/Nascondi tappe e varianti/}).click();
      await expect(projectRow.locator('.cbv1-trek__stage-picker')).toHaveCount(0);
    }
    await expect(shell.locator('.cbv1-trek__counts')).toContainText('tappe documentate');
  });


  test('@dossier trekking V1 riusa la shell e i soli documenti del progetto',async({page})=>{
    test.setTimeout(110_000);
    await page.goto('/?design=cimabecco-v1#atlante/trekking');
    const row=page.locator('.cbv1-trekking-shell a.cbv1-row').first();
    await expect(row).toBeVisible({timeout:35_000});
    const href=await row.getAttribute('href');
    expect(href).toMatch(new RegExp('^/trekking/[a-z0-9-]+/,async({page})=>{
    await page.goto('/?design=cimabecco-v1#atlante/trekking');
    await expect(page.locator('.cbv1-trekking-shell')).toBeVisible({timeout:35_000});
    await page.goto('/?design=classic#atlante/trekking');
    await expect(page.locator('.cbv1-trekking-shell')).toHaveCount(0);
    await expect(page.locator('.cb-atlas-page')).toBeVisible({timeout:35_000});
    await expect(page.locator('.cb-atlas-trek').first()).toBeVisible({timeout:35_000});
  });
});
));
    await page.goto(href+'?design=cimabecco-v1');
    const shell=page.locator('.cbv1-dossier-shell');
    await expect(shell).toHaveCount(1);
    await expect(shell.locator('h1')).toHaveCount(1);
    await expect(shell.getByRole('link',{name:/Tutti i trekking/})).toBeVisible();
    await expect(shell.locator('#cb-place-map')).toBeVisible();
    await expect(page.locator('.cb-atlas-page > .site-header')).toHaveCount(0);
    await page.goto(href+'?design=classic');
    await expect(page.locator('.cbv1-dossier-shell')).toHaveCount(0);
    await expect(page.locator('.cb-location-body')).toHaveCount(1);
  });

  test('rollback classic riusa lo stesso catalogo e lascia i dossier intatti',async({page})=>{
    await page.goto('/?design=cimabecco-v1#atlante/trekking');
    await expect(page.locator('.cbv1-trekking-shell')).toBeVisible({timeout:35_000});
    await page.goto('/?design=classic#atlante/trekking');
    await expect(page.locator('.cbv1-trekking-shell')).toHaveCount(0);
    await expect(page.locator('.cb-atlas-page')).toBeVisible({timeout:35_000});
    await expect(page.locator('.cb-atlas-trek').first()).toBeVisible({timeout:35_000});
  });
});
