import { loadRouteBySlug } from './routeTiles';
import type { Route } from '../types';

/** A favorite can show only the already-public Atlas route. Never load a private
 * GPS activity, fetch the user's private saved items, or invent coordinates. */
export async function loadPublicFavoritePreview(slug: string): Promise<Route | null> {
  if (!/^[a-z0-9-]{1,160}$/.test(slug)) return null;
  try {
    const route = await loadRouteBySlug(slug);
    if (!route || route.slug !== slug || route.source !== 'curated' || route.held || route.rejected ||
      route.coordinates.length < 2 || !route.coordinates.every(point =>
        Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
        Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90)) return null;
    return route;
  } catch { return null; }
}
