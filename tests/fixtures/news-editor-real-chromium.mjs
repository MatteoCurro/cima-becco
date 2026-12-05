import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,devices} from 'playwright';
const origin='http://127.0.0.1:5511';
const dir='news-editor-evidence';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch();
try{
 for(const width of [390,1440]){
  const context=await browser.newContext(width===390?{...devices['iPhone 13'],defaultBrowserType:'chromium',deviceScaleFactor:1}:{viewport:{width,height:900}});
  const page=await context.newPage();page.setDefaultTimeout(15000);
  const local=[],external=[],writes=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url()),method=r.request().method();
    if(url.origin!==origin){external.push(url.origin);return r.abort();}
    if(method!=='GET'){writes.push(method);return r.abort();}
    local.push(url.pathname);return r.continue();
  });
  const button=n=>page.getByRole('button',{name:n,exact:true});
  const editor=()=>page.getByRole('textbox',{name:'Testo della notizia',exact:true});
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
  const chunkPattern=/NewsBodyEditor-[^/]+\.js$/;
  assert.equal((await page.goto(origin)).status(),200);
  await page.getByText('Versione 1',{exact:true}).waitFor();await fit();
  assert.equal(local.some(s=>chunkPattern.test(s)),false,'reading must not load Tiptap');
  await button('Testo storico').click();
  assert.equal(await page.locator('article p').last().textContent(),'Apertura 18:00–22:00.\r\n\r\n *Testo già salvato*, <non un tag>.\r\n');
  assert.equal(await editor().count(),0);
  assert.equal(local.some(s=>chunkPattern.test(s)),false,'legacy must not load Tiptap');
  await button('Notizia formattata').click();
  await button('Modifica corpo della notizia').click();
  const field=editor();await field.waitFor();await fit();
  await page.screenshot({path:dir+'/editor-iniziale-'+width+'.png',fullPage:true});
  assert.equal(local.some(s=>chunkPattern.test(s)),true,'editor lazy JS chunk should load on click');
  const select=()=>field.evaluate(node=>{
    node.focus();const range=document.createRange();range.selectNodeContents(node.firstElementChild??node);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    return selection.toString();
  });
  assert.equal(await select(),'Mercoledì la palestra apre fino alle 22.');
  await page.keyboard.insertText('Apertura fino alle 22');
  assert.equal(await select(),'Apertura fino alle 22');
  await button('Grassetto').click();
  const bold=field.locator('strong');
  await bold.waitFor();assert.equal(await bold.textContent(),'Apertura fino alle 22');
  await button('Titolo').click();
  await field.locator('h2').waitFor();assert.equal(await field.locator('h2').textContent(),'Apertura fino alle 22');
  const href=page.getByRole('textbox',{name:'Indirizzo del link',exact:true});
  await href.fill('javascript:void(0)');
  assert.equal(await button('Applica link').isDisabled(),true);
  await href.fill('/palestre/');
  assert.equal(await select(),'Apertura fino alle 22');
  await button('Applica link').click();
  assert.equal(await field.locator('a').getAttribute('href'),'/palestre/');
  await page.screenshot({path:dir+'/editor-'+width+'.png',fullPage:true});
  await button('Salva nella prova').click();
  await page.getByText('Versione 2',{exact:true}).waitFor();
  assert.equal(await page.locator('article h2 strong').textContent(),'Apertura fino alle 22');
  assert.equal(await page.locator('article h2 a').getAttribute('href'),'/palestre/');
  await fit();
  await button('Modifica corpo della notizia').click();
  await editor().waitFor();
  assert.equal(await editor().locator('h2 strong').textContent(),'Apertura fino alle 22');
  assert.equal(await editor().locator('h2 a').getAttribute('href'),'/palestre/');
  await button('Torna senza salvare').click();
  await page.getByText('Versione 2',{exact:true}).waitFor();
  await page.screenshot({path:dir+'/notizia-'+width+'.png',fullPage:true});
  await button('Testo storico').click();
  assert.equal(await page.locator('article p').last().textContent(),'Apertura 18:00–22:00.\r\n\r\n *Testo già salvato*, <non un tag>.\r\n');
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(external,[]);
  console.log('PASS real Chromium '+width+': lazy Tiptap, visual format, valid/invalid links, save and reopen, legacy exact, no outbound or writes');
  await context.close();
 }
}finally{await browser.close();}
