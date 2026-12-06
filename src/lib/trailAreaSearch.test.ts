import { describe, expect, it } from 'vitest';
import { matchTrailSearchArea } from './trailAreaSearch';
import type { RoutePoint } from '../types';

const center = { lng: 12, lat: 46 };
const vertex = (lng: number, lat = 46): RoutePoint => [lng, lat, 2_500];

describe('trail search geographic membership', () => {
  it('narrows starts and crossings to the displayed search radius', () => {
    const parts = [[vertex(12.02), vertex(12.03)]];
    const candidate={kind:'itinerary' as const, parts, documentedStart:{lng:12.03,lat:46}};
    expect(matchTrailSearchArea(center,candidate,3000)).toBe('starts');
    expect(matchTrailSearchArea(center,candidate,2000)).toBe('passes');
    expect(matchTrailSearchArea(center,candidate,1000)).toBeNull();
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
