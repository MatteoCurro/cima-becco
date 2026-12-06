// Offline, reversible candidate artifact. Does not change Pages deploy or the public directory by default.
import { readFileSync } from 'node:fs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { buildLegacyTrailCellIndex, TRAIL_CELL_DEGREES } from './trail_area_cells_v1.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output || resolve(input)===resolve(output)) {
  throw new Error('usage: node scripts/stage_trail_search_index_v1.mjs <routes-data-dir> <new-empty-output-dir>');
}
const read = async (path) => JSON.parse(await readFile(path,'utf8'));
const manifest = await read(join(input,'routes-manifest.json'));
const files = [...new Set(manifest.tiles.flatMap(t => t.files))].sort();
if (files.some(file => !/^routes-tiles\/[a-z0-9_]+\.json$/.test(file))) throw new Error('invalid shard path');
const index = buildLegacyTrailCellIndex((function * () {
  for (const file of files) {
    const x = JSON.parse(readFileSync(join(input,file),'utf8'));
    if (!Array.isArray(x.routes)) throw new Error('missing routes in '+file);
    yield {file,routes:x.routes};
  }
})());
if (index.total !== manifest.routeCount) throw new Error('incomplete archive: '+index.total);
const groups = new Map(), fileIds = new Map(files.map((file,i)=>[file,i]));
for (const [key, refs] of index.cells) {
  const [x,y] = key.split(':').map(Number);
  const zone = `${Math.floor(x/8)}_${Math.floor(y/8)}`;
  if (!groups.has(zone)) groups.set(zone, {});
  groups.get(zone)[key] = [...refs].sort(([a],[b])=>a.localeCompare(b))
    .map(([file, slugs])=>[fileIds.get(file),[...slugs].sort()]);
}
const coverage = manifest.tiles.map(t => [t.id,t.count]).sort(([a],[b])=>a.localeCompare(b));
const out = resolve(output);
await mkdir(out); // exclusive: never overwrite an old or public artifact
const zones = [];
for (const [zone, cells] of [...groups].sort(([a],[b])=>a.localeCompare(b))) {
  const content = JSON.stringify(Object.fromEntries(Object.entries(cells).sort(([a],[b])=>a.localeCompare(b))));
  const sha256 = createHash('sha256').update(content).digest('hex');
  const file = `zone-${zone}-${sha256.slice(0,12)}.json`;
  await writeFile(join(out,file),content,{flag:'wx'});
  zones.push({zone,file,sha256});
}
await writeFile(join(out,'manifest.json'),JSON.stringify({
  version:1,
  cellDegrees:TRAIL_CELL_DEGREES,
  dataSet:'legacy-route-candidates-not-coverage-certification',
  sourceGeneratedAt:manifest.generatedAt,
  sourceRecordCount:index.total,geometries:index.geometries,missing:index.missing,
  files,zones,coverage,
}),{flag:'wx'});
console.log(JSON.stringify({sourceRecordCount:index.total,missing:index.missing,zones:zones.length}));
