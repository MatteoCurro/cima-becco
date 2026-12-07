import type { Route } from '../types';
import { routeBounds } from './routes';
import type { Bounds } from './venues';

const boxes = new WeakMap<Route, Bounds | null>();
const MAX_MAP_ROUTES = 140;
const MAX_MAP_POINTS = 90_000;
const NO_MAP_ROUTES: Route[] = [];

/** Exact line/viewport intersection, including a segment whose endpoints are both outside. */
function crosses(view: Bounds, x: number, y: number, nx: number, ny: number): boolean {
  if (Math.max(x,nx)<view.west || Math.min(x,nx)>view.east ||
      Math.max(y,ny)<view.south || Math.min(y,ny)>view.north) return false;
  const dx = nx-x, dy = ny-y;
  let from = 0, to = 1;
  if (dx) {
    const a = (view.west-x)/dx, b = (view.east-x)/dx;
    from = Math.max(from,Math.min(a,b)); to = Math.min(to,Math.max(a,b));
  }
  if (dy) {
    const a = (view.south-y)/dy, b = (view.north-y)/dy;
    from = Math.max(from,Math.min(a,b)); to = Math.min(to,Math.max(a,b));
  }
  return from<=to;
}

export function routesInVisibleArea(routes: Route[], view: Bounds): Route[] {
  return routes.filter(route => {
    if (!boxes.has(route)) boxes.set(route,routeBounds(route));
    const b = boxes.get(route);
    if (!b || b.east<view.west || b.west>view.east || b.north<view.south || b.south>view.north) return false;
    if (b.west>=view.west && b.east<=view.east && b.south>=view.south && b.north<=view.north) return true;
    const points = route.coordinates;
    for (let n=1;n<points.length;n++) {
      if (crosses(view,points[n-1][0],points[n-1][1],points[n][0],points[n][1])) return true;
    }
    return false;
  });
}

/** A dense view keeps its honest list, but doesn't hand thousands of full lines to WebGL. */
export function limitMapRouteGeometry(routes: Route[]): { routes: Route[]; dense: boolean } {
  if (!routes.length) return { routes: NO_MAP_ROUTES, dense: false };
  if (routes.length>MAX_MAP_ROUTES) return { routes: NO_MAP_ROUTES, dense: true };
  let points = 0;
  for (const route of routes) {
    points += route.coordinates.length;
    if (points>MAX_MAP_POINTS) return { routes: NO_MAP_ROUTES, dense: true };
  }
  return { routes, dense: false };
}
