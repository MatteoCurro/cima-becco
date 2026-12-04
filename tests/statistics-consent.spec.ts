import { expect, test, type BrowserContext } from '@playwright/test';

const KEY = 'cimabecco:statistics-consent:v1';
const LIVE = 'https://www.cimabecco.it';
const ROOT = 'https://cimabecco.it';
const PREVIEW = 'https://preview-cima-becco.chatgpt.site';

async function isolate(context: BrowserContext) {
  const requests: string[] = [];
  // The consent test owns its network; fonts and map providers are unrelated.
  await context.route('**/*', route => route.abort());
  for (const site of [LIVE, ROOT, PREVIEW]) {
    await context.route(`${site}/**`, async route => {
      const url = new URL(route.request().url());
      const response = await fetch(`http://127.0.0.1:5180${url.pathname}${url.search}`);
      const body = Buffer.from(await response.arrayBuffer());
      try {
        await route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? undefined, body });
      } catch (error) {
        if (!/closed|ended/i.test(String(error))) throw error;
      }
    });
  }
  await context.route(/https:\/\/[^/]*(?:googletagmanager\.com|google-analytics\.com|doubleclick\.net)\//, async route => {
    requests.push(route.request().url());
    await route.fulfill({ contentType: 'application/javascript', body: 'window.cbTestContainerLoaded=true;' });
  });
  return requests;
}

async function consentOrder(page: import('@playwright/test').Page) {
  return page.evaluate(() => (window.dataLayer ?? []).map(item =>
    item && typeof item === 'object' && '0' in item ? Array.from(item as ArrayLike<unknown>) : item));
}
const views = (rows: unknown[]) => rows.filter(item => Array.isArray(item) && item[0] === 'event');
const view = (location: string) => ['event', 'page_view', {
  send_to: 'G-LHCCP439WP', page_location: location, page_referrer: '', page_title: 'Cima Becco',
}];

test('no Google analytics request or consent command before consent or after reject', async ({ context, page }) => {
  const requests = await isolate(context);
  await page.goto(LIVE + '/', { waitUntil: 'domcontentloaded' });
  const panel = page.getByRole('complementary', { name: 'Statistiche facoltative' });
  await expect(panel).toBeVisible();
  expect(requests).toEqual([]);
  expect(await consentOrder(page)).toEqual([]);
  await expect(panel.getByRole('button', { name: 'Rifiuta' })).toBeVisible();
  await panel.getByRole('button', { name: 'Rifiuta' }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(k => window.localStorage.getItem(k), KEY)).toBe('declined');
  expect(requests).toEqual([]);
});

test('accepts one exact GTM with denied ads and sends only unique safe page views', async ({ context, page }) => {
  const requests = await isolate(context);
  await page.goto(LIVE + '/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Accetta statistiche' }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests).toEqual(['https://www.googletagmanager.com/gtm.js?id=GTM-5C2F7XKR']);
  expect(await page.evaluate(() => window['ga-disable-G-LHCCP439WP'])).toBe(false);
  await expect(page.locator('#cb-statistics-tag-manager')).toHaveAttribute('referrerpolicy', 'no-referrer');
  const rows = await consentOrder(page);
  expect(rows[0]).toMatchObject(['consent', 'default', {
    analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  }]);
  expect(rows[1]).toMatchObject(['consent', 'update', {
    analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  }]);
  expect(rows[2]).toMatchObject({ event: 'gtm.js' });
  await expect.poll(async () => views(await consentOrder(page))).toEqual([view(LIVE + '/')]);
  const commandTypes = await page.evaluate(() => (window.dataLayer ?? []).map(item =>
    Object.prototype.toString.call(item)));
  expect(commandTypes).toEqual(['[object Arguments]', '[object Arguments]', '[object Object]', '[object Arguments]']);
  await page.evaluate(() => {
    history.pushState({}, '', '/palestre/');
    history.replaceState({}, '', '/palestre/');
  });
  await expect.poll(async () => views(await consentOrder(page)).length).toBe(2);
  await page.evaluate(() => {
    history.pushState({}, '', '/palestre/?token=should_never_ship#subject');
    history.pushState({}, '', '/community/tracce/fixture-person/');
  });
  await expect.poll(() => page.evaluate(() => window['ga-disable-G-LHCCP439WP'])).toBe(true);
  expect(views(await consentOrder(page))).toEqual([
    view(LIVE + '/'),
    view(LIVE + '/palestre/'),
  ]);
  expect(requests).toHaveLength(1);
});

test('privacy controls revoke consent, reload without GTM and keep login cookie', async ({ context, page }) => {
  const requests = await isolate(context);
  await page.goto(LIVE + '/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Accetta statistiche' }).click();
  await expect.poll(() => requests.length).toBe(1);
  await context.addCookies([
    { name: '_ga', value: 'sample-analytics', url: LIVE + '/' },
    { name: '_ga_LHCCP439WP', value: 'sample-analytics', url: LIVE + '/' },
    { name: '_ga_OTHERPROPERTY', value: 'other-property', url: LIVE + '/' },
    { name: 'sb-cb-auth-token', value: 'sample-account', url: LIVE + '/' },
  ]);
  await page.getByRole('button', { name: 'Esplora' }).first().click();
  await page.getByRole('button', { name: 'Preferenze statistiche' }).first().click();
  await page.getByRole('complementary', { name: 'Preferenze statistiche' }).getByRole('button', { name: 'Rifiuta' }).click();
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k), KEY)).toBe('declined');
  const names = (await context.cookies(LIVE)).map(cookie => cookie.name);
  expect(names).toContain('sb-cb-auth-token');
  expect(names).not.toContain('_ga');
  expect(names).not.toContain('_ga_LHCCP439WP');
  expect(names).toContain('_ga_OTHERPROPERTY');
  await expect(page.locator('script[src*="googletagmanager.com/"]')).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

for (const unsupported of [PREVIEW + '/', LIVE + '/#account', LIVE + '/?token=fixture', LIVE + '/community/tracce/fixture/']) {
  test(`never loads analytics for excluded document ${unsupported}`, async ({ context, page }) => {
    const requests = await isolate(context);
    await context.addInitScript(k => localStorage.setItem(k, 'accepted'), KEY);
    await page.goto(unsupported, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.cbDesign)).toBe('cimabecco-v1');
    await expect(page.locator('script[src*="googletagmanager.com/"]')).toHaveCount(0);
    expect(await consentOrder(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test('also allows apex public origin after saved consent', async ({ context, page }) => {
  const requests = await isolate(context);
  await context.addInitScript(k => localStorage.setItem(k, 'accepted'), KEY);
  await page.goto(ROOT + '/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => requests.length).toBe(1);
  await expect.poll(async () => views(await consentOrder(page))).toEqual([view(ROOT + '/')]);
});


test('a restored page rechecks revocation missed while frozen', async ({ context, page }) => {
  const requests = await isolate(context);
  await page.goto(LIVE + '/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Accetta statistiche' }).click();
  await expect.poll(() => requests.length).toBe(1);
  await context.addCookies([{ name: '_ga', value: 'sample-analytics', url: LIVE + '/' }]);
  const reloaded = page.waitForEvent('domcontentloaded');
  await page.evaluate(k => {
    localStorage.setItem(k, 'declined');
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  }, KEY);
  await reloaded;
  await expect.poll(async () => (await context.cookies(LIVE)).some(c => c.name === '_ga')).toBe(false);
  await expect(page.locator('script[src*="googletagmanager.com/"]')).toHaveCount(0);
  expect(requests).toHaveLength(1);
});
