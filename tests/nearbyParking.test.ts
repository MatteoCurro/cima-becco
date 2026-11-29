import { describe, it, expect } from 'vitest';
import {
  parkingCellKey, parkingDirectionsUrl, parkingMapSearchUrl,
  straightLineParkingDistanceM,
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
});
