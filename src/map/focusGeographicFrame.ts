/**
 * Focus V2 geographic extent. Not wired to Atlas V1, MapLibre or the home.
 * Coordinates are [longitude, latitude, …optional metadata]; the extent is unpadded.
 */
export type FocusCoordinate = readonly number[];
export type FocusLngLat = readonly [longitude: number, latitude: number];
export interface FocusGeographicInput {
  readonly points: readonly FocusCoordinate[];
  readonly lines: readonly { readonly coordinates: readonly FocusCoordinate[] }[];
  /** A known editorial anchor, used only when there are no points or lines. */
  readonly fallbackCenter?: FocusCoordinate | null;
}

type FrameCount = { readonly pointCount: number; readonly vertexCount: number };
export type FocusGeographicFrame =
  | (FrameCount & { readonly type: 'bounds'; readonly bounds: readonly [southwest: FocusLngLat, northeast: FocusLngLat] })
  | (FrameCount & { readonly type: 'point'; readonly center: FocusLngLat; readonly source: 'content' | 'anchor' })
  | { readonly type: 'unavailable'; readonly reason: 'invalid-point' | 'invalid-line' | 'empty' | 'wrapped-longitudes' };

/** Standard Web Mercator domain; never clamp or synthesize coordinates. */
const maxMercatorLatitude = 85.0511287798066;

function readPosition(raw: unknown): FocusLngLat | null {
  if (!Array.isArray(raw)) return null;
  const [lng, lat] = raw;
  if (typeof lng !== 'number' || typeof lat !== 'number' ||
      !Number.isFinite(lng) || !Number.isFinite(lat) ||
      Math.abs(lng) > 180 || Math.abs(lat) > maxMercatorLatitude) return null;
  // Normalize negative zero for stable geographic output.
  return [lng === 0 ? 0 : lng, lat === 0 ? 0 : lat];
}

export function focusGeographicFrame(input: FocusGeographicInput): FocusGeographicFrame {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  let vertexCount = 0;
  function include([lng, lat]: FocusLngLat) {
    west = Math.min(west, lng);
    south = Math.min(south, lat);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
  }
  for (const raw of input.points) {
    const point = readPosition(raw);
    if (!point) return {type:'unavailable',reason:'invalid-point'};
    include(point);
  }
  for (const line of input.lines) {
    if (!Array.isArray(line?.coordinates) || line.coordinates.length < 2)
      return {type:'unavailable',reason:'invalid-line'};
    for (const raw of line.coordinates) {
      const point = readPosition(raw);
      // Do not frame a partly decoded line as though the complete route fit.
      if (!point) return {type:'unavailable',reason:'invalid-line'};
      include(point);
      vertexCount++;
    }
  }

  const count = {pointCount:input.points.length, vertexCount};
  if (!Number.isFinite(west)) {
    const center = readPosition(input.fallbackCenter);
    return center ? {type:'point',center,source:'anchor',...count} : {type:'unavailable',reason:'empty'};
  }
  // Focus is regional. Defer longitude wrapping rather than making an almost global box.
  if (east - west > 180) return {type:'unavailable',reason:'wrapped-longitudes'};
  if (west === east && south === north) return {type:'point',center:[west,south],source:'content',...count};
  return {type:'bounds',bounds:[[west,south],[east,north]],...count};
}
