import { describe, expect, it } from 'vitest';
import { haversineM } from './elevation';
import { TRAIL_SEARCH_RADIUS_M, matchTrailSearchArea, trailSearchRing } from './trailAreaSearch';
import type { RoutePoint } from '../types';

const center = { lng: 12, lat: 46 };
const vertex = (lng: number, lat = 46): RoutePoint => [lng, lat, 2_500];

describe('fixed-radius trail search', () => {
  it('draws a closed 5 km geodesic ring centred at the picked point', () => {
    const ring = trailSearchRing(center);
    expect(ring).toHaveLength(65);
    expect(ring[0]).toEqual(ring[64]);
    for (const [lng, lat] of ring) {
      expect(haversineM(center.lng, center.lat, lng, lat)).toBeCloseTo(TRAIL_SEARCH_RADIUS_M, 3);
    }
  });
  it('finds a crossing for a sparse line whose two vertices are outside the circle', () => {
    const parts = [[vertex(11.9), vertex(12.1)]];
    expect(matchTrailSearchArea(center, { kind: 'itinerary', parts })).toBe('passes');
  });
  it('never invents a shortcut across disconnected parts', () => {
    const parts = [[vertex(11.8), vertex(11.9)], [vertex(12.1), vertex(12.2)]];
    expect(matchTrailSearchArea(center, { kind: 'itinerary', parts })).toBeNull();
  });
  it('requires a documented start, never classifies an arbitrary high-altitude vertex as one', () => {
    const parts = [[vertex(12.01), vertex(12.02)]];
    expect(matchTrailSearchArea(center, { kind: 'itinerary', parts })).toBe('passes');
    expect(matchTrailSearchArea(center, { kind: 'itinerary', parts, documentedStart: center })).toBe('starts');
    expect(matchTrailSearchArea(center, { kind: 'network', parts, documentedStart: center })).toBe('network');
  });
  it('does not present a single unqualified reference or empty geometry as a crossing', () => {
    expect(matchTrailSearchArea(center, { kind: 'itinerary', parts: [[vertex(12)], []] })).toBeNull();
  });
});
