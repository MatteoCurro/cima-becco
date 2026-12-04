import { expect, test } from '@playwright/test';

const FIRST = 'foto-d288214e7e89859c.webp';
const NEXT = 'foto-d57f09b09a06aedf.webp';
const GYM = 'it-gym-0001';
test.skip(!process.env.CB_GYM_GALLERY_PREVIEW, 'Enable the isolated gallery API fixture.');

test('public gym gallery keeps approved captions, hides photos and shares one effective cover', async ({page}) => {
  const calls: unknown[] = [];
  let hidden = [FIRST];
  await page.route('**/rest/v1/rpc/cima_gym_gallery_public', async route => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status:204, headers: {
        'access-control-allow-origin':'*',
        'access-control-allow-methods':'POST, OPTIONS',
        'access-control-allow-headers':'apikey,authorization,content-type,x-client-info,accept-profile,content-profile',
      } });
      return;
    }
    calls.push(route.request().postDataJSON().p_atlas_id);
    await route.fulfill({ headers:{'access-control-allow-origin':'*'},
      json:[{ atlas_id: GYM, revision:'1', cover_id:NEXT, ordered_ids:[NEXT], hidden_ids:hidden }] });
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto('/palestre/');
  await page.getByLabel('Cerca palestra o città').fill('King Rock');
  const card = page.getByRole('link',{name:/King Rock/});
  await expect(card.locator('img')).toHaveAttribute('src', new RegExp(NEXT));
  await card.click();
  const cover = page.getByRole('figure',{name:'Foto di King Rock'});
  await expect(cover.locator('img')).toHaveAttribute('src',new RegExp(NEXT));
  await expect(cover).toContainText('Uso su Cima Becco autorizzato');
  await expect(page.locator('img[src*="'+FIRST+'"]')).toHaveCount(0);
  expect(calls.filter(x=>x===null)).toHaveLength(1);
  // A hard reload uses one direct request instead of the full album index.
  hidden = [FIRST,NEXT,'foto-08bc8875cd37afe9.webp','foto-7f77fd6d14af754e.webp','foto-971df85ad8c18249.webp'];
  await page.reload();
  await expect(page.getByRole('region',{name:'Mappa della palestra'})).toBeVisible();
  await expect(cover).toHaveCount(0);
  await expect(page.getByRole('img',{name:'Logo di King Rock'})).toBeVisible();
  expect(calls.at(-1)).toBe(GYM);
});
