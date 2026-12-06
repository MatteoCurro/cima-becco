import type { RoutePoint } from '../types';

/**
 * GPX parsing via the browser's own DOMParser — no dependency needed.
 *
 * Files dropped into the app are parsed here, in the tab, and never uploaded
 * anywhere. That is a deliberate property worth preserving: someone can analyse
 * a training route without handing their GPS history to a server.
 */

export interface ParsedGpx {
  name: string | null;
  /** Track points in file order. Elevation is whatever the file claimed. */
  points: RoutePoint[];
  /** Named waypoints, if the file carries any. */
  waypoints: { name: string | null; lng: number; lat: number }[];
  /** Timestamp of the first point, when present. */
  startedAt: string | null;
  /** Epoch ms per point (aligned with `points`), null where the file has no time. */
  times: (number | null)[];
  /** Contiguous ranges, never crossing another track, segment, or invalid point. */
  /** Real elevation, or null when absent; the existing points tuple retains its display fallback. */
  elevations?: (number | null)[];
  /** Original track/route point counts, for local import-quality guidance only. */
  sourceQuality?: { invalidTrackPoints: number; totalTrackPoints: number };
  segments: { startIndex: number; endIndexExclusive: number; trackIndex: number; isRecorded?: boolean }[];
}

export class GpxParseError extends Error {}

/** Time with a stated zone only; don't interpret an offset-free value as browser-local time. */
export function parseGpxInstant(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, yr, mo, day, hr, min, sec, fraction, zone] = match;
  const local = new Date(0);
  local.setUTCFullYear(Number(yr), Number(mo) - 1, Number(day));
  local.setUTCHours(Number(hr), Number(min), Number(sec), Number((fraction ?? '').padEnd(3, '0').slice(0, 3)));
  if (local.getUTCFullYear() !== Number(yr) || local.getUTCMonth() !== Number(mo) - 1 ||
      local.getUTCDate() !== Number(day) || local.getUTCHours() !== Number(hr) ||
      local.getUTCMinutes() !== Number(min) || local.getUTCSeconds() !== Number(sec)) return null;
  if (zone === 'Z') return local.getTime();
  const hours = Number(zone.slice(1, 3)), minutes = Number(zone.slice(4, 6));
  if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0) || zone === '-00:00') return null;
  return local.getTime() - (zone[0] === '+' ? 1 : -1) * (hours * 60 + minutes) * 60_000;
}

// The local viewer keeps its existing 60 MB limit. Submission has its own smaller budget.
export const MAX_GPX_TEXT_LENGTH = 60_000_000;
const MAX_POINTS = 100_000;

export function parseGpx(xml: string): ParsedGpx {
  if (xml.length > MAX_GPX_TEXT_LENGTH) throw new GpxParseError('GPX troppo grande.');
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) throw new GpxParseError('Dichiarazioni XML non consentite nel GPX.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new GpxParseError('That file is not valid XML.');
  const root = doc.documentElement;
  const ns = root.namespaceURI;
  if (root.localName !== 'gpx' ||
      (ns !== null && ns !== 'http://www.topografix.com/GPX/1/1' && ns !== 'http://www.topografix.com/GPX/1/0'))
    throw new GpxParseError('That file has no <gpx> root — is it really a GPX?');
  const children = (parent: Element | undefined, name: string) =>
    Array.from(parent?.children ?? []).filter(e => e.localName === name && e.namespaceURI === ns);
  const read = (parent: Element | undefined, name: string) => children(parent, name)[0]?.textContent?.trim() || null;
  const point = (node: Element): [number, number, number | null] | null => {
    const rawLat = node.getAttribute('lat')?.trim(), rawLng = node.getAttribute('lon')?.trim();
    if (!rawLat || !rawLng || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(rawLat) || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(rawLng)) return null;
    const lat = Number(rawLat), lng = Number(rawLng);
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
    const rawEle = read(node, 'ele');
    const ele = rawEle == null ? NaN : Number(rawEle);
    return [lng, lat, Number.isFinite(ele) ? ele : null];
  };

  const points: RoutePoint[] = [], times: (number | null)[] = [], segments: ParsedGpx['segments'] = [];
  const elevations: (number | null)[] = [];
  let visited = 0, invalidTrackPoints = 0;
  function collect(nodes: Element[], trackIndex: number, recordedTrack: boolean) {
    let startIndex = points.length;
    const close = () => {
      if (points.length > startIndex) segments.push({ startIndex, endIndexExclusive: points.length, trackIndex, isRecorded: recordedTrack });
      startIndex = points.length;
    };
    for (const node of nodes) {
      if (++visited > MAX_POINTS) throw new GpxParseError('Troppi punti nel GPX.');
      const parsed = point(node);
      if (!parsed) { invalidTrackPoints++; close(); continue; }
      const [lng, lat, elevation] = parsed;
      points.push([lng, lat, elevation ?? 0]);
      elevations.push(elevation);
      times.push(parseGpxInstant(read(node, 'time') ?? ''));
    }
    close();
  }
  const tracks = children(root, 'trk'), routes = children(root, 'rte');
  tracks.forEach((track, i) => children(track, 'trkseg').forEach(segment => collect(children(segment, 'trkpt'), i, true)));
  if (points.length === 0) routes.forEach((route, i) => collect(children(route, 'rtept'), i, false));
  if (points.length === 0) throw new GpxParseError('No track or route points found in that GPX.');

  const sourceQuality = { invalidTrackPoints, totalTrackPoints: visited };
  const waypoints = children(root, 'wpt').flatMap(node => {
    if (++visited > MAX_POINTS) throw new GpxParseError('Troppi punti nel GPX.');
    const parsed = point(node);
    return parsed ? [{ name: read(node, 'name'), lng: parsed[0], lat: parsed[1] }] : [];
  });
  const metadata = children(root, 'metadata')[0];
  const name = read(tracks[0], 'name') ?? read(metadata, 'name') ?? read(routes[0], 'name') ?? read(root, 'name');
  const firstTime = times.find((t): t is number => t != null) ?? parseGpxInstant(read(metadata, 'time') ?? '');
  const startedAt = firstTime == null ? null : new Date(firstTime).toISOString();
  return { name, points, waypoints, startedAt, times, segments, elevations, sourceQuality };
}

/**
 * Douglas–Peucker simplification, so a 20,000-point watch export does not
 * become 20,000 points of committed JSON. Tolerance is in degrees; 1e-5 is
 * roughly a metre at the equator.
 */
export function simplify(points: RoutePoint[], tolerance = 1e-5): RoutePoint[] {
  if (points.length <= 2) return points;

  const sqTol = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];

  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxSqDist = 0;
    let index = 0;

    for (let i = first + 1; i < last; i++) {
      const sqDist = sqSegmentDistance(points[i], points[first], points[last]);
      if (sqDist > maxSqDist) {
        index = i;
        maxSqDist = sqDist;
      }
    }

    if (maxSqDist > sqTol) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  return points.filter((_, i) => keep[i]);
}

function sqSegmentDistance(p: RoutePoint, a: RoutePoint, b: RoutePoint): number {
  let x = a[0];
  let y = a[1];
  let dx = b[0] - x;
  let dy = b[1] - y;

  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }

  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

/** Serialise points back out as a GPX route, for the session builder. */
export function toGpx(
  name: string,
  points: RoutePoint[],
  waypoints: ParsedGpx['waypoints'] = [],
  includeElevation = true,
  /** Epoch ms per point, aligned with `points`; adds <time> where present. */
  times: (number | null)[] = [],
): string {
  const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const wpts = waypoints
    .map(
      (w) =>
        `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}">${
          w.name ? `<name>${esc(w.name)}</name>` : ''
        }</wpt>`,
    )
    .join('\n');
  const trkpts = points
    .map(([lng, lat, ele], i) => {
      const time = times[i];
      return `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${
        includeElevation ? `<ele>${ele.toFixed(1)}</ele>` : ''
      }${time ? `<time>${new Date(time).toISOString()}</time>` : ''}</trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Cima Becco" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
${wpts}
  <trk>
    <name>${esc(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}
