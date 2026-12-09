/** Run against a fresh site build: node scripts/test_mangart_ferrata_alias_v1.mjs [dist] */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const old = 'osm-hiking-14214875';
const target = 'via-ferrata-italiana-mangart';
const read = (file) => readFileSync(join(dist, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));
const manifest = readJson('data/routes-manifest.json');
const list = readJson('data/routes.json');

assert.equal(Object.hasOwn(manifest.lookup, old), false, 'retired trail in manifest');
assert.equal((list.routes ?? list).some((route) => route.slug === old), false, 'retired trail in list');
for (const tile of manifest.tiles) {
  for (const file of tile.files) {
    assert.equal(readJson('data/' + file).routes.some((route) => route.slug === old), false, 'retired trail in ' + file);
  }
}
const from = read('route/' + old + '/index.html');
const to = read('ferrate/' + target + '/index.html');
assert.ok(from.includes('content="noindex,follow"'));
assert.ok(from.includes('content="0;url=../../ferrate/' + target + '/"'));
const canonical = to.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
assert.ok(canonical?.endsWith('/ferrate/' + target + '/'));
assert.ok(from.includes('<link rel="canonical" href="' + canonical + '">'));
assert.ok(to.includes('Via ferrata Italiana al Mangart'));
const sitemaps = readdirSync(dist, { recursive: true }).filter((file) => /(?:^|\/)sitemap[^/]*\.xml$|^sitemaps\/.*\.xml$/.test(file));
assert.ok(sitemaps.length > 1, 'sitemap shards missing');
assert.ok(sitemaps.some((file) => read(file).includes('<loc>' + canonical + '</loc>')), 'canonical ferrata missing from sitemap');
assert.ok(sitemaps.every((file) => !read(file).includes('/route/' + old + '/')), 'alias indexed');
console.log('Mangart: classifica, indice, alias e sitemap verificati');
