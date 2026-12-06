import { haversineM } from './elevation';
import { nearestPointOnRoute } from './routes';

export const TRAIL_SEARCH_PILOT_MAX_RADIUS_M = 5_000;
export const TRAIL_SEARCH_RADIUS_PX = 56;

export type TrailSearchPoint = readonly [number, number, ...unknown[]];
export type TrailSearchCenter = { lng: number; lat: number };
export type TrailSearchSelection = TrailSearchCenter & { radiusM: number };
export type TrailSearchMatch = 'starts' | 'passes' | 'network';
export type TrailSearchCandidate = {
  kind: 'itinerary' | 'network';
  /** Preserve explicit breaks. Never bridge the end of one part to the next. */
  parts: ReadonlyArray<ReadonlyArray<TrailSearchPoint>>;
  /** Only a source-verified access/start; not an arbitrary GPX endpoint. */
  documentedStart?: TrailSearchCenter;
};

/** Classify already eligible/licensed candidates from a spatial index, not the current viewport. */
export function matchTrailSearchArea(center: TrailSearchCenter, candidate: TrailSearchCandidate, radiusM = TRAIL_SEARCH_PILOT_MAX_RADIUS_M): TrailSearchMatch | null {
  if (!Number.isFinite(radiusM) || radiusM <= 0) return null;
  const { lng, lat } = center;
  const start = candidate.documentedStart;
  if (candidate.kind === 'itinerary' && start &&
      haversineM(lng, lat, start.lng, start.lat) <= radiusM) return 'starts';
  const intersects = candidate.parts.some((coordinates) => coordinates.length >= 2 &&
    nearestPointOnRoute({ coordinates }, lng, lat).distanceM <= radiusM);
  return intersects ? (candidate.kind === 'network' ? 'network' : 'passes') : null;
}
