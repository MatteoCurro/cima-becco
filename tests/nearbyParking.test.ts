import { describe, it, expect, vi } from 'vitest';
import {
  parkingCellKey, parkingDirectionsUrl, parkingMapSearchUrl,
  straightLineParkingDistanceM, nearestMappedParking,
} from '../src/lib/nearbyParking';

describe('national parking source-only frontend contract', () => {
  it('uses same 0.25 degree cell as export and distinguishes boundaries', () => {
    expect(parkingCellKey(46.1,11.1)).toBe('lat+184_lon+044');
    expect(parkingCellKey(46.24,11.24)).toBe('lat+184_lon+044');
    expect(parkingCellKey(46.26,11.26)).toBe('lat+185_lon+045');
  });

  it('measures geodesic separation without claiming road distance', () => {
    expect(straightLineParkingDistanceM(
      { lat: 46.1, lng: 11.1 }, { lat: 46.1, lng: 11.1 },
    )).toBe(0);
    const metres = straightLineParkingDistanceM(
      { lat: 46.1, lng: 11.1 }, { lat: 46.11, lng: 11.1 },
    );
    expect(metres).toBeGreaterThan(1000);
    expect(metres).toBeLessThan(1200);
  });

  it('opens map services only by explicit external destination point', () => {
    const parking = { lat: 46.1001234, lng: 11.1001234 };
    expect(parkingMapSearchUrl(parking)).toContain(
      'maps/search/?api=1&query=46.1001234%2C11.1001234');
    expect(parkingDirectionsUrl(parking)).toContain(
      'travelmode=driving');
    expect(parkingDirectionsUrl(parking)).toContain(
      'destination=46.1001234%2C11.1001234');
  });
  it('loads all adaptive parts of a dense cell without nearby data outside the radius', async () => {
    const cell = 'lat+184_lon+044';
    const point = (id: string, lat: number) => ({
      id, lat, lng: 11.1, name: null,
      pointMethod: 'mapped_node_not_entrance',
      accessClass: 'unknown', parkingType: null, feeReported: null,
      capacityReported: null, openingHoursReported: null,
    });
    const entries = [
      {cell, file: cell + '.part-000.json', count: 1},
      {cell, file: cell + '.part-001.json', count: 1},
    ];
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith('/manifest.json')) {
        return {ok: true, json: async () => ({
          schema: 'cimabecco.osm-parking-public-projection.g0.v1',
          qualityGate: 'G0', cellDegrees: 0.25, cells: entries,
        })};
      }
      if (url.endsWith('.part-000.json') || url.endsWith('.part-001.json')) {
        const part = url.endsWith('.part-000.json') ? 0 : 1;
        return {ok: true, json: async () => ({
          schema: 'cimabecco.osm-parking-public-projection.g0.v1',
          items: [point('osm:node:' + (part + 1), 46.1001 + part * 0.0001)],
        })};
      }
      return {ok: false, status: 404};
    });
    vi.stubGlobal('fetch', fetcher);
    try {
      const found = await nearestMappedParking(
        {lat: 46.1, lng: 11.1, kind: 'mapped_place'}, {limit: 3, maxKm: 2}
      );
      expect(found.map(p => p.id)).toEqual(['osm:node:1','osm:node:2']);
      expect(found[0].straightLineDistanceM).toBeLessThan(found[1].straightLineDistanceM);
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

});
