import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Playwright runs the spec as Node ESM; the app's Vite JSON loader is absent.
const atlas = JSON.parse(readFileSync(new URL('../src/data/ferrataPatMappedGpxV1.json', import.meta.url), 'utf8')) as {
  entries: { slug: string; filename: string; number: string; sha256: string; pointCount: number; channel?: string }[];
};

for (const entry of atlas.entries) {
  test('GPX cartografico locale legato unicamente a ' + entry.slug, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 850 });
    const dossier = await page.goto('/ferrate/' + entry.slug + '/?design=cimabecco-v1');
    expect(dossier?.status()).toBe(200);
    const section = page.getByRole('region', { name: 'Allineamento cartografico e GPX' });
    const reviewed = entry.channel === 'reviewed-vieferrate';
    const map = page.getByRole('region', { name: reviewed ? 'Mappa del luogo documentato' : 'Mappa del riferimento della scheda ufficiale' });
    await expect(map).toContainText(reviewed ? /non è una traccia percorribile/i : /non identifica l['’]attacco/i, { timeout: 30_000 });
    await expect(section).toBeVisible();
    await expect(section).toContainText('non una registrazione GPS');
    await expect(section).toContainText('Avvicinamento e rientro non sono inclusi come tracce separate');
    await expect(section).toContainText('accuratezza dichiarata 50 m');
    await expect(section).toContainText(entry.number);
    await expect(section.locator('time')).toHaveAttribute('datetime', '2026-06-04');
    const link = section.getByRole('link', { name: 'Scarica GPX cartografico', exact: true });
    const path = '/data/ferrata-gpx/pat-trentino-v1/' + entry.filename;
    await expect(link).toHaveAttribute('href', path);
    await expect(link).toHaveAttribute('download', entry.filename);
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).not.toMatch(/text\/html/i);
    const bytes = await response.body();
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256);
    const xml = bytes.toString('utf-8');
    expect(xml).toContain('<gpx version="1.1"');
    expect(xml).toContain('<type>provincial_named_ferrata_alignment</type>');
    expect(xml.match(/<trkseg>/g)).toHaveLength(1);
    expect(xml.match(/<trkpt /g)).toHaveLength(entry.pointCount);
    expect(xml).not.toContain('<time>');
    expect(xml).not.toContain('<ele>');
    if (entry.slug === 'colodri-colt' || reviewed) {
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
      expect(download.suggestedFilename()).toBe(entry.filename);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  });
}

test('G2 senza allineamento e sorgente G0 non ereditano nessun GPX', async ({ page }) => {
  await page.goto('/ferrate/rio-sallagoni/');
  await expect(page.getByRole('heading', { name: /Via ferrata Rio Sallagoni/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Scarica GPX cartografico' })).toHaveCount(0);

  await page.goto('/ferrate/via-ferrata-fiamme-gialle-vani-alti/');
  await expect(page.getByRole('heading', { name: /Fiamme Gialle ai Vani Alti/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Scarica GPX cartografico' })).toHaveCount(0);

  const held = await page.request.get('/data/ferrata-gpx/pat-trentino-v1/bocchette-centrali-o305c.gpx');
  // A static preview server may fall back to its HTML shell instead of a 404.
  expect((await held.text()).trim()).not.toMatch(/^<\?xml[^>]+>\s*<gpx\b/);
});
