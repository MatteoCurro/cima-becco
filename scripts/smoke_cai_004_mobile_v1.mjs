import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
const local='http://127.0.0.1:39989';
const browser=await chromium.launch({executablePath:process.env.CAI_CHROMIUM_PATH||undefined,args:['--disable-dev-shm-usage']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
 const loads=[];
 page.on('response', r=>{if(r.url().includes('/data/routes-tiles/'))loads.push(r.status())});
 await page.route('**/*',r=>r.request().url().startsWith(local)?r.continue():r.abort());
 for(const [id,title,n] of [[9857015,'Piazzale Magnola',247],[14753221,'Ruderi Su Cunventu',99]]) {
  const canon=await page.goto(local+'/route/osm-hiking-'+id+'/');
  assert.equal(canon.status(),200);
  const html=await canon.text();
  assert(html.includes('#route/osm-hiking-'+id));
  // The permalink boots the interactive dossier directly on this viewport.
  await page.getByRole('heading',{name:new RegExp(title)}).first().waitFor({timeout:15000});
  const [gpx]=await Promise.all([page.waitForEvent('download',{timeout:8000}),page.getByRole('button',{name:'Download GPX',exact:true}).first().click()]);
  const xml=await fs.readFile(await gpx.path(),'utf8');
  assert.equal((xml.match(/<trkpt /g)||[]).length,n);
  assert(!xml.includes('<ele>'));
  console.log(JSON.stringify({id,source:'390px browser, local, no external map tiles',n,filename:gpx.suggestedFilename()}));
 }
 assert(loads.includes(200));
} finally {await browser.close()}
