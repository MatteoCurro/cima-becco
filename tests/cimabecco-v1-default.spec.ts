import { expect, test } from '@playwright/test';

test.skip(!process.env.CB_HOME_PREVIEW, 'Requires the production-default preview build');
test('V1 default ignores old preview preferences and survives navigation and rollback', async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('cimabecco:design', 'classic');
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
  await expect(page.locator('#workspace.cb-tf-home')).toBeVisible({timeout:30000});
  await page.goto('/falesie/');
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
  await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:30000});
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
  await page.goto('/?design=classic#rifugi');
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','classic');
  await page.goto('/falesie/');
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','classic');
  await expect(page.locator('.cbv1-shell')).toHaveCount(0);
  await page.goto('/?design=cimabecco-v1');
  await page.goto('/#rifugi');
  await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
  await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:30000});
});
