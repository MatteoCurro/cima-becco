import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

/**
 * CimaBecco V1 MapLibre contract. Real source coordinates, no synthetic elevation
 * or alternate map engine. Tests exercise the actual index and home controllers.
 */
test.describe('CimaBecco V1 — riconciliazione cartografica PR251', () => {
  for (const width of [390, 1440]) {
    test(`indice topografico 2D e marker stabili, ${width}px`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 850 });
      // Only tile host/path and HTTP status are kept; query parameters,
      // including public Mapbox tokens, must never enter CI artifacts.
      const tileReport:Array<{status:number|string;host:string;path:string}>=[];
      const track=(url:string,status:number|string)=>{
        try{
          const parsed=new URL(url);
          if(!/(?:openfreemap\.org|openmaps\.fr|arcgisonline\.com|mapbox\.com|openstreetmap\.org)$/.test(parsed.hostname))return;
          if(tileReport.length<100)tileReport.push({status,host:parsed.hostname,path:parsed.pathname.slice(0,130)});
        }catch{/* ignore opaque/internal requests */}
      };
      page.on('response',response=>track(response.url(),response.status()));
      page.on('requestfailed',request=>track(request.url(),request.failure()?.errorText??'failed'));
      await page.goto('/?design=cimabecco-v1#rifugi');
      const map = page.locator('.cbv1-stage__media .cb-atlas-map-wrap[data-presentation="index"]');
      await expect(map).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.cbv1-shell--index')).toBeVisible();
      await expect(map.locator('[aria-label="Attiva rilievo 3D"]')).toHaveCount(0);

      // Changing hover must not discard the canvas or instantiate another map.
      const canvas = map.locator('.cb-atlas-map').first();
      await expect(canvas).toBeVisible();
      // Assert *source installation*, not tile download. A restricted token can
      // return 403 on a localhost test origin even when the production site works.
      await expect(canvas).toHaveAttribute('data-cbv1-mapbox-public-token', /^(configured|missing)$/);
      const configured=(await canvas.getAttribute('data-cbv1-mapbox-public-token'))==='configured';
      await expect(canvas).toHaveAttribute('data-cbv1-contours',
        configured?'installed':'unavailable');
      // The former 89px legacy SiteHeader covered MapLibre controls. Require
      // a genuinely compact floating menu and disjoint controls at all widths.
      const floating=page.locator('.cbv1-floating-nav-root .site-header');
      await expect(floating).toBeVisible();
      await expect.poll(async()=>page.evaluate(()=>{
        const nav=document.querySelector('.cbv1-floating-nav-root .site-header')?.getBoundingClientRect();
        const controls=document.querySelector('.cbv1-stage .maplibregl-ctrl-top-right')?.getBoundingClientRect();
        if(!nav||!controls)return false;
        const intersectionX=Math.min(nav.right,controls.right)-Math.max(nav.left,controls.left);
        const intersectionY=Math.min(nav.bottom,controls.bottom)-Math.max(nav.top,controls.top);
        return nav.height<=65 && nav.left>=-2 && nav.right<=innerWidth+2 &&
          (innerWidth<=730 ? nav.width>=innerWidth-2 : nav.width<=230) &&
          (intersectionX<=1 || intersectionY<=1);
      }),{timeout:15000,message:'Il menu Esplora deve restare compatto e non coprire i comandi cartografici'}).toBe(true);
      await canvas.evaluate(el => el.setAttribute('data-camera-qa', 'preserved'));
      const first = page.locator('.cbv1-row').first();
      await expect(first).toBeVisible({ timeout: 30_000 });
      await first.hover();
      await expect(canvas).toHaveAttribute('data-camera-qa', 'preserved');
      await first.hover({ force: true });
      await expect(canvas).toHaveAttribute('data-camera-qa', 'preserved');

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(3);
      if (process.env.CB_CAPTURE_CBV1_CARTO === '1') {
        mkdirSync('build/cimabecco-v1', { recursive: true });
        await page.screenshot({path:`build/cimabecco-v1/rifugi-${width}-${test.info().project.name}.png`,fullPage:true});
        writeFileSync(`build/cimabecco-v1/tiles-${width}-${test.info().project.name}.json`,
          JSON.stringify({source:'Playwright browser',captured:tileReport.length,
            failed:tileReport.filter(x=>typeof x.status==='string'||x.status>=400),
            statuses:tileReport.reduce<Record<string,number>>((acc,x)=>{
              const key=x.host+' '+String(x.status);
              acc[key]=(acc[key]??0)+1;return acc;
            },{})},null,2));
      }
    });
  }

  test('home V1 con focus editoriale reale: 3D opzionale, preview e fallback coerente', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?design=cimabecco-v1');
    await expect(page.locator('.cbv1-home')).toBeVisible({ timeout: 30_000 });
    // The V1 dashboard must consume the VERIFIED dist projection produced after build.
    // Previously this test used Vite dev and silently accepted a missing JSON feed.
    const feed = await page.request.get('/data/home-editorial-v1.json');
    expect(feed.status(), 'V1 QA must serve generated dist home projection').toBe(200);
    const data = await feed.json() as {territories?:unknown[];policy?:string};
    expect(data.policy).toBe('published-source-only');
    expect(data.territories?.length).toBeGreaterThan(0);
    await expect(page.locator('.cbv1-home .featuredItem').first()).toBeVisible({timeout:30_000});
    await expect(page.locator('.editorialHero')).not.toContainText('La montagna,');
    const map = page.locator('.cbv1-home-map .cb-atlas-map-wrap[data-presentation="home"]');
    await expect(map).toBeVisible();
    const eligible = await map.getAttribute('data-dem-eligible');
    const activate3d = page.getByRole('button', { name: '3D', exact:true });
    await expect(activate3d).toBeVisible();
    if (eligible === 'false') await expect(activate3d).toBeDisabled();
    else await expect(activate3d).toBeEnabled();

    // Explicit 2D must remain available, including without Mapbox tiles.
    await page.getByRole('button', { name:'2D',exact:true }).click();
    await expect(page.getByRole('button', {name:'2D',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(map).toBeVisible();
    const items = page.locator('.cbv1-home .featuredItem');
    if (await items.count()) {
      const links = await items.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')||''));
      expect(links.every(link => link.startsWith('/') && !link.startsWith('//'))).toBe(true);
    }
    // La copertina reale, se presente nel feed, non deve sparire sul telefono.
    await page.setViewportSize({width:390,height:844});
    const documentedCover=page.locator('.cbv1-home-map .focusPhotoCard');
    if(await documentedCover.count()){
      await expect(documentedCover).toBeVisible();
      await expect(documentedCover).toHaveAttribute('href',new RegExp('^/'));
    }
    await expect(page.locator('.cbv1-home-map .cb-atlas-map-wrap')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(3);
    if (process.env.CB_CAPTURE_CBV1_CARTO === '1') {
      mkdirSync('build/cimabecco-v1', { recursive: true });
      await page.screenshot({path:`build/cimabecco-v1/home-390-${test.info().project.name}.png`,fullPage:true});
    }
  });

  test('dossier rifugio verificato: 3D solo se disponibile e ritorno al 2D', async ({page}) => {
    test.setTimeout(90_000);
    await page.setViewportSize({width:1440,height:900});
    await page.goto('/?design=cimabecco-v1#rifugi');
    const first = page.locator('.cbv1-row').first();
    await expect(first).toBeVisible({timeout:30_000});
    const href = await first.getAttribute('href');
    expect(href).toMatch(/^\/rifugi\/[^/]+\/$/);
    await page.goto(href!);
    const map = page.locator('.cb-atlas-map-wrap[data-presentation="detail"]');
    await expect(map).toBeVisible({timeout:30_000});
    const available = await map.getAttribute('data-dem-eligible');
    const cameraButton=map.getByRole('button',{name:'Passa alla vista 2D zenitale'});
    if (available === 'true') {
      await map.locator('.cb-map-layer-switches summary').click();
      await expect(cameraButton).toBeVisible();
      await cameraButton.click();
      await expect(map.getByRole('button',{name:'Attiva rilievo 3D'})).toBeVisible();
      await expect(map.locator('.cb-atlas-map')).toBeVisible();
    } else {
      await expect(cameraButton).toHaveCount(0);
    }
    const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(3);
  });

  test('URL storico mantiene V1 e il fallback cartografico', async ({page}) => {
    await page.goto('/?design=classic#rifugi');
    await expect(page.locator('html')).toHaveAttribute('data-cb-design','cimabecco-v1');
    await expect(page.locator('html')).not.toHaveClass(/cb-terra-forma/);
    await expect(page.locator('.cbv1-shell--index')).toBeVisible({timeout:40_000});
    await expect(page.locator('.cbv1-stage__media .cb-atlas-map-wrap')).toHaveAttribute('data-presentation','index');
  });
});
