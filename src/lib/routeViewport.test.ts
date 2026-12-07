import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Route } from '../types';
import { limitMapRouteGeometry, routesInVisibleArea } from './routeViewport';
import { routeViewportNeedsZoom } from './routeTiles';

const view = { west: 0, east: 1, south: 0, north: 1 };
const trail = (slug: string, xy: [number, number][]): Route =>
  ({ slug, name: slug, source: 'curated', coordinates: xy.map(([x,y])=>[x,y,0]), venueSlugs: [], distanceM: 2000, gainM: 0, lossM: 0, loop: false });

describe('viewport dei sentieri', () => {
  it('trova la linea che attraversa la vista ma non il solo rettangolo sovrapposto', () => {
    const crossing = trail('passa', [[-1,.5],[2,.5]]);
    const misses = trail('fuori', [[-.5,.2],[.2,-.5]]);
    const inside = trail('dentro', [[.1,.2],[.6,.6]]);
    expect(routesInVisibleArea([crossing,misses,inside],view)).toEqual([crossing,inside]);
    expect(routesInVisibleArea([crossing,misses,inside],{west:7,east:8,south:7,north:8})).toEqual([]);
  });
  it('ferma una vista troppo ampia e limita la geometria, senza alterare la lista', () => {
    expect(routeViewportNeedsZoom({west:6,east:17,south:42,north:47})).toBe(true);
    expect(routeViewportNeedsZoom(view)).toBe(false);
    const routes = Array.from({length:141},(_,i)=>trail(String(i),[[0,0],[1,1]]));
    expect(limitMapRouteGeometry(routes)).toEqual({routes:[],dense:true});
    expect(routes).toHaveLength(141);
    expect(limitMapRouteGeometry(routes.slice(0,12)).routes).toHaveLength(12);
    expect(limitMapRouteGeometry([trail('long',Array.from({ length: 90001 },()=>[0,0]))]).dense).toBe(true);
  });
});

afterEach(() => vi.unstubAllGlobals());

it('never silently returns the first nine cells as an exhaustive area result', async () => {
  vi.resetModules();
  const tiles = Array.from({length:10},(_,i)=>({id:String(i),bbox:[0,0,1,1],files:[i+'.json']}));
  const request = vi.fn(async () => Response.json({tiles}));
  vi.stubGlobal('fetch',request);
  const {loadRouteViewport}=await import('./routeTiles');
  expect(await loadRouteViewport(view)).toEqual({status:'zoom',routes:[]});
  expect(request).toHaveBeenCalledTimes(1); // only the manifest
});
