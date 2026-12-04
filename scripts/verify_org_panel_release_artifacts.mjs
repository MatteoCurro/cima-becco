import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const digest = value => createHash('sha256').update(value).digest('hex');
const admin = 'amministrazione/index.html';
const [mode, first, second, third] = process.argv.slice(2);
if (mode === 'snapshot' && first && second && !third) {
  const root = resolve(first);
  const knownGym = 'palestre/king-rock-verona/index.html';
  const manifest = {html: {}, xml: {}, markers: {}};
  for (const entry of (await readdir(root, {recursive:true,withFileTypes:true})).filter(entry=>entry.isFile())) {
    const file = join(entry.parentPath, entry.name);
    const path = relative(root,file);
    if (path.endsWith('.html')) {
      const html = await readFile(file,'utf8');
      // Ignore linked bundle filenames, not images, canonical URLs, body or social metadata.
      manifest.html[path] = digest(html.replace(/(?<=["'])\/assets\/[\w.-]+\.(?:js|css)(?=["'])/g,'/assets/entry'));
      if (path===admin) manifest.markers.adminNoIndex=html.includes('name="robots" content="noindex,nofollow"');
      if (path===knownGym) manifest.markers.gymPhoto=/<meta property="og:image" content="[^"]+\/media\/gyms\/king-rock-verona\//.test(html)
        && html.includes('Galleria fotografica') && html.includes('Uso su Cima Becco autorizzato');
    } else if (entry.name.startsWith('sitemap')&&entry.name.endsWith('.xml')) {
      const xml = await readFile(file,'utf8');
      manifest.xml[path] = digest(xml);
      assert(!xml.includes('/amministrazione/'),'Private panel must not be in sitemap: '+path);
    }
  }
  assert(Object.keys(manifest.html).length>1000,'Build must contain public prerender output');
  assert(Object.keys(manifest.xml).length>0,'Missing sitemap output');
  await writeFile(second,JSON.stringify(manifest));
} else if (mode==='compare'&&first&&second&&third) {
  const [base,off,on]=await Promise.all([first,second,third].map(async p=>JSON.parse(await readFile(p,'utf8'))));
  assert.deepEqual(off,base,'Flag OFF must fully preserve normalized pre-render HTML and sitemap');
  assert(!Object.hasOwn(off.html,admin),'Flag OFF must not generate the admin shell');
  assert.equal(off.markers.gymPhoto,true,'Flag OFF must preserve the OG/photogallery and credit');
  assert.equal(on.markers.adminNoIndex,true,'Flag ON administrative shell must be noindex,nofollow');
  assert.equal(on.markers.gymPhoto,false,'Flag ON must not embed a gym photo in social metadata or static gallery');
  assert.deepEqual(on.xml,base.xml,'The panel cannot change public sitemap');
  assert.deepEqual(Object.keys(on.html).filter(path=>!Object.hasOwn(base.html,path)).sort(),[admin]);
  assert.deepEqual(Object.keys(base.html).filter(path=>!Object.hasOwn(on.html,path)),[]);
  const changes=Object.keys(base.html).filter(path=>base.html[path]!==on.html[path]);
  assert(changes.length>0&&changes.every(path=>/^palestre\/[a-z\d][a-z\d-]*\/index\.html$/.test(path)),
    'Flag ON static source changes are limited to gym dossiers');
  console.log('PASS dark HTML:',Object.keys(base.html).length,'sitemap XML:',Object.keys(base.xml).length,
    'ON gym dossiers changed:',changes.length,'+ private admin shell');
} else {
  throw new Error('Usage: snapshot <dist> <manifest> | compare <main.json> <off.json> <on.json>');
}
