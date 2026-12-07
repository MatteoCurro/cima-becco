import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const atlas = JSON.parse(readFileSync(new URL('../src/data/ferrataPatMappedGpxV1.json', import.meta.url), 'utf8')) as {
  entries: { slug: string; filename: string; number: string; sha256: string; pointCount: number; channel?: string }[];
};
const testedNew = new Set(['via-ferrata-rio-secco-cadino','via-ferrata-sosat-dolomiti-brenta']);

async function routePixels(page: Page, canvas: Locator) {
  const shot = await canvas.screenshot({ scale: 'css' });
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const out = document.createElement('canvas');
    out.width = img.naturalWidth;
    out.height = img.naturalHeight;
    const ctx = out.getContext('2d');
    if (!ctx) throw Error('Cannot inspect the rendered map pixels');
    ctx.drawImage(img, 0, 0);
    const a = ctx.getImageData(0, 0, out.width, out.height).data;
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      // The visible MapLibre line is #f71970, at .9 opacity over the map.
      if (a[i] > 210 && a[i + 1] < 85 && a[i + 2] > 74 && a[i + 2] < 170) count++;
    }
    return count;
  }, shot.toString('base64'));
}

async function routeLayerState(map: Locator) {
  return map.locator('.cb-atlas-map[role="application"]').evaluate(node=>{
    type MapView={getLayer:(id:string)=>unknown;getLayoutProperty:(id:string,key:string)=>string|undefined};
    type Hook={memoizedState?:{current?:MapView};next?:Hook};
    type Fiber={memoizedState?:Hook;return?:Fiber};
    const host=node as unknown as Record<string,Fiber>;
    const key=Object.keys(host).find(k=>k.startsWith('__reactFiber
  test('GPX cartografico locale legato unicamente a ' + entry.slug, async ({ page, browserName }, info) => {
    if (testedNew.has(entry.slug)) test.setTimeout(55_000);
    await page.setViewportSize({ width: 390, height: 850 });
    const dossier = await page.goto('/ferrate/' + entry.slug + '/?design=cimabecco-v1');
    expect(dossier?.status()).toBe(200);
    const map = page.locator('.cb-location-side-map[aria-label^="Traccia cartografica · "]');
    await expect(map).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.cb-ferrata-track-credit')).toContainText('non comprende il giro completo');
    await expect(page.locator('.cb-ferrata-track-credit')).toContainText('CC0 1.0');
    await expect(map.locator('.maplibregl-marker')).toHaveCount(0);
    const link = page.getByRole('link', { name: 'Scarica GPX', exact: true });
    const path = '/data/ferrata-gpx/pat-trentino-v1/' + entry.filename;
    await expect(link).toHaveCount(1);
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
    if (entry.slug === 'colodri-colt' || testedNew.has(entry.slug)) {
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
      expect(download.suggestedFilename()).toBe(entry.filename);
    }
    if (testedNew.has(entry.slug)) {
      await expect(page.getByText(/Stato di percorribilità non confermato/)).toBeVisible();
      await map.locator('summary[aria-label="Opzioni della mappa"]').click();
      const switchLine = map.getByRole('button', { name: 'Traccia GPX', exact: true });
      await expect(switchLine).toHaveAttribute('aria-pressed', 'true');
      if (browserName === 'chromium') {
        const canvas = map.locator('.maplibregl-canvas');
        await expect(canvas).toBeVisible({ timeout: 15_000 });
        await expect.poll(() => routePixels(page, canvas), { timeout: 15_000 }).toBeGreaterThan(20);
        await expect.poll(() => routeLayerState(map)).toEqual(['visible','visible']);
        const shown = await routePixels(page, canvas);
        expect(shown).toBeGreaterThan(20);
        await info.attach(entry.slug + '-390px', { body: await canvas.screenshot({scale:'css'}), contentType:'image/png' });
        await switchLine.click();
        await expect(switchLine).toHaveAttribute('aria-pressed', 'false');
        await expect.poll(() => routeLayerState(map)).toEqual(['none','none']);
        // The basemap can have pink pixels of its own; require a visible drop as well as both exact layout states.
        await expect.poll(() => routePixels(page, canvas), { timeout: 6_000 }).toBeLessThan(shown * 0.72);
      } else {
        await switchLine.click();
        await expect(switchLine).toHaveAttribute('aria-pressed', 'false');
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  });
}

test('G2 senza allineamento e sorgente G0 non ereditano nessun GPX', async ({ page }) => {
  for (const [slug, heading] of [
    ['rio-sallagoni', /Via ferrata Rio Sallagoni/],
    ['via-ferrata-fiamme-gialle-vani-alti', /Fiamme Gialle ai Vani Alti/],
  ] as const) {
    await page.goto('/ferrate/' + slug + '/');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Scarica GPX', exact: true })).toHaveCount(0);
    await expect(page.locator('.cb-location-side-map[aria-label^="Traccia cartografica · "]')).toHaveCount(0);
  }
  const held = await page.request.get('/data/ferrata-gpx/pat-trentino-v1/bocchette-centrali-o305c.gpx');
  // A static preview server may fall back to its HTML shell instead of a 404.
  expect((await held.text()).trim()).not.toMatch(/^<\?xml[^>]+>\s*<gpx\b/);
});
));
    let owner=key?host[key]:undefined;
    while(owner){
      for(let hook=owner.memoizedState;hook;hook=hook.next){
        const m=hook.memoizedState?.current;
        if(typeof m?.getLayer!=='function'||typeof m.getLayoutProperty!=='function')continue;
        const ids=['cb-atlas-nearby-route-outline','cb-atlas-nearby-route-line'];
        if(ids.every(id=>Boolean(m.getLayer(id))))return ids.map(id=>m.getLayoutProperty(id,'visibility')??'visible');
      }
      owner=owner.return;
    }
    return null;
  });
}

for (const entry of atlas.entries) {
  test('GPX cartografico locale legato unicamente a ' + entry.slug, async ({ page, browserName }, info) => {
    if (testedNew.has(entry.slug)) test.setTimeout(55_000);
    await page.setViewportSize({ width: 390, height: 850 });
    const dossier = await page.goto('/ferrate/' + entry.slug + '/?design=cimabecco-v1');
    expect(dossier?.status()).toBe(200);
    const map = page.locator('.cb-location-side-map[aria-label^="Traccia cartografica · "]');
    await expect(map).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.cb-ferrata-track-credit')).toContainText('non comprende il giro completo');
    await expect(page.locator('.cb-ferrata-track-credit')).toContainText('CC0 1.0');
    await expect(map.locator('.maplibregl-marker')).toHaveCount(0);
    const link = page.getByRole('link', { name: 'Scarica GPX', exact: true });
    const path = '/data/ferrata-gpx/pat-trentino-v1/' + entry.filename;
    await expect(link).toHaveCount(1);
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
    if (entry.slug === 'colodri-colt' || testedNew.has(entry.slug)) {
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
      expect(download.suggestedFilename()).toBe(entry.filename);
    }
    if (testedNew.has(entry.slug)) {
      await expect(page.getByText(/Stato di percorribilità non confermato/)).toBeVisible();
      await map.locator('summary[aria-label="Opzioni della mappa"]').click();
      const switchLine = map.getByRole('button', { name: 'Traccia GPX', exact: true });
      await expect(switchLine).toHaveAttribute('aria-pressed', 'true');
      if (browserName === 'chromium') {
        const canvas = map.locator('.maplibregl-canvas');
        await expect(canvas).toBeVisible({ timeout: 15_000 });
        await expect.poll(() => routePixels(page, canvas), { timeout: 15_000 }).toBeGreaterThan(20);
        const shown = await routePixels(page, canvas);
        expect(shown).toBeGreaterThan(20);
        await info.attach(entry.slug + '-390px', { body: await canvas.screenshot({scale:'css'}), contentType:'image/png' });
        await switchLine.click();
        await expect(switchLine).toHaveAttribute('aria-pressed', 'false');
        await expect.poll(() => routePixels(page, canvas), { timeout: 6_000 }).toBeLessThan(shown / 3);
      } else {
        await switchLine.click();
        await expect(switchLine).toHaveAttribute('aria-pressed', 'false');
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  });
}

test('G2 senza allineamento e sorgente G0 non ereditano nessun GPX', async ({ page }) => {
  for (const [slug, heading] of [
    ['rio-sallagoni', /Via ferrata Rio Sallagoni/],
    ['via-ferrata-fiamme-gialle-vani-alti', /Fiamme Gialle ai Vani Alti/],
  ] as const) {
    await page.goto('/ferrate/' + slug + '/');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Scarica GPX', exact: true })).toHaveCount(0);
    await expect(page.locator('.cb-location-side-map[aria-label^="Traccia cartografica · "]')).toHaveCount(0);
  }
  const held = await page.request.get('/data/ferrata-gpx/pat-trentino-v1/bocchette-centrali-o305c.gpx');
  // A static preview server may fall back to its HTML shell instead of a 404.
  expect((await held.text()).trim()).not.toMatch(/^<\?xml[^>]+>\s*<gpx\b/);
});
