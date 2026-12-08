// Compare the same app at two local origins, one with the index thumbnail flag and assets.
// Measure cold media response bodies before scrolling, not LCP or production throughput.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const origins=(process.env.CB_GYM_QA_ORIGINS||'').split(',');
assert.equal(origins.length,2);
for(const origin of origins)assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const media=path=>/^\/media\/(?:gyms|gyms-thumbs)\//.test(path);
const manifestPath='/data/atlas/gym-index-thumbs-v1.json';
const browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});

async function measure(origin) {
  const pageSize={width:390,height:844};
  const context=await browser.newContext({viewport:pageSize,isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block'});
  const api='http://fixture.localhost:5412';
  await context.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.origin===origin&&r.request().method()==='GET')return r.continue();
    if(url.origin!==api)return r.abort();
    return r.fulfill({status:200,headers:{'access-control-allow-origin':'*',
      'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'},json:[]});
  });
  const page=await context.newPage();
  const responsePromises=[];
  const downloadFailures=[];
  page.on('response',resp=>{
    const url=new URL(resp.url());
    if(url.origin!==origin||(!media(url.pathname)&&url.pathname!==manifestPath))return;
    responsePromises.push(resp.body().then(body=>({path:url.pathname,bytes:body.length,status:resp.status()}))
      .catch(()=>({path:url.pathname,bytes:0,status:resp.status()})));
  });
  page.on('requestfailed',req=>{
    const p=new URL(req.url()).pathname;
    if(media(p)||p===manifestPath)downloadFailures.push(p);
  });
  try {
    await page.goto(origin+'/palestre/',{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'PALESTRE.',exact:true}).waitFor();
    await page.waitForFunction(()=>[...document.images].some(img=>img.complete&&img.naturalWidth>0&&
      /^\/media\/(?:gyms|gyms-thumbs)\//.test(new URL(img.currentSrc).pathname)),null,{timeout:15000});
    // Wait for a quiet image-request window, not for unrelated map/fonts/scripts.
    let stable=0,prev=-1;
    for(let i=0;i<32&&stable<4;i++){
      await new Promise(resolve=>setTimeout(resolve,150));
      stable=responsePromises.length===prev?stable+1:0;prev=responsePromises.length;
    }
    const responses=await Promise.all(responsePromises);
    const images=responses.filter(r=>media(r.path));
    const manifests=responses.filter(r=>r.path===manifestPath);
    assert.deepEqual(downloadFailures,[]);
    assert(images.length>0&&images.every(r=>r.status===200&&r.bytes>0));
    assert(manifests.length<=1&&manifests.every(r=>r.status===200&&r.bytes>0));
    assert.equal(new Set(images.map(x=>x.path)).size,images.length,'duplicate image requests');
    const aboveFold=await page.evaluate(()=>{
      if(scrollY!==0)throw Error('Unexpected scroll');
      return [...document.images].map(img=>{
        if(!img.currentSrc)return null;
        const path=new URL(img.currentSrc).pathname;
        if(!/^\/media\/(?:gyms|gyms-thumbs)\//.test(path))return null;
        const r=img.getBoundingClientRect();
        return r.height>0&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0?path:null;
      }).filter(Boolean).sort();
    });
    const requestedAbove=images.filter(i=>aboveFold.includes(i.path));
    const distinctAbove=new Set(aboveFold);
    assert.equal(requestedAbove.length,distinctAbove.size,'visible photo not measured');
    return {viewport:pageSize,requested:images.map(x=>x.path).sort(),aboveFold,
      imagesBytes:images.reduce((s,x)=>s+x.bytes,0),aboveFoldBytes:requestedAbove.reduce((s,x)=>s+x.bytes,0),
      manifestBytes:manifests.reduce((s,x)=>s+x.bytes,0)};
  } finally {await context.close();}
}

try {
  const off=await measure(origins[0]);const on=await measure(origins[1]);
  assert(off.manifestBytes===0&&on.manifestBytes>0);
  assert(on.requested.some(p=>p.startsWith('/media/gyms-thumbs/')));
  const response=await fetch(origins[1]+manifestPath);
  assert.equal(response.status,200);
  const payload=await response.json();
  const substitute=new Map(Object.entries(payload.entries)
    .map(([original,thumb])=>[thumb,original]));
  const restore=rows=>rows.map(path=>substitute.get(path)??path).sort();
  assert.deepEqual(restore(on.requested),off.requested,'different photo sets in the lazy-load windows');
  assert.deepEqual(restore(on.aboveFold),off.aboveFold,'different photo sets above the fold');
  const results={off,on,photosSaved:off.imagesBytes-on.imagesBytes,
    rawNetworkSaved:off.imagesBytes-on.imagesBytes-on.manifestBytes,
    scope:'cold, same catalog and empty moderation fixture, no scroll, image+manifest response bodies only'};
  console.log(JSON.stringify(results,null,2));
}finally{await browser.close();}
