import { expect,test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function openGymMap(page: Page) {
  const stage = page.locator('.cbv1-gym-stage');
  const map = page.getByRole('region',{name:'Mappa della palestra'});
  if (await stage.getByRole('figure').isVisible()) {
    const view = stage.getByRole('group',{name:'Vista della palestra'});
    const mapButton = view.getByRole('button',{name:'Mappa',exact:true});
    await expect(view.getByRole('button',{name:'Foto',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(mapButton).toBeVisible();
    await expect(mapButton).toHaveAttribute('aria-pressed','false');
    await expect(map).toHaveCount(0);
    await mapButton.focus();
    await expect(mapButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(mapButton).toHaveAttribute('aria-pressed','true');
  }
  await expect(map).toBeVisible();
}

test('Palestre direct index lists real entries and filters consistently', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  // Exercise the no-pin state independently of future data enrichment.
  await page.route('**/data/atlas/climbing-gyms-v1.json', async route => {
    const response = await route.fetch();
    const data = await response.json();
    const gym = data.gyms.find((gym: { slug: string }) => gym.slug === 'double-dyno-cagliari');
    gym.position = null;
    gym.media = [];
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
  await expect(page.locator('a[href*="openstreetmap.org/search"],a[href*="openstreetmap.org/?mlat="],a[href*="openstreetmap.org/node/"]')).toHaveCount(0);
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
  await openGymMap(page);
  await expect(page.getByText('contributori OpenStreetMap',{exact:true})).toBeVisible();
  await expect(page.locator('a[href*="openstreetmap.org/search"],a[href*="openstreetmap.org/?mlat="],a[href*="openstreetmap.org/node/"]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
});

test('licensed archival photo appears on the correct physical branch with author and licence', async ({ page }) => {
  await page.goto('/palestre/salewa-cube-bolzano-sud/');
  const stage = page.locator('.cbv1-gym-stage');
  await expect(stage.getByRole('figure').filter({hasText:'Foto d’archivio del 2012'})).toBeVisible();
  await expect(stage.getByRole('link',{name:'CC BY-SA 3.0'})).toHaveAttribute('href','https://creativecommons.org/licenses/by-sa/3.0/');
  const view = page.getByRole('group',{name:'Vista della palestra'});
  await expect(view.getByRole('button',{name:'Foto'})).toHaveAttribute('aria-pressed','true');
  await view.getByRole('button',{name:'Mappa'}).click();
  await expect(page.getByRole('region',{name:'Mappa della palestra'})).toBeVisible();
  await view.getByRole('button',{name:'Foto'}).click();
  await expect(stage.getByRole('figure')).toBeVisible();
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
  await page.route(/thumb\.wikimedia\.org|\/media\/gyms\/salewa-cube-bolzano-sud\//, route => route.abort());
  await page.goto('/palestre/salewa-cube-bolzano-sud/');
  await expect(page.getByText('La foto non si è caricata.')).toBeVisible();
  await expect(page.getByRole('link',{name:'Apri la foto d’archivio'})).toHaveAttribute('href',/commons\.wikimedia\.org\/wiki\/File:/);
  await expect(page.locator('.cbv1-gym-stage').getByRole('link',{name:'CC BY-SA 3.0'})).toBeVisible();
});

test('civic coordinates stay distinct from a venue entrance and their credit is correct', async ({page}) => {
  await page.goto('/palestre/double-dyno-cagliari/');
  const map = page.getByRole('group',{name:'Vista della palestra'}).getByRole('button',{name:'Mappa'});
  const heading = page.getByRole('heading',{name:'Double Dyno'});
  await expect(heading).toBeVisible();
  if(await map.count()) await map.click();
  await expect(page.getByText('Civico, non ingresso della palestra',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'CC BY 4.0',exact:true})).toHaveAttribute('href','https://creativecommons.org/licenses/by/4.0/');
  await expect(page.locator('a[href*="openstreetmap.org/search"],a[href*="openstreetmap.org/?mlat="],a[href*="openstreetmap.org/node/"]')).toHaveCount(0);
  await page.goto('/palestre/');
  await expect(page.getByRole('link',{name:'ANNCSU (Agenzia delle Entrate / Istat)'})).toBeVisible();
});

test('a dossier with no verified position keeps its address without a pin or an external directions link', async ({page})=>{
  await page.goto('/palestre/morgia-climbing-oratino/');
  await expect(page.getByText('La posizione sulla mappa non è ancora verificata.',{exact:false})).toBeVisible();
  await expect(page.locator('a[href*="openstreetmap.org/search"],a[href*="openstreetmap.org/?mlat="],a[href*="openstreetmap.org/node/"]')).toHaveCount(0);
});

test('independent logo and cover do not hide official prices or introduce horizontal scrolling',async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('https://example.test/verified-logo.svg',route=>route.fulfill({
    contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#222"/></svg>',
  }));
  await page.route('**/data/atlas/climbing-gyms-v1.json',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    const row=data.gyms.find((g:{slug:string})=>g.slug==='salewa-cube-bolzano-sud');
    row.admissionPrices={currency:'EUR',checkedOn:'2026-12-03',source:row.sources[0],options:[
      {type:'single',label:'Ingresso intero',amountCents:1250,notes:'Accesso giornaliero'},
    ]};
    row.media.push({kind:'logo',url:'https://example.test/verified-logo.svg',source:'https://example.test/logo-credit',author:'Autore logo',license:'CC BY 4.0',
      licenseUrl:'https://creativecommons.org/licenses/by/4.0/',reuseAllowed:true,subjectVerified:true});
    const bare=data.gyms.find((g:{slug:string})=>g.slug==='morgia-climbing-oratino');
    delete bare.admissionPrices;
    await route.fulfill({response,json:data});
  });
  await page.goto('/palestre/salewa-cube-bolzano-sud/');
  await expect(page.getByRole('img',{name:/Logo di Salewa/})).toBeVisible();
  await expect(page.locator('.cbv1-gym-stage').getByRole('figure').filter({hasText:'Foto d’archivio del 2012'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'INGRESSI E PREZZI.'})).toBeVisible();
  await expect(page.getByText('Ingresso intero',{exact:false})).toBeVisible();
  await expect(page.getByText(/12,50\s*€/)).toBeVisible();
  await expect(page.getByRole('link',{name:'Tariffe ufficiali'})).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto('/palestre/morgia-climbing-oratino/');
  await expect(page.getByRole('heading',{name:'LA STRUTTURA.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'INGRESSI E PREZZI.'})).toHaveCount(0);
});

test('live MoveLab catalog record keeps its old permalink, aliases, official prices and internal map',async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  const response=await page.goto('/palestre/');
  expect(response?.ok()).toBe(true);
  await page.getByLabel('Cerca palestra o città').fill('Sportler Climbing Center');
  await page.getByRole('link',{name:/MoveLab Climbing/}).click();
  await expect(page).toHaveURL(/\/palestre\/sportler-climbing-center-silea\/$/);
  await expect(page.getByRole('heading',{name:'MoveLab Climbing'})).toBeVisible();
  await expect(page.getByText('Via Combattenti Alleati 1, 31057 Silea',{exact:true})).toBeVisible();
  await openGymMap(page);
  await expect(page.getByText('contributori OpenStreetMap',{exact:true})).toBeVisible();
  await expect(page.getByText(/ODbL/)).toBeVisible();
  await expect(page.locator('a[href*="openstreetmap.org/search"],a[href*="openstreetmap.org/?mlat="],a[href*="openstreetmap.org/way/"]')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'INGRESSI E PREZZI.'})).toBeVisible();
  await expect(page.getByText('Giornaliero adulti',{exact:true})).toBeVisible();
  await expect(page.getByText(/16,00\s*€/)).toBeVisible();
  await expect(page.getByRole('link',{name:'Tariffe ufficiali'})).toHaveAttribute('href','https://movelab-climbing.it/');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content','noindex,follow');
});

test('mobile gym gallery preserves cover and credits, suppresses duplicates and handles a missing asset', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const slug='salewa-cube-bolzano-sud';
  const base='/media/gyms/'+slug+'/';
  await page.route('**/data/atlas/climbing-gyms-v1.json', async route => {
    const response=await route.fetch();
    const data=await response.json();
    const gym=data.gyms.find((entry:{slug:string})=>entry.slug===slug);
    const cover=gym.media.find((item:{kind:string})=>item.kind==='photo');
    data.gyms.find((entry:{slug:string})=>entry.slug==='double-dyno-cagliari').media=[];
    gym.media=[cover, {...cover},
      {...cover, url:base+'parete.png', author:'Autore parete', caption:'Parete del centro'},
      {...cover, url:base+'sala.png', author:'Autore sala', caption:'Sala del centro'},
      {...cover, url:'/media/gyms/altra-palestra/foto.png', author:'Non mostrare'}
    ];
    await route.fulfill({response,json:data});
  });
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGMQs9aDIwacHABzHQX1uPxzLAAAAABJRU5ErkJggg==', 'base64');
  await page.route('**'+base+'parete.png', route=>route.fulfill({contentType:'image/png',body:image}));
  await page.route('**'+base+'sala.png', route=>route.fulfill({status:404}));
  await page.goto('/palestre/'+slug+'/');
  await expect(page.getByRole('heading',{name:'GALLERIA FOTOGRAFICA.'})).toBeVisible();
  const gallery=page.locator('.cbv1-gym-gallery');
  await expect(gallery.getByRole('figure')).toHaveCount(2);
  await expect(gallery.getByRole('link',{name:'Parete del centro'})).toHaveAttribute('href',base+'parete.png');
  await expect(gallery.getByRole('link',{name:'Autore parete'})).toBeVisible();
  await expect(gallery.getByRole('link',{name:'CC BY-SA 3.0'})).toHaveCount(2);
  await gallery.scrollIntoViewIfNeeded();
  await expect.poll(() => gallery.getByRole('img',{name:'Parete del centro'}).evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(4);
  await expect(gallery.getByText('Foto non disponibile.',{exact:false})).toBeVisible();
  await expect(gallery.getByRole('link',{name:'Autore sala'})).toBeVisible();
  await expect(page.getByText('Non mostrare')).toHaveCount(0);
  await expect(page.locator('.cbv1-gym-stage figure')).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto('/palestre/double-dyno-cagliari/');
  await expect(page.getByRole('heading',{name:'Double Dyno'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'GALLERIA FOTOGRAFICA.'})).toHaveCount(0);
});

test('Salewa serves its real gallery from this host with distinct physical photos and preserved credits', async ({page,request}) => {
  await page.setViewportSize({width:390,height:844});
  const dossier='/palestre/salewa-cube-bolzano-sud/';
  const response=await page.goto(dossier);
  expect(response?.ok()).toBe(true);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content','noindex,follow');
  const cover=page.locator('.cbv1-gym-stage figure');
  const gallery=page.locator('.cbv1-gym-gallery');
  await expect(page.getByRole('heading',{name:'GALLERIA FOTOGRAFICA.'})).toBeVisible();
  expect(await gallery.getByRole('figure').count()).toBeGreaterThanOrEqual(2);
  const pictures=[cover, ...await gallery.getByRole('figure').all()];
  const paths = new Set<string>();
  for (const figure of pictures) {
    await figure.scrollIntoViewIfNeeded();
    const image=figure.getByRole('img');
    await expect.poll(() => image.evaluate(node=>(node as HTMLImageElement).naturalWidth)).toBeGreaterThan(300);
    const url=(await image.getAttribute('src'))!;
    expect(url).toMatch(/^\/media\/gyms\/salewa-cube-bolzano-sud\/[a-z0-9-]+\.webp$/);
    const asset=await request.get(url);
    expect(asset.status()).toBe(200);
    expect(new URL(asset.url()).origin).toBe(new URL(page.url()).origin);
    expect(asset.headers()['content-type']).toMatch(/image\/webp/);
    const body=await asset.body();
    expect(body.toString('ascii', 0, 4)).toBe('RIFF');
    expect(body.toString('ascii', 8, 12)).toBe('WEBP');
    paths.add(url);
    if (url.includes('/foto-')) {
      await expect(figure.getByRole('link',{name:'Uso su Cima Becco autorizzato',exact:true})).toBeVisible();
    } else {
      await expect(figure.locator('figcaption a[href^="https://commons.wikimedia.org/wiki/File:"]')).toBeVisible();
      await expect(figure.locator('figcaption a[href^="https://creativecommons.org/licenses/"]')).toBeVisible();
      await expect(figure.getByText('ricodificata in WebP',{exact:false})).toBeVisible();
    }
  }
  expect(paths.size).toBe(pictures.length);
  const staticHtml=await (await request.get(dossier)).text();
  expect(staticHtml).toContain('Galleria fotografica');
  expect(staticHtml).toMatch(/<meta[^>]+property="og:image"[^>]+content="https:\/\/[^"]+\/media\/gyms\/salewa-cube-bolzano-sud\//);
  for (const path of paths) expect(staticHtml).toContain('src="'+path+'"');
  await expect(gallery.getByRole('link',{name:'OberalpHR'})).toBeVisible();
  await expect(gallery.getByRole('link',{name:'CC BY-SA 4.0'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Double Dyno serves the authorized gallery and a distinct local logo', async ({page,request}) => {
  await page.setViewportSize({width:390,height:844});
  const dossier='/palestre/double-dyno-cagliari/';
  await page.goto(dossier);
  const logo=page.getByRole('img',{name:'Logo di Double Dyno',exact:true});
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('src','/media/gyms/double-dyno-cagliari/logo.webp');
  const cover=page.locator('.cbv1-gym-stage figure img');
  await expect(cover).toHaveAttribute('src',/\/media\/gyms\/double-dyno-cagliari\/foto-/);
  const gallery=page.locator('.cbv1-gym-gallery');
  expect(await gallery.getByRole('figure').count()).toBeGreaterThanOrEqual(4);
  const photos=await gallery.getByRole('img').all();
  const urls=new Set<string>();
  for(const image of photos) {
    await expect(image).toHaveAttribute('loading','lazy');
    const src=(await image.getAttribute('src'))!;
    const asset=await request.get(src);
    expect(asset.status()).toBe(200);
    expect(asset.headers()['content-type']).toMatch(/image\/webp/);
    urls.add(src);
  }
  expect(urls.size).toBe(photos.length);
  const rights=page.getByRole('link',{name:'Uso su Cima Becco autorizzato',exact:true}).first();
  await expect(rights).toHaveAttribute('href','https://www.cimabecco.it/media/gyms/diritti.html');
  const notice=await request.get('/media/gyms/diritti.html');
  expect(notice.status()).toBe(200);
  expect(await notice.text()).toContain('Non è una licenza aperta');
  const html=await (await request.get(dossier)).text();
  expect(html).toMatch(/<meta[^>]+property="og:image"[^>]+content="https:\/\/[^"]+\/media\/gyms\/double-dyno-cagliari\/foto-/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
