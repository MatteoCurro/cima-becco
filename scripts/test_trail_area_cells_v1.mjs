import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLegacyTrailCellIndex, findTrailCandidateRefs, searchEnvelopeCells } from './trail_area_cells_v1.mjs';

const file = 'routes-tiles/it_46_12_000.json';
const bounds = { west: 11.83, south: 46.01, east: 11.90, north: 46.09 };
const build = (routes) => buildLegacyTrailCellIndex([{ file, routes }]);

test('retrieves a through-trail stored in a different one-degree shard without interior vertices', () => {
  const index = build([{ slug: 'cross', coordinates: [[11.7, 46.05], [12.4, 46.05]] }]);
  assert.deepEqual([...findTrailCandidateRefs(index, bounds).get(file)], ['cross']);
});

test('does not bridge separate parts, including when a legacy flattened path is present', () => {
  const index = build([{ slug: 'gap', segments: [[[11.3, 46.05], [11.4, 46.05]], [[12.2, 46.05], [12.3, 46.05]]],
    coordinates: [[11.4, 46.05], [12.2, 46.05]] }]);
  assert.equal(findTrailCandidateRefs(index, bounds).size, 0);
});

test('deduplicates multiple cell hits and excludes unresolved geometries', () => {
  const index = build([
    { slug: 'multi', coordinates: [[11.74, 46.05], [11.89, 46.05], [12.01, 46.05]] },
    { slug: 'missing', coordinates: [[11.8, 46.05], null, [11.9, 46.05]] },
  ]);
  assert.deepEqual([...findTrailCandidateRefs(index, { ...bounds, west: 11.7, east: 12.02 }).get(file)], ['multi']);
  assert.equal(index.total, 2);
  assert.equal(index.missing, 1);
});

test('bounds are limited to local search and not silently clamped to loaded tiles', () => {
  assert.throws(() => searchEnvelopeCells({ ...bounds, east: 14 }), RangeError);
  assert.equal(findTrailCandidateRefs(build([]), bounds).size, 0);
});
