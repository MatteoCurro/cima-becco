import type { Route } from '../types';
import { DATA_BASE, type Bounds } from './venues';

/** Catalogo geometrico a celle: una visita non scarica tutti i sentieri d'Italia. */
interface RouteTile {
  id: string;
  bbox: [number, number, number, number]; // south, west, north, east
  files: string[];
  count: number;
  updatedAt: string;
}
interface RouteManifest {
  version: number;
  generatedAt: string;
  routeCount: number;
  completedTiles: number;
  plannedTiles: number;
  lookup: Record<string, string>;
  tiles: RouteTile[];
}

let manifestPromise: Promise<RouteManifest | null> | null = null;
const fileCache = new Map<string, Promise<Route[]>>();
const MAX_FILE_CACHE = 30;

export function loadRouteManifest(): Promise<RouteManifest | null> {
  manifestPromise ??= fetch(DATA_BASE + '/routes-manifest.json')
    .then(async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('Catalogo itinerari: HTTP ' + response.status);
      return response.json() as Promise<RouteManifest>;
    })
    .catch(() => {
      manifestPromise = null;
      return null;
    });
  return manifestPromise;
}

function tileRoutes(file: string): Promise<Route[]> {
  const cached = fileCache.get(file);
  if (cached) return cached;
  const promise = fetch(DATA_BASE + '/' + file)
    .then(async (response) => {
      if (!response.ok) throw new Error('Impossibile caricare ' + file);
      const data = (await response.json()) as { routes?: Route[] };
      return Array.isArray(data.routes) ? data.routes.filter((route) =>
        route.activity !== ('cycle' as string) && route.activity !== ('run' as string)) : [];
    })
    .catch((error: unknown) => {
      fileCache.delete(file);
      throw error;
    });
  fileCache.set(file, promise);
  if (fileCache.size > MAX_FILE_CACHE) {
    const oldest = fileCache.keys().next().value;
    if (oldest && oldest !== file) fileCache.delete(oldest);
  }
  return promise;
}

function intersects(tile: RouteTile, view: Bounds): boolean {
  const [s, w, n, e] = tile.bbox;
  return e >= view.west && w <= view.east && n >= view.south && s <= view.north;
}

async function loadTile(tile: RouteTile): Promise<Route[]> {
  const chunks: Route[][] = [];
  // Due file in parallelo: veloce anche su reti mobili senza raffiche inutili.
  for (let i = 0; i < tile.files.length; i += 2) {
    chunks.push(...(await Promise.all(tile.files.slice(i, i + 2).map(tileRoutes))));
  }
  return chunks.flat();
}

export type RouteViewportResult = {
  status: 'ready' | 'zoom' | 'not-covered' | 'partial' | 'unavailable';
  routes: Route[];
};

export function routeViewportNeedsZoom(view: Bounds): boolean {
  return view.east - view.west > 5 || view.north - view.south > 4;
}

/** One result per settled viewport. A zoom/partial response is never an empty exhaustive search. */
export async function loadRouteViewport(view: Bounds, signal?: AbortSignal): Promise<RouteViewportResult> {
  if (routeViewportNeedsZoom(view)) return { status: 'zoom', routes: [] };
  const manifest = await loadRouteManifest();
  if (!manifest || signal?.aborted) return { status: 'unavailable', routes: [] };
  const near = manifest.tiles.filter((tile) => intersects(tile, view) && tile.files.length);
  if (!near.length) return { status: 'not-covered', routes: [] };
  if (near.length > 9) return { status: 'zoom', routes: [] };

  const unique = new Map<string, Route>();
  let failed = 0;
  // Bound requests over the complete viewport, not over each tile in parallel.
  // Already in-flight shared cache entries may finish, but moving stops the old queue.
  for (let i = 0; i < near.length; i += 2) {
    if (signal?.aborted) break;
    for (const result of await Promise.allSettled(near.slice(i, i + 2).map(loadTile))) {
      if (result.status === 'fulfilled') for (const route of result.value) unique.set(route.slug, route);
      else failed++;
    }
  }
  return {
    routes: [...unique.values()],
    status: failed === near.length ? 'unavailable' : failed ? 'partial' : 'ready',
  };
}

/** Dossiers request a small nearby geometry list; their existing API stays unchanged. */
export async function loadRoutesInBounds(view: Bounds): Promise<Route[]> {
  return (await loadRouteViewport(view)).routes;
}

/** Apre un percorso condiviso senza conoscere in anticipo la sua cella. */
export async function loadRouteBySlug(slug: string): Promise<Route | null> {
  const manifest = await loadRouteManifest();
  const tileId = manifest?.lookup?.[slug];
  if (!tileId) return null;
  const tile = manifest!.tiles.find((item) => item.id === tileId);
  if (!tile) return null;
  const routes = await loadTile(tile);
  return routes.find((route) => route.slug === slug) ?? null;
}
