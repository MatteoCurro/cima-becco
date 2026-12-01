import { expect, test } from '@playwright/test';

const sections = [
  { hash: 'rifugi', label: 'RIFUGI.', href: /^\/(?:rifugi)\/[^/]+\/$/ },
  { hash: 'bivacchi', label: 'BIVACCHI E RICOVERI.', href: /^\/(?:bivacchi)\/[^/]+\/$/ },
  { hash: 'paesi', label: 'PAESI.', href: /^\/(?:borghi|comuni|paesi)\/[^/]+\/$/ },
] as const;

test.describe('CimaBecco V1 — un unico indice sui cataloghi reali', () => {
  for (const section of sections) {
    for (const width of [390, 1440]) {
      test(`${section.hash}: stesso template, filtro reale e mappa persistente a ${width}px`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height: 850 });
        await page.goto('/?design=cimabecco-v1#' + section.hash);
        const shell = page.locator('.cbv1-shell--index');
        await expect(shell).toBeVisible({ timeout: 30_000 });
        await expect(shell.locator('.cbv1-index__title')).toHaveText(section.label);
        const first = shell.locator('a.cbv1-row').first();
        await expect(first).toBeVisible({ timeout: 30_000 });
        expect(await first.getAttribute('href')).toMatch(section.href);

        const search = shell.locator('.cbv1-rail__filters input[type=search]');
        await expect(search).toBeVisible();
        const map = shell.locator('.cbv1-stage__media .cb-atlas-map').first();
        await expect(map).toBeVisible({ timeout: 30_000 });
        await map.evaluate(el => el.setAttribute('data-cbv1-map-instance', 'persistent'));

        // Search never tears down the map or the shared shell.
        await search.fill('ricerca-di-prova-cbv1-senza-risultati-9999');
        await expect(shell.locator('.cbv1-index__empty')).toBeVisible();
        await expect(map).toHaveAttribute('data-cbv1-map-instance', 'persistent');
        await search.fill('');
        await expect(first).toBeVisible();

        const dimensions = await page.evaluate(() => {
          const stage = document.querySelector('.cbv1-stage')!.getBoundingClientRect();
          const rail = document.querySelector('.cbv1-rail')!.getBoundingClientRect();
          return { stageTop: stage.top, stageHeight: stage.height, railTop: rail.top,
            overflow: document.documentElement.scrollWidth - window.innerWidth };
        });
        expect(dimensions.overflow).toBeLessThanOrEqual(3);
        if (width > 730) {
          expect(dimensions.stageHeight).toBeGreaterThanOrEqual(840);
        } else {
          expect(dimensions.stageTop).toBeLessThan(dimensions.railTop);
        }
      });
    }
  }

  test('la selezione categoria con link canonico mantiene il layout condiviso', async ({page}) => {
    await page.goto('/?design=cimabecco-v1#rifugi');
    await expect(page.locator('.cbv1-index__title')).toHaveText('RIFUGI.');
    const tabs = page.locator('.cbv1-rail__categories');
    await tabs.getByRole('tab', {name:'Bivacchi'}).click();
    await expect(page).toHaveURL(/#bivacchi$/);
    await expect(page.locator('.cbv1-index__title')).toHaveText('BIVACCHI E RICOVERI.');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
  });

  test('rollback classic conserva gli indici legacy senza cancellare i dati', async ({page}) => {
    await page.goto('/?design=cimabecco-v1#paesi');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
    await page.goto('/?design=classic#paesi');
    await expect(page.locator('.cbv1-shell')).toHaveCount(0);
    await expect(page.locator('.cb-explore-screen')).toBeVisible();
    await expect(page.locator('.cb-explore-list .cb-explore-search input')).toBeVisible();
  });
});
