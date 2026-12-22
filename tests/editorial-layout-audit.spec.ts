import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Representative templates, checked as whole pages at the same two viewports. */
const pages = [
  { name: 'rifugi-index', path: '/#rifugi' },
  { name: 'itinerari-index', path: '/itinerari/' },
  { name: 'rifugio-dossier', path: '/rifugi/osm-w-39173072/' },
  { name: 'percorso-dossier', path: '/route/osm-hiking-13956722/' },
] as const;

for (const { name, path } of pages) {
  for (const width of [390, 1440]) {
    test(`${name}: struttura editoriale e collisioni a ${width}px`, async ({ page, browserName }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const shell = page.locator('.cbv1-shell').first();
      await expect(shell.locator('h1').first()).toBeVisible({ timeout: 40_000 });
      await expect(page.locator('link[href*="/seo-prerender-"]')).toHaveCount(0);
      if (name.endsWith('index')) {
        const heading = shell.locator('.cbv1-index__heading');
        const title = heading.locator('h1');
        const layout = await heading.evaluate(el => ({
          display: getComputedStyle(el).display,
          width: el.getBoundingClientRect().width,
          titleWidth: el.querySelector('h1')!.getBoundingClientRect().width,
        }));
        expect(layout.display).not.toBe('flex');
        expect(layout.titleWidth).toBeGreaterThan(layout.width * .7);
        await expect(title).toBeVisible();
      }
      await expect(shell.locator('.cbv1-rail__categories')).toHaveCount(0);
      await expect(page.locator('.cbv1-floating-nav-root .cb-explore-trigger')).toBeVisible();

      const bounds = await shell.evaluate((el) => {
        const box = (selector: string) => el.querySelector(selector)?.getBoundingClientRect();
        const rail = box('.cbv1-rail');
        const stage = box('.cbv1-stage');
        const heading = box('.cbv1-rail h1');
        const filters = box('.cbv1-rail__filters');
        const toggles = box('.cb-browse-toggles');
        const selects = box('.cb-browse-selects');
        const results = box('.cbv1-index__results');
        const footer = box(':scope > .site-footer');
        const header = document.querySelector('.cbv1-floating-nav-root .site-header')?.getBoundingClientRect();
        return { rail: rail && { x: rail.x, y: rail.y, width: rail.width, right: rail.right, bottom: rail.bottom },
          stage: stage && { x: stage.x, y: stage.y, width: stage.width, bottom: stage.bottom },
          heading: heading && { x: heading.x, y: heading.y, right: heading.right },
          filtersBottom: filters?.bottom, resultsTop: results?.top, footerTop: footer?.top,
          togglesBottom: toggles?.bottom, selectsTop: selects?.top,
          headerBottom: header?.bottom, documentWidth: document.documentElement.scrollWidth };
      });
      expect(bounds.rail).not.toBeNull();
      expect(bounds.stage).not.toBeNull();
      expect(bounds.heading).not.toBeNull();
      expect(bounds.documentWidth).toBeLessThanOrEqual(width + 3);
      expect(bounds.heading!.x).toBeGreaterThanOrEqual(bounds.rail!.x - 2);
      expect(bounds.heading!.right).toBeLessThanOrEqual(bounds.rail!.right + 2);
      if (bounds.filtersBottom && bounds.resultsTop) {
        expect(bounds.filtersBottom).toBeLessThanOrEqual(bounds.resultsTop + 2);
      }
      if (bounds.togglesBottom && bounds.selectsTop) {
        expect(bounds.togglesBottom).toBeLessThanOrEqual(bounds.selectsTop + 2);
      }
      if (width > 730) {
        expect(Math.abs(bounds.rail!.right - bounds.stage!.x)).toBeLessThanOrEqual(3);
        expect(bounds.rail!.width / width).toBeCloseTo(0.42, 2);
        expect(Math.abs(bounds.rail!.y - bounds.stage!.y)).toBeLessThanOrEqual(3);
      } else {
        expect(bounds.rail!.y).toBeGreaterThanOrEqual((bounds.headerBottom ?? 64) - 3);
        expect(bounds.stage!.y).toBeGreaterThanOrEqual(bounds.rail!.bottom - 3);
        expect(bounds.footerTop).toBeGreaterThanOrEqual(bounds.stage!.bottom - 3);
        expect(bounds.heading!.y).toBeLessThan(900);
      }
      if (browserName === 'chromium') {
        mkdirSync('build/ui-audit', { recursive: true });
        await page.screenshot({ path: `build/ui-audit/${name}-${width}.png`, animations: 'disabled' });
      }
    });
  }
}
