// Reconcile the small published search sample with the final CAI overlay.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trailCandidateCells, TRAIL_CELL_DEGREES } from './trail_area_cells_v1.mjs';
import { localParts } from './trail_area_local_geometry_v1.mjs';

export function includeCaiOverlayInTrailPilot(root) {
  const pilot = join(root, 'trail-search-pilot-v1');
  const pilotManifest = join(pilot, 'manifest.json');
  if (!existsSync(pilotManifest)) return { candidates: 0, intersecting: 0, added: 0, changedCells: 0 };
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const manifest = read(pilotManifest);
  const scope = manifest.cells;
  if (manifest.version !== 1 || manifest.degrees !== TRAIL_CELL_DEGREES ||
      !scope || typeof scope !== 'object' || Array.isArray(scope)) throw new Error('Invalid trail area sample');
  const finalCatalog = read(join(root, 'routes-manifest.json'));
  const expected = new Set(read(join(root, 'cai-new-trails-v1.json')).map(({ slug }) => slug));
  const files = new Set(finalCatalog.tiles.flatMap(({ files }) => files).filter(f => /^routes-tiles\/it_\d+_\d+_9\d{2}\.json$/.test(f)));
  const seen = new Set(), intersecting = new Set(), additions = new Map();
  for (const file of files) {
    for (const route of read(join(root, file)).routes) {
      if (!expected.has(route.slug)) continue;
      if (seen.has(route.slug) || !finalCatalog.lookup[route.slug] || route.activity !== 'hike' ||
          !/^osm-hiking-\d+$/.test(route.slug) || typeof route.name !== 'string' ||
          !Array.isArray(route.coordinates)) throw new Error('Inconsistent CAI route ' + route.slug);
      seen.add(route.slug);
      const parts = route.segments ?? [route.coordinates];
      for (const key of trailCandidateCells(parts)) {
        if (!Object.hasOwn(scope, key)) continue; // This is still a pilot, not national coverage.
        const [x,y] = key.split(':').map(Number);
        const geometry = localParts(route,x,y);
        if (!geometry.length) continue;
        intersecting.add(route.slug);
        if (!additions.has(key)) additions.set(key,[]);
        // Across cells keep the ID stable; the search client deduplicates by ID.
        additions.get(key).push(['cai:'+route.slug,route.slug,route.name.slice(0,160),'trail',geometry]);
      }
    }
  }
  if (seen.size !== expected.size) throw new Error('Incomplete CAI search overlay');
  const updated = {...scope};
  let changedCells = 0, added = 0;
  for (const [key,newRows] of additions) {
    const old = scope[key];
    if (old !== null && (typeof old !== 'string' || !new RegExp('^cell-'+key.replace(':','_')+'-[a-f0-9]{12}\\.json$').test(old))) throw new Error('Invalid trail area cell');
    const before = old ? read(join(pilot,old)) : [];
    const slugs = new Set(before.map(row => row[1]));
    const more = newRows.filter(row => !slugs.has(row[1]));
    if (!more.length) continue;
    const bytes = JSON.stringify([...before,...more])+'\n';
    const sha = createHash('sha256').update(bytes).digest('hex').slice(0,12);
    const file = 'cell-'+key.replace(':','_')+'-'+sha+'.json';
    writeFileSync(join(pilot,file),bytes);
    if (old && old !== file) rmSync(join(pilot,old));
    updated[key] = file;
    added += more.length;
    changedCells++;
  }
  if (changedCells) writeFileSync(pilotManifest,JSON.stringify({...manifest,cells:updated})+'\n');
  return { candidates: seen.size, intersecting: intersecting.size, added, changedCells };
}
