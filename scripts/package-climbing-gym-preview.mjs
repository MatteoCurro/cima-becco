import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { verifyClimbingGyms } from './climbing_gyms_v1.mjs';

const out=process.argv[2]??'gym-preview';
const localData='data/atlas/climbing-gyms-v1.json';
const raw=readFileSync(join('dist',localData),'utf8');
const gyms=verifyClimbingGyms(JSON.parse(raw));
assert.equal(gyms.length,213);
function item(path,body) {
  const dst=join(out,path);
  mkdirSync(dirname(dst),{recursive:true});
  if(body===undefined)copyFileSync(join('dist',path),dst);
  else writeFileSync(dst,body);
}
const gymHtml = path => {
  const html=readFileSync(join('dist',path),'utf8');
  assert.match(html,/name="robots" content="noindex,follow"/);
  item(path,html.replace(/https:\/\/www\.cimabecco\.it(?=\/palestre\/)/g,''));
};
item('index.html','<!doctype html><html lang="it"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="0;url=/palestre/"><title>Anteprima Palestre Cima Becco</title><a href="/palestre/">Apri l’anteprima Palestre</a></html>');
item('robots.txt','User-agent: *\nDisallow: /\n');
item('favicon.svg');
item(localData,raw);
gymHtml('palestre/index.html');
for(const gym of gyms)gymHtml('palestre/'+gym.slug+'/index.html');
// Only gym runtime, entry CSS/JS and map workers; no unrelated route chunks,
// data, maps/tiles from other Atlante categories, source maps or env files.
const asset=/^(?:index|GymsPage|MapView|MiniMap|maplibre-gl-worker|renderThumb)-[\w-]+\.(?:js|css)$/;
const picked=readdirSync('dist/assets').filter(name=>asset.test(name));
for(const stem of ['index','GymsPage','maplibre-gl-worker'])assert.ok(picked.some(n=>n.startsWith(stem+'-')),stem);
const packaged=[localData];
for(const name of picked) {
  const path='assets/'+name;
  const text=readFileSync(join('dist',path),'utf8');
  assert.doesNotMatch(text,/\b(?:sb_secret_[\w-]+|gh[pousr]_[A-Za-z0-9_]{30,}|sk\.eyJ[\w.-]{20,}|pk\.eyJ[\w.-]{20,}|[a-z0-9]{20}\.supabase\.co|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})\b/i);
  assert.doesNotMatch(text,/sourceMappingURL=/);
  item(path);packaged.push(path);
}
console.log(JSON.stringify({gyms:gyms.length,points:gyms.filter(g=>g.position).length,openingHours:gyms.filter(g=>g.openingHours).length,assets:packaged},null,2));
