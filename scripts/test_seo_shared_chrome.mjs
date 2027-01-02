import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {SEO_BRAND_ASSET, SEO_BRAND_SVG, seoBrandMark, seoNavigationHref} from './seo_shared_chrome.mjs';
const SITE='https://www.cimabecco.it';
const original="<svg viewBox=\"0 0 120 120\" aria-hidden=\"true\"><rect width=\"120\" height=\"120\" rx=\"25\" fill=\"#143d2f\"/><path d=\"M18 18 Q18 54 42 57 L51 31 L68 55 Q96 50 99 19\" fill=\"none\" stroke=\"#ff2677\" stroke-width=\"13\" stroke-linecap=\"square\"/><path d=\"M30 66 L54 42 L78 62 L69 90 L39 90Z\" fill=\"#e4ffbe\"/><path d=\"M77 63 L108 73 L74 79Z\" fill=\"#ff2677\"/><circle cx=\"57\" cy=\"65\" r=\"3.7\" fill=\"#143d2f\"/></svg>";
const paths=['/route/osm-hiking-4189167/','/cime/achternock/','/bivacchi/margherita-bedin-osm-w-199054410/','/borghi/osm-n-1385127392/','/palestre/il-dado-boulder-feltre/','/comuni/san-vito-al-tagliamento/','/laghi/lago-di-landro/','/passi/passo-di-falzarego/','/alpinisti/costanzo-picco-q1136462/'];
test('content-addressed external mark reproduces exact original geometry, wrapper and accessibility',()=>{
 const oldDoc=new JSDOM(original).window.document;
 const nextDoc=new JSDOM(seoBrandMark('')).window.document;
 const old=oldDoc.querySelector('svg'),newMark=nextDoc.querySelector('svg');
 assert.equal(newMark.getAttribute('viewBox'),old.getAttribute('viewBox'));
 assert.equal(newMark.getAttribute('aria-hidden'),old.getAttribute('aria-hidden'));
 assert.equal(newMark.querySelector('use').getAttribute('href'),'/assets/'+SEO_BRAND_ASSET+'#m');
 const asset=new JSDOM(SEO_BRAND_SVG,{contentType:'image/svg+xml'}).window.document;
 const graphics=asset.querySelector('#m');
 assert(graphics);
 const normalize=element=>[element.localName,[...element.attributes].map(a=>[a.name,a.value]).sort(),[...element.children].map(normalize)];
 assert.deepEqual([...old.children].map(normalize),[...graphics.children].map(normalize));
 assert(seoBrandMark('').length<original.length-250);
 assert(seoBrandMark('/preview').includes('/preview/assets/'+SEO_BRAND_ASSET));
});
test('absolute and shortened navigation links resolve identically on every dossier and subpath; external/credits/metadata remain untouched',()=>{
 const hrefs=[SITE+'/',SITE+'/#map',SITE+'/catalogo/',SITE+'/alpinisti/',SITE+'/sci-alpinismo/',SITE+'/vie-alpinistiche/',SITE+'/itinerari/',SITE+'/#privacy',SITE+'/cime/achternock/?a=1&b=2#map',SITE+'/preview/lieu/'];
 for(const path of paths){
  const before=hrefs.map((href,i)=>'<a href="'+href+'">L'+i+'</a>').join('');
  const after=hrefs.map((href,i)=>'<a href="'+seoNavigationHref(SITE,href)+'">L'+i+'</a>').join('');
  const fixed='<a href="'+SITE+'/fonti-e-crediti/">Fonti e crediti</a><a href="https://www.openstreetmap.org/copyright">Attribution</a>';
  const head='<link rel="canonical" href="'+SITE+path+'"><meta property="og:url" content="'+SITE+path+'"><script type="application/ld+json">{"url":"'+SITE+path+'"}</script>';
  const docs=[before,after].map(body=>new JSDOM('<head>'+head+'</head><body>'+body+fixed+'</body>',{url:SITE+path}).window.document);
  const links=d=>[...d.querySelectorAll('a')].map(a=>[a.href,a.textContent]);
  assert.deepEqual(links(docs[0]),links(docs[1]));
  assert.equal(docs[0].head.innerHTML,docs[1].head.innerHTML);
 }
 for(const href of ['https://www.cimabecco.it.evil.example/a','https://other.example/a','//other.example/a','https://www.cimabecco.it//other.example/a','#map','/foo'])assert.equal(seoNavigationHref(SITE,href),href);
 assert.equal(seoNavigationHref(SITE+'/preview',SITE+'/preview/#map'),'/preview/#map');
});
