import { haversineM } from './elevation';
import { nearestPointOnRoute } from './routes';

export const TRAIL_SEARCH_RADIUS_M = 5_000;
const EARTH_RADIUS_M = 6_371_008.8;
const TO_RAD = Math.PI / 180;

export type TrailSearchPoint = readonly [number, number, ...unknown[]];
export type TrailSearchCenter = { lng: number; lat: number };
export type TrailSearchMatch = 'starts' | 'passes' | 'network';
export type TrailSearchCandidate = {
  kind: 'itinerary' | 'network';
  /** Preserve explicit breaks. Never bridge the end of one part to the next. */
  parts: ReadonlyArray<ReadonlyArray<TrailSearchPoint>>;
  /** Only a source-verified access/start; not an arbitrary GPX endpoint. */
  documentedStart?: TrailSearchCenter;
};

/** A world-anchored ring. No map zoom, viewport or screen pixels enter the calculation. */
export function trailSearchRing(center: TrailSearchCenter): [number, number][] {
  const phi = center.lat * TO_RAD;
  const lambda = center.lng * TO_RAD;
  const angle = TRAIL_SEARCH_RADIUS_M / EARTH_RADIUS_M;
  const ring: [number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const bearing = 2 * Math.PI * i / 64;
    const lat = Math.asin(Math.sin(phi) * Math.cos(angle) +
      Math.cos(phi) * Math.sin(angle) * Math.cos(bearing));
    const lng = lambda + Math.atan2(Math.sin(bearing) * Math.sin(angle) * Math.cos(phi),
      Math.cos(angle) - Math.sin(phi) * Math.sin(lat));
    ring.push([((lng / TO_RAD + 540) % 360) - 180, lat / TO_RAD]);
  }
  ring.push([...ring[0]]);
  return ring;
}

/** Classify already eligible/licensed candidates from a spatial index, not the current viewport. */
export function matchTrailSearchArea(center: TrailSearchCenter, candidate: TrailSearchCandidate): TrailSearchMatch | null {
  const { lng, lat } = center;
  const start = candidate.documentedStart;
  if (candidate.kind === 'itinerary' && start &&
      haversineM(lng, lat, start.lng, start.lat) <= TRAIL_SEARCH_RADIUS_M) return 'starts';
  const intersects = candidate.parts.some((coordinates) => coordinates.length >= 2 &&
    nearestPointOnRoute({ coordinates }, lng, lat).distanceM <= TRAIL_SEARCH_RADIUS_M);
  return intersects ? (candidate.kind === 'network' ? 'network' : 'passes') : null;
}
