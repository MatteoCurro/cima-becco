import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 — un unico indice CAI, G0 separato dai dossier G1/G2', () => {
  for (const width of [390, 1440]) {
    test(`repertorio CAI e ricerca condivisa senza mappa inventata, ${width}px`, async ({page}) => {
      test.setTimeout(90_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/sezioni-cai/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:25_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('SEZIONI CAI.');
      const search=shell.locator('.cbv1-rail__filters #cai-search');
      await expect(search).toBeVisible();
      const first=shell.locator('a.cbv1-row').first();
      await expect(first).toBeVisible({timeout:30_000});
      await expect(shell.locator('.cbv1-cai__stage')).toBeVisible();
      await expect(shell.locator('.cb-atlas-map')).toHaveCount(0);

      await search.fill('ricerca-cbv1-cai-senza-corrispondenze-999');
      await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
      await search.fill('');
      await expect(first).toBeVisible();

      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
      if(width===390){
        const boxes=await page.evaluate(()=>({
          stage:document.querySelector('.cbv1-stage')!.getBoundingClientRect().top,
          rail:document.querySelector('.cbv1-rail')!.getBoundingClientRect().top,
        }));
        expect(boxes.stage).toBeLessThan(boxes.rail);
      }
    });
  }

  test('G0 resta link esterno alla directory ufficiale, senza finta scheda', async ({page}) => {
    await page.goto('/sezioni-cai/?design=cimabecco-v1');
    const g0=page.locator('a.cbv1-row').filter({hasText:'CENSIMENTO'}).first();
    // G0 is labelled through the source-only eyebrow, not through fabricated dossiers.
    const all=page.locator('a.cbv1-row');
    await expect(all.first()).toBeVisible({timeout:30_000});
    const source=page.locator('a.cbv1-row').filter({has:page.locator('.cbv1-row__eyebrow', {hasText:'G0'})}).first();
    await expect(source).toBeVisible();
    expect(await source.getAttribute('href')).toMatch(/^https:\/\/(?:www\.)?cai\.it\//);
    await expect(source).toHaveAttribute('target','_blank');
    await expect(source).toHaveAttribute('rel',/noopener noreferrer/);
    void g0;
  });

  test('G1/G2 apre dossier CimaBecco con il permalink canonico; il parametro storico non cambia tema', async ({page}) => {
    const response=await page.request.get('/data/atlas/cai-organizations-v1.json');
    expect(response.ok()).toBeTruthy();
    const data=await response.json() as {entities:Array<{
      slug:string;displayName:string;quality:{publishable:boolean;gate:string};
    }>};
    const verified=data.entities.find(x=>x.quality?.publishable && ['G1','G2'].includes(x.quality.gate));
    expect(verified).toBeTruthy();
    await page.goto('/sezioni-cai/?design=cimabecco-v1');
    const search=page.locator('.cbv1-rail__filters #cai-search');
    await expect(search).toBeVisible();
    await search.fill(verified!.displayName);
    const row=page.locator('a.cbv1-row[href="/sezioni-cai/' + verified!.slug + '/"]');
    await expect(row).toBeVisible({timeout:30_000});
    await row.click();
    await expect(page.locator('.cbv1-shell--balanced')).toBeVisible();
    const dossierShell=page.locator('.cbv1-dossier-shell');
    await expect(dossierShell).toHaveCount(1);
    await expect(dossierShell).not.toHaveClass(/cbv1-dossier-shell--scroll-stage/);


    await page.goto('/sezioni-cai/?design=classic');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
    await expect(page.locator('#cai-search')).toBeVisible();
  });
});
