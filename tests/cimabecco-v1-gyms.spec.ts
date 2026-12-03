import { expect,test } from '@playwright/test';

test('Palestre direct index lists real entries and filters consistently', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  // Exercise the no-pin state independently of future data enrichment.
  await page.route('**/data/atlas/climbing-gyms-v1.json', async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.gyms.find((gym: { slug: string }) => gym.slug === 'double-dyno-cagliari').position = null;
    await route.fulfill({ response, json: data });
  });
  const response = await page.goto('/palestre/');
  expect(response?.ok()).toBe(true);
  await expect(page.getByRole('heading',{name:'PALESTRE.'})).toBeVisible();
  await page.getByLabel('Cerca palestra o città').fill('cagliari');
  await expect(page.getByRole('link',{name:/Double Dyno/})).toBeVisible();
  await expect(page.getByRole('link',{name:/Arena Boulder/})).toHaveCount(0);
  await page.getByRole('link',{name:/Double Dyno/}).click();
  await expect(page).toHaveURL(/\/palestre\/double-dyno-cagliari\/$/);
  await expect(page.getByRole('heading',{name:'Double Dyno'})).toBeVisible();
  await expect(page.getByText('Via del Timo 21, 09134 Cagliari')).toBeVisible();
  await expect(page.getByText('La posizione sulla mappa non è ancora verificata.',{exact:false})).toBeVisible();
  expect((await page.locator('.cbv1-stage').boundingBox())?.height).toBeLessThan(200);
  await expect(page.getByRole('link',{name:'Cerca indirizzo su OpenStreetMap'})).toHaveAttribute('href',/openstreetmap\.org\/search\?query=Via%20del%20Timo/);
  await expect(page.getByRole('link',{name:'Sito ufficiale'})).toHaveCount(1);
  await expect(page.getByText('Fonti della scheda',{exact:false})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'ULTIME NOVITÀ.'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content','noindex,follow');
});

test('coordinate-bearing dossier has a cited pin, direct URL and no horizontal overflow', async ({page}) => {
  await page.setViewportSize({width:1440,height:950});
  const response = await page.goto('/palestre/arena-boulder-arco/');
  expect(response?.ok()).toBe(true);
  await expect(page.getByRole('heading',{name:'Arena Boulder'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Mappa della palestra'})).toBeVisible();
  await expect(page.getByText('contributori OpenStreetMap',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Apri sulla mappa (OpenStreetMap)'})).toHaveAttribute('href','https://www.openstreetmap.org/node/14253640801');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
});

test('licensed archival photo appears on the correct physical branch with author and licence', async ({ page }) => {
  await page.goto('/palestre/salewa-cube-bolzano-sud/');
  await expect(page.getByRole('figure').filter({hasText:'Foto d’archivio del 2012'})).toBeVisible();
  await expect(page.getByRole('link',{name:'CC BY-SA 3.0'})).toHaveAttribute('href','https://creativecommons.org/licenses/by-sa/3.0/');
  const view = page.getByRole('group',{name:'Vista della palestra'});
  await expect(view.getByRole('button',{name:'Foto'})).toHaveAttribute('aria-pressed','true');
  await view.getByRole('button',{name:'Mappa'}).click();
  await expect(page.getByRole('region',{name:'Mappa della palestra'})).toBeVisible();
  await view.getByRole('button',{name:'Foto'}).click();
  await expect(page.getByRole('figure')).toBeVisible();
});

test('public gym opening hours identify closure and seasonal limits', async ({page})=>{
  await page.goto('/palestre/double-dyno-cagliari/');
  await expect(page.getByRole('heading',{name:'ORARI DI APERTURA.'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Sito ufficiale'})).toHaveAttribute('href','https://doubledyno.it/');
  await expect(page.getByRole('link',{name:'Fonte ufficiale degli orari'})).toHaveCount(0);
  await expect(page.getByText('Chiuso',{exact:true})).toHaveCount(2);
  await page.goto('/palestre/b-side-torino/');
  await expect(page.getByText('Sabato (ottobre–maggio)',{exact:true})).toBeVisible();
});

test('blocked archival image gives a useful labelled fallback without losing credits', async ({page}) => {
  await page.route(/thumb\.wikimedia\.org/, route => route.abort());
  await page.goto('/palestre/salewa-cube-bolzano-sud/');
  await expect(page.getByText('La foto non si è caricata.')).toBeVisible();
  await expect(page.getByRole('link',{name:'Apri la foto d’archivio'})).toHaveAttribute('href',/commons\.wikimedia\.org\/wiki\/File:/);
  await expect(page.getByRole('link',{name:'CC BY-SA 3.0'})).toBeVisible();
});

test('civic coordinates stay distinct from a venue entrance and their credit is correct', async ({page}) => {
  await page.route('**/data/atlas/climbing-gyms-v1.json', async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.gyms.find((gym: { slug: string }) => gym.slug === 'double-dyno-cagliari').position =
      {"lat":39.25323,"lng":9.11379,"provider":"anncsu","precision":"address","source":"https://github.com/anncsu-open/anncsu-viewer/blob/14e687c730a63139dc7edd7a0af7c4daa8876511/data/rilasci/2026-11-02/2026-11-02.json","license":"CC BY 4.0","release":"2026-11-02","accessId":"32537835","surveyMethod":4};
    await route.fulfill({ response, json: data });
  });
  await page.goto('/palestre/double-dyno-cagliari/');
  await expect(page.getByText('Civico, non ingresso della palestra',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'CC BY 4.0',exact:true})).toHaveAttribute('href','https://creativecommons.org/licenses/by/4.0/');
  await expect(page.getByRole('link',{name:'Apri sulla mappa (OpenStreetMap)'})).toHaveAttribute('href',/openstreetmap\.org\/\?mlat=39\.25323&mlon=9\.11379/);
  await page.goto('/palestre/');
  await expect(page.getByRole('link',{name:'ANNCSU (Agenzia delle Entrate / Istat)'})).toBeVisible();
});
