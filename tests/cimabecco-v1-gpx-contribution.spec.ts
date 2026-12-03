import { expect,test } from '@playwright/test';

const gpx = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Test GPX sentiero</name><trkseg>
<trkpt lon="11.91" lat="46.49"><ele>1210</ele><time>2026-07-14T08:01:00Z</time></trkpt>
<trkpt lon="11.914" lat="46.494"><ele>1245</ele><time>2026-07-14T08:11:00Z</time></trkpt>
<trkpt lon="11.918" lat="46.499"><ele>1300</ele><time>2026-07-14T08:21:00Z</time></trkpt>
</trkseg></trk></gpx>`;

test('GPX preview works without an account and never submits automatically', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  const writes:string[]=[];
  page.on('request',req=>{if(/cima_gpx_submit|\/storage\/v1\/object/.test(req.url()))writes.push(req.url());});
  await page.goto('/#import');
  await page.locator('.gpx-import input[type=file]').setInputFiles({name:'sentiero.gpx',mimeType:'application/gpx+xml',buffer:Buffer.from(gpx)});
  const panel=page.getByRole('region',{name:'Traccia importata: Test GPX sentiero'});
  await expect(panel.getByRole('heading',{name:'Test GPX sentiero'})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Download GPX'})).toBeVisible();
  await expect(panel.getByText('Distanza',{exact:true})).toBeVisible();
  await expect(panel.getByText('2026-07-14',{exact:false})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'Proponi alla redazione'})).toBeVisible();
  await panel.getByRole('button',{name:'Proponi alla redazione'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText(/Proposta ricevuta/)).toHaveCount(0);
  expect(writes).toEqual([]);
});
