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

  test('rollback classico senza alterare dati o permalink', async ({ page }) => {
    await page.goto('/falesie/?design=cimabecco-v1');
    await expect(page.locator('.cbv1-shell--index')).toBeVisible();
    await page.goto('/falesie/?design=classic');
    await expect(page.locator('.cbv1-shell')).toHaveCount(0);
    await expect(page.locator('.cb-curated-page')).toBeVisible();
  });
});
