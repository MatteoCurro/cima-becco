import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.skip(process.env.CB_HOME_PREVIEW !== '1', 'uses exact built canonical HTML and the SPA asset bundle');

const examples: Array<[string, RegExp, boolean?]> = [
  ['/', /Sentieri, trekking e arrampicata/i],
  ['/route/osm-hiking-1115956/', /Da Pian di Munciogn.*624.*GPX/i],
  ['/ferrate/amicizia-cima-sat/', /Ferrata.*Amicizia/i],
  ['/palestre/sportler-climbing-center-silea/', /MoveLab.*Silea/i, true],
  ['/falesie/col-rodella/', /Falesia.*Col Rodella/i, true],
  ['/comuni/moena/', /Comune.*Moena/i],
  ['/rifugi/monzoni-taramelli-torquato-cai-921800135/', /Rifugio.*Taramelli/i],
  ['/sezioni-cai/cai-catania/', /CAI Catania/i],
];

test('public static titles and share cards survive React hydration', async ({ page }) => {
  for (const [path, title, noindex] of examples) {
    await test.step(path, async () => {
      const rep = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(rep?.ok()).toBe(true);
      await expect(page.locator('html')).toHaveAttribute('data-cb-design', 'cimabecco-v1');
      await expect(page.locator('#root > main')).toHaveCount(0); // Generated shell replaced by React.
      await expect(page).toHaveTitle(title);
      const current = await page.title();
      expect(current).toMatch(/Cima Becco/);
      expect(current).not.toMatch(/Hill\s*GPX/i);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://www.cimabecco.it'+path);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', current);
      await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', current);
      const description = await page.locator('meta[name=description]').getAttribute('content');
      expect(description?.length).toBeGreaterThan(15);
      await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute('content', description!);
      if (noindex) await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
      else await expect(page.locator('meta[name=robots]')).toHaveCount(0);
    });
  }
});
test('SPA-only route navigation keeps the public site brand instead of HillGPX', async ({ page }) => {
  await page.addInitScript(()=>Object.defineProperty(navigator,'share',{
    configurable:true,value:async (item:ShareData)=>{ sessionStorage.setItem('test:share-payload',JSON.stringify(item)); },
  }));
  await page.goto('/');
  await expect(page.locator('.cb-explore-trigger')).toBeAttached();
  await page.goto('/#route/osm-hiking-1115956');
  await expect(page).toHaveTitle(/Da Pian di Munciogn.*624.*Cima Becco/i);
  await expect(page).not.toHaveTitle(/Hill\s*GPX/i);
  await page.getByRole('button',{name:'Share this route',exact:true}).click();
  await page.getByRole('dialog',{name:'Share this route'}).getByRole('button',{name:'Share',exact:true}).click();
  const payload=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('test:share-payload')||'null') as ShareData | null);
  expect(payload?.text).toMatch(/Da Pian di Munciogn.*624.*su Cima Becco/i);
});


test('Monte Ferru is a separate loop with sourced legs and no guessed road access or GPX elevation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#routes');
  await page.locator('summary').filter({ hasText: /^Anelli proposti \(1\)$/ }).click();
  const link = page.getByRole('link', { name: 'Anello da Baccu ’e Praidas per Monte Ferru e Coccorrocci', exact: true });
  await expect(link).toHaveAttribute('href', '/route/anello-baccu-e-praidas-monte-ferru/');
  await link.click();
  const details = page.getByRole('region', { name: 'Composizione dell’anello' });
  await expect(details.getByRole('link', {name:'Andata · C-103'})).toHaveAttribute('href','/route/osm-hiking-17626081/');
  await expect(details.getByRole('link', {name:'Ritorno · C-101'})).toHaveAttribute('href','/route/osm-hiking-15887556/');
  await expect(details.getByRole('link', {name:/Partenza documentata/})).toHaveAttribute('href',/sardegnasentieri\.it\/da-vedere\//);
  await expect(page.getByRole('link', {name:'Get directions to the start (opens in maps)'})).toHaveCount(0);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  const event = page.waitForEvent('download');
  await page.getByRole('button', {name:'Download GPX',exact:true}).click();
  const download = await event;
  const output = await download.path();
  expect(output).not.toBeNull();
  const xml = readFileSync(output!, 'utf8');
  expect(xml.match(/<trkpt\b/g)).toHaveLength(1390);
  expect(xml).not.toMatch(/<ele\b/i);
});

test('Sentieri distinguishes national CAI count and makes the latest official trails findable', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await page.goto('/?zona=1#routes', { waitUntil:'domcontentloaded' });
  const directory=page.getByRole('region',{name:'Catalogo nazionale dei sentieri CAI'});
  const data = await (await page.request.get('/data/routes-manifest.json')).json();
  const total = Object.keys(data.lookup).filter(slug=>/^osm-hiking-[1-9]\d*$/.test(slug)).length;
  expect(total).toBeGreaterThanOrEqual(19497);
  await expect(directory.getByText(total.toLocaleString('it-IT')+' sentieri CAI nel catalogo nazionale')).toBeVisible();
  await directory.locator('summary').filter({hasText:/^Nuovi dal catasto CAI/}).click();
  const search=directory.getByRole('searchbox',{name:'Cerca tra i nuovi sentieri CAI'});
  await search.fill('forca di presta');
  const trail=directory.locator('a[href="/route/osm-hiking-10579820/"]');
  await expect(trail).toContainText('Da Forca di Presta a Monte Vettore');
  await expect(trail).toHaveAttribute('href','/route/osm-hiking-10579820/');
  await trail.click();
  await expect(page.getByRole('heading',{level:1,name:/Forca di Presta.*Monte Vettore/i})).toBeVisible();
});

test('shared index cards keep details above their preview on mobile', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await page.goto('/palestre/', { waitUntil:'domcontentloaded' });
  const row=page.locator('.cbv1-index__results .cbv1-row').first();
  const copy=row.locator('.cbv1-row__copy');
  const media=row.locator('.cbv1-row__visual');
  await expect(copy.getByRole('heading', { level:2 })).toBeVisible();
  await expect(media).toBeVisible();
  const layout=await row.evaluate(el=>{
    const details=el.querySelector('.cbv1-row__copy')!.getBoundingClientRect();
    const media=el.querySelector('.cbv1-row__visual')!.getBoundingClientRect();
    return { gap:media.top-details.bottom, sameStart:Math.abs(details.left-media.left) };
  });
  expect(layout.gap).toBeGreaterThanOrEqual(0);
  expect(layout.sameStart).toBeLessThan(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(3);
});

test('Sentieri keeps the national catalogue usable when the browser has no WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable:true,
      value:function(this:HTMLCanvasElement, type:string, ...options:unknown[]) {
        return /webgl/i.test(type) ? null : Reflect.apply(original,this,[type,...options]);
      },
    });
  });
  await page.setViewportSize({ width:390, height:844 });
  await page.goto('/?zona=1#routes', { waitUntil:'domcontentloaded' });
  await expect(page.getByText('La ricerca sulla mappa non è disponibile in questo browser.',{exact:false})).toBeVisible();
  await expect(page.getByText('Aggiorno i sentieri di questa zona…',{exact:true})).toHaveCount(0);
  const directory=page.getByRole('region',{name:'Catalogo nazionale dei sentieri CAI'});
  await expect(directory.getByText(/sentieri CAI nel catalogo nazionale/)).toBeVisible();
  await directory.locator('summary').filter({hasText:/^Nuovi dal catasto CAI/}).click();
  await directory.getByRole('searchbox',{name:'Cerca tra i nuovi sentieri CAI'}).fill('Forca di Presta');
  await expect(directory.locator('a[href="/route/osm-hiking-10579820/"]')).toBeVisible();
});

test('gym index puts labelled facts before the preview and leaves room to open the card', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/palestre/',{waitUntil:'domcontentloaded'});
  const row=page.locator('.cbv1-index__results .cbv1-row').first();
  await expect(row.locator('.cbv1-row__metrics dt').getByText('Attività',{exact:true})).toBeVisible();
  await expect(row.locator('.cbv1-row__arrow')).toBeVisible();
  expect(await row.locator('.cbv1-row__visual').evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThan(125);
});

test('a published terrain route visibly marks the gain and loss as estimates', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const reply = await page.goto('/route/osm-hiking-12208412/', { waitUntil: 'domcontentloaded' });
  expect(reply?.ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: /Sentiero delle Formichelle/i })).toBeVisible();
  const metrics = page.locator('.cb-detail-metrics[aria-label="Dati principali del percorso"]');
  await expect(metrics.getByText('Dislivello positivo stimato', { exact: true })).toBeVisible();
  await expect(metrics.getByText('Dislivello negativo stimato', { exact: true })).toBeVisible();
});
