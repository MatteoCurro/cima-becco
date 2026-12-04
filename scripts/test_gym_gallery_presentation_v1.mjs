import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gymPhotoId, selectGymMedia, selectPresentedGymPhotos } from '../src/lib/gymMedia.mjs';
const catalog = JSON.parse(readFileSync(new URL('../public/data/atlas/climbing-gyms-v1.json',import.meta.url)));
const gym = catalog.gyms.find(g => g.slug === 'king-rock-verona');
const base = selectGymMedia(gym.media, gym.slug, 'photo');
const ids = base.map(i => gymPhotoId(i,gym.slug));

test('cover, order, hide and new imports preserve the source objects and all credits', () => {
  const snapshot = structuredClone(gym.media);
  const output = selectPresentedGymPhotos(gym.media, gym.slug, {
    cover_id:ids[3], ordered_ids:[ids[2],ids[1],ids[0],'former-name.webp'], hidden_ids:[ids[0]],
  });
  assert.deepEqual(output,[base[3],base[2],base[1],base[4]]);
  assert.notEqual(output[0].kind,'logo');
  assert.equal(output[2].author, base[1].author);
  assert.deepEqual(gym.media,snapshot);
});
test('stale or hidden cover falls back to next displayed photo, no logo promotion if empty', () => {
  assert.deepEqual(selectPresentedGymPhotos(gym.media,gym.slug),base);
  assert.deepEqual(selectPresentedGymPhotos(gym.media,gym.slug,{cover_id:ids[0],hidden_ids:[ids[0]],ordered_ids:[]}),base.slice(1));
  assert.deepEqual(selectPresentedGymPhotos(gym.media,gym.slug,{cover_id:'logo.webp',hidden_ids:ids,ordered_ids:[]}),[]);
});
test('approved descriptive asset names work but URLs, logos and other venues are not addressable', () => {
  const salewa = catalog.gyms.find(g => g.slug === 'salewa-cube-bolzano-sud');
  assert.equal(gymPhotoId(salewa.media.find(i=>i.kind==='photo'),salewa.slug),'parete-archivio-2012-01.webp');
  assert.equal(gymPhotoId(base[0],salewa.slug),null);
  assert.equal(gymPhotoId({...base[0],url:'https://example.test/photo.webp'},gym.slug),null);
  assert.equal(gymPhotoId(gym.media.find(i=>i.kind==='logo'),gym.slug),null);
});
