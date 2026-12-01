import { expect, test } from '@playwright/test';

test.describe('CimaBecco V1 — primo indice collegato a dati reali', () => {
  for (const width of [390, 1440]) {
    test(`falesie: shell condivisa, filtri nel rail, mappa persistente (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto('/falesie/?design=cimabecco-v1');
      await expect(page.locator('.cbv1-shell--index')).toBeVisible();
      await expect(page.locator('.cbv1-rail__filters input[type="search"]')).toBeVisible();
      await expect(page.locator('.cbv1-floating-nav-root .cb-explore-trigger')).toBeVisible();

      // The public curated catalog must remain the source, not a fictional demo.
      const first = page.locator('.cbv1-row').first();
      await expect(first).toBeVisible({ timeout: 20_000 });
      const map = page.locator('.cbv1-stage__media .cb-atlas-map').first();
      await expect(map).toBeVisible();
      await map.evaluate(element => element.setAttribute('data-cbv1-map-instance', 'preserved'));
      await first.hover();
      await expect(map).toHaveAttribute('data-cbv1-map-instance', 'preserved');

      const oversized = await page.evaluate(() =>
        document.documentElement.scrollWidth > window.innerWidth + 3);
      expect(oversized).toBe(false);
    });
  }

  test('parametro storico inerte senza alterare dati o permalink', async ({ page }) => {
    await page.goto('/falesie/?design=cimabecco-v1');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
    await page.goto('/falesie/?design=classic');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
  });
});

test('CAI G1/G2: dossier con bacheca prima dei dati, nessun pin inventato', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = await page.request.get('/data/atlas/cai-organizations-v1.json');
  expect(response.ok()).toBeTruthy();
  const catalog = await response.json() as { entities: Array<{
    slug: string; displayName: string;
    quality: { publishable: boolean; gate: string };
    boardItems?: unknown[]; courseListings?: unknown[];
  }> };
  const entry = catalog.entities.find(item =>
    item.quality?.publishable && ['G1','G2'].includes(item.quality.gate) &&
    (item.boardItems?.length || item.courseListings?.length)) ??
    catalog.entities.find(item => item.quality?.publishable && ['G1','G2'].includes(item.quality.gate));
  expect(entry).toBeTruthy();
  await page.goto('/sezioni-cai/' + entry!.slug + '/?design=cimabecco-v1');
  await expect(page.locator('.cbv1-shell--balanced')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.cbv1-dossier__title')).toHaveText(entry!.displayName);
  await expect(page.locator('.cbv1-dossier__section').first()).toContainText('ULTIME NOVITÀ.');
  await expect(page.locator('.cbv1-floating-nav-root .cb-explore-trigger')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1443);

  await page.goto('/sezioni-cai/' + entry!.slug + '/?design=classic');
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
  await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
  await expect(page.locator('.cbv1-shell--balanced')).toBeVisible({timeout:40_000});
});
