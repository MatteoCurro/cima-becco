// Cell memberships are only candidate retrieval, never a topology or access claim.
export const TRAIL_CELL_DEGREES = 0.125;

function coordinate(value) {
  return Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1]) &&
    Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
}

function cover(west, south, east, north, add) {
  for (let x = Math.floor(west / TRAIL_CELL_DEGREES); x <= Math.floor(east / TRAIL_CELL_DEGREES); x++) {
    for (let y = Math.floor(south / TRAIL_CELL_DEGREES); y <= Math.floor(north / TRAIL_CELL_DEGREES); y++) {
      add(`${x}:${y}`);
    }
  }
}

/** Linear parts only; don't join gaps. Cell overlap is conservative; matcher tests the actual line. */
export function trailCandidateCells(parts) {
  const cells = new Set();
  for (const part of parts) {
    for (let i = 1; i < part.length; i++) {
      const a = part[i - 1], b = part[i];
      if (!coordinate(a) || !coordinate(b)) continue;
      // This index is for Italy and neighbouring Alps, not wrapped world geometry.
      if (Math.abs(a[0] - b[0]) > 180) throw new RangeError('Unexpected wrapped segment');
      cover(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]),
        (key) => cells.add(key));
    }
  }
  return cells;
}

export function searchEnvelopeCells(bounds) {
  const { west, south, east, north } = bounds;
  if (!coordinate([west, south]) || !coordinate([east, north]) || west > east || south > north ||
      east - west > 1 || north - south > 1) throw new RangeError('Invalid local trail search envelope');
  const cells = new Set();
  cover(west, south, east, north, (key) => cells.add(key));
  return cells;
}

export function buildLegacyTrailCellIndex(shards) {
  const cells = new Map();
  let total = 0, geometries = 0, missing = 0;
  for (const { file, routes } of shards) {
    if (!/^routes-tiles\/[a-z0-9_]+\.json$/.test(file)) throw new TypeError('Invalid route shard path');
    for (const route of routes) {
      total++;
      const parts = Array.isArray(route.segments) ? route.segments :
        Array.isArray(route.coordinates) ? [route.coordinates] : [];
      if (typeof route.slug !== 'string' || !route.slug || !parts.every(Array.isArray)) {
        missing++;
        continue;
      }
      const memberships = trailCandidateCells(parts);
      if (!memberships.size) { missing++; continue; }
      geometries++;
      for (const key of memberships) {
        if (!cells.has(key)) cells.set(key, new Map());
        const refs = cells.get(key);
        if (!refs.has(file)) refs.set(file, new Set());
        refs.get(file).add(route.slug);
      }
    }
  }
  return { cells, total, geometries, missing };
}

/** Return deduplicated route IDs grouped by immutable shard paths; no viewport limits. */
export function findTrailCandidateRefs(index, bounds) {
  const results = new Map();
  for (const cell of searchEnvelopeCells(bounds)) {
    for (const [file, slugs] of index.cells.get(cell) ?? []) {
      if (!results.has(file)) results.set(file, new Set());
      for (const slug of slugs) results.get(file).add(slug);
    }
  }
  return results;
}
