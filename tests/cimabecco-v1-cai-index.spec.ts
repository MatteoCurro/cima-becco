import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 — un unico indice CAI, G0 separato dai dossier G1/G2', () => {
  for (const width of [390, 1440]) {
    test(`repertorio CAI e ricerca condivisa senza mappa inventata, ${width}px`, async ({page}) => {
      test.setTimeout(90_000);
      await page.setViewportSize({width,height:850});
      await page.goto('/sezioni-cai/?design=cimabecco-v1');
      const shell=page.locator('.cbv1-shell--index');
      await expect(shell).toBeVisible({timeout:25_000});
      await expect(shell.locator('.cbv1-index__title')).toHaveText('Sezioni CAI');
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
        expect(boxes.stage).toBeGreaterThan(boxes.rail);
      }
    });
  }

  type CaiTestEntity={
    organizationId:string; slug:string; displayName:string;
    source?:{provider:string;url:string};
    quality:{gate:string;publishable:boolean;seoIndexable:boolean};
  };

  async function getG0SourceFixture(request: import('@playwright/test').APIRequestContext) {
    const [raw,release]=await Promise.all([
      request.get('/data/atlas/cai-national-source-profiles-v1.json'),
      request.get('/data/atlas/cai-organizations-v1.json'),
    ]);
    expect(raw.ok()).toBe(true);
    expect(release.ok()).toBe(true);
    const [sourceData,verified]=await Promise.all([raw.json(),release.json()]) as [
      {schemaVersion:string;entities:CaiTestEntity[]},{entities:CaiTestEntity[]},
    ];
    const promoted=new Set(verified.entities.filter(entity=>
      entity.quality?.publishable && ['G1','G2'].includes(entity.quality.gate)
    ).map(entity=>entity.organizationId));
    const source=sourceData.entities.find(entity=>
      !promoted.has(entity.organizationId) && entity.quality?.gate==='G0' &&
      entity.quality.publishable && !entity.quality.seoIndexable &&
      /^cai-sezione-[0-9]+$/.test(entity.slug) && entity.source?.provider==='cai' &&
      entity.source.url.startsWith('https://www.cai.it/')
    );
    expect(source,'Expected a genuine G0 source record not promoted to G1/G2').toBeTruthy();
    return {source:source!,sourceData};
  }

  test('G0 documentato apre una scheda locale noindex con fonte CAI ufficiale', async ({page}) => {
    const {source}=await getG0SourceFixture(page.request);
    const href='/sezioni-cai/'+source.slug+'/';
    await page.goto('/sezioni-cai/?design=cimabecco-v1');
    await page.locator('#cai-search').fill(source.displayName);
    const row=page.locator('a.cbv1-row[href="'+href+'"]');
    await expect(row).toBeVisible({timeout:30_000});

    // Check the actual static document, not only what the SPA puts in the DOM.
    const document=await page.request.get(href);
    expect(document.ok()).toBe(true);
    expect(await document.text()).toMatch(/<meta\s+name="robots"\s+content="noindex(?:,\s*follow)?"/i);
    await row.click();
    await expect(page.locator('.cbv1-dossier-shell')).toBeVisible({timeout:30_000});
    const official=page.getByRole('link',{name:/Anagrafica ufficiale CAI/});
    await expect(official).toHaveAttribute('href',source.source!.url);
    await expect(official).toHaveAttribute('target','_blank');
    await expect(official).toHaveAttribute('rel',/noopener noreferrer/);
  });

  test('un record censito senza profilo locale conserva il link ufficiale sicuro', async ({page}) => {
    const {source,sourceData}=await getG0SourceFixture(page.request);
    await page.route('**/cai-national-source-profiles-v1.json',route=>route.fulfill({
      json:{...sourceData,entities:sourceData.entities.filter(e=>e.organizationId!==source.organizationId)},
    }));
    await page.goto('/sezioni-cai/?design=cimabecco-v1');
    await page.locator('#cai-search').fill(source.displayName);
    const official=page.locator('a.cbv1-row[href^="https://www.cai.it/"],a.cbv1-row[href^="https://cai.it/"]')
      .filter({hasText:source.displayName});
    await expect(official).toBeVisible({timeout:30_000});
    await expect(official).toHaveAttribute('target','_blank');
    await expect(official).toHaveAttribute('rel',/noopener noreferrer/);
    await expect(page.locator('a.cbv1-row[href="/sezioni-cai/'+source.slug+'/"]')).toHaveCount(0);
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
