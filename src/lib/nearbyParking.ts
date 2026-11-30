/** Static, lazy parking G0 candidates. Geographical proximity is NOT verified access.
 *  OSM © contributors, ODbL; extract Geofabrik. Bibbia §35.
 */
export type ParkingPointMethod =
  | 'mapped_node_not_entrance'
  | 'polygon_interior_not_entrance';

export type ParkingAccessClass = 'reported_public' | 'permissive' | 'unknown';

export interface ParkingCandidate {
  id: string;
  lat: number;
  lng: number;
  name: string | null;
  pointMethod: ParkingPointMethod;
  accessClass: ParkingAccessClass;
  parkingType: string | null;
  feeReported: string | null;
  capacityReported: number | null;
  openingHoursReported: string | null;
}

export interface NearbyParkingCandidate extends ParkingCandidate {
  straightLineDistanceM: number;
}

export type ParkingAnchor = {
  lat: number;
  lng: number;
  /** The anchor point's real meaning, not an invented driving entrance. */
  kind: 'mapped_place' | 'route_start' | 'verified_trailhead';
};

type ParkingCell = { schema: string; items: ParkingCandidate[] };
type ParkingManifest = {
  schema: string;
  sourceSnapshot: string;
  qualityGate: string;
  cellDegrees: number;
  cells: Array<{ cell: string; file: string; count: number }>;
};

const PREFIX = 'data/atlas/parking-g0-v1/';
const SCHEMA = 'cimabecco.osm-parking-public-projection.g0.v1';
const CELL_DEGREES = 0.25;

let manifestPromise: Promise<ParkingManifest | null> | null = null;
const cellPromises = new Map<string, Promise<readonly ParkingCandidate[]>>();

function baseUrl(): string {
  return (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) throw new Error('Parking source unavailable: ' + response.status);
  return response.json();
}

async function manifest(): Promise<ParkingManifest | null> {
  if (!manifestPromise) {
    manifestPromise = getJson(baseUrl() + PREFIX + 'manifest.json')
      .then(data => {
        if (!data || typeof data !== 'object') return null;
        const m = data as Partial<ParkingManifest>;
        return m.schema === SCHEMA && m.qualityGate === 'G0'
          && m.cellDegrees === CELL_DEGREES && Array.isArray(m.cells)
          ? m as ParkingManifest : null;
      }).catch(() => null);
  }
  return manifestPromise;
}

function coordinateCell(value: number): number {
  return Math.floor(value / CELL_DEGREES);
}

function signedCoordinate(value: number): string {
  const abs = Math.abs(value).toString().padStart(3, '0');
  return (value >= 0 ? '+' : '-') + abs;
}

export function parkingCellKey(lat: number, lng: number): string {
  return 'lat' + signedCoordinate(coordinateCell(lat))
    + '_lon' + signedCoordinate(coordinateCell(lng));
}

export function straightLineParkingDistanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRadians = Math.PI / 180;
  const latA = a.lat * toRadians;
  const latB = b.lat * toRadians;
  const dlat = (b.lat - a.lat) * toRadians;
  const dlon = (b.lng - a.lng) * toRadians;
  const h = Math.sin(dlat / 2) ** 2
    + Math.cos(latA) * Math.cos(latB) * Math.sin(dlon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function validParking(item: ParkingCandidate): boolean {
  return Boolean(
    item && /^osm:(?:node|way):[1-9]\d*$/.test(item.id)
    && Number.isFinite(item.lat) && Number.isFinite(item.lng)
    && item.lat >= 35 && item.lat <= 48 && item.lng >= 6 && item.lng <= 19
    && ['reported_public', 'permissive', 'unknown'].includes(item.accessClass)
    && ['mapped_node_not_entrance', 'polygon_interior_not_entrance'].includes(item.pointMethod),
  );
}

async function cellItems(cellId: string, manifestData: ParkingManifest): Promise<readonly ParkingCandidate[]> {
  const entries = manifestData.cells.filter(entry =>
    entry.cell === cellId && /^\.part-\d{3}\.json$/.test(entry.file.slice(cellId.length))
  );
  if (!entries.length) return [];
  const pages = await Promise.all(entries.map(entry => {
    if (!cellPromises.has(entry.file)) {
      cellPromises.set(entry.file,
        getJson(baseUrl() + PREFIX + entry.file)
          .then((data: unknown) => {
            const cellData = data as ParkingCell;
            return cellData?.schema === SCHEMA && Array.isArray(cellData.items)
              ? cellData.items.filter(validParking) : [];
          })
          .catch(() => []),
      );
    }
    return cellPromises.get(entry.file) as Promise<readonly ParkingCandidate[]>;
  }));
  return pages.flat();
}

/** Bounded lazy query across the anchor's cell and its eight neighbors.
 *  Returns candidates by geodesic distance only; cannot establish path/routing.
 */
export async function nearestMappedParking(
  anchor: ParkingAnchor, opts: { limit?: number; maxKm?: number } = {},
): Promise<NearbyParkingCandidate[]> {
  if (!Number.isFinite(anchor.lat) || !Number.isFinite(anchor.lng)
      || anchor.lat < 35 || anchor.lat > 48 || anchor.lng < 6 || anchor.lng > 19) return [];
  const limit = Math.max(1, Math.min(10, opts.limit ?? 3));
  const maxKm = Math.max(0.1, Math.min(12, opts.maxKm ?? 8));
  const m = await manifest();
  if (!m) return [];
  const baseLat = coordinateCell(anchor.lat);
  const baseLng = coordinateCell(anchor.lng);
  const cellNames = [];
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      cellNames.push(
        'lat' + signedCoordinate(baseLat + di) + '_lon' + signedCoordinate(baseLng + dj)
      );
    }
  }
  const cells = await Promise.all(cellNames.map(id => cellItems(id, m)));
  const seen = new Set<string>();
  const candidates: NearbyParkingCandidate[] = [];
  for (const items of cells) {
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const distance = straightLineParkingDistanceM(anchor, item);
      if (distance <= maxKm * 1000) {
        candidates.push({ ...item, straightLineDistanceM: Math.round(distance) });
      }
    }
  }
  return candidates.sort(
    (a, b) => a.straightLineDistanceM - b.straightLineDistanceM
      || a.id.localeCompare(b.id)
  ).slice(0, limit);
}

/** Opens external provider toward the mapped *position*. A parking entrance
 *  and route from this point are never asserted without independent evidence.
 */
export function parkingMapSearchUrl(p: Pick<ParkingCandidate, 'lat' | 'lng'>): string {
  return 'https://www.google.com/maps/search/?api=1&query='
    + encodeURIComponent(p.lat.toFixed(7) + ',' + p.lng.toFixed(7));
}

export function parkingDirectionsUrl(p: Pick<ParkingCandidate, 'lat' | 'lng'>): string {
  return 'https://www.google.com/maps/dir/?api=1&destination='
    + encodeURIComponent(p.lat.toFixed(7) + ',' + p.lng.toFixed(7))
    + '&travelmode=driving';
}
