import type { ParsedGpx } from './gpx';

export type GpxReviewType = 'hike' | 'trail' | 'ferrata';
export type GpxReviewReason = 'large_point_jump' | 'large_segment_gap' | 'sparse_geometry' | 'ferrata_distance_review';
export type GpxGeometryPoint = [lng: number, lat: number, elevation?: number | null];
export type GpxSourceQuality = NonNullable<ParsedGpx['sourceQuality']>;
const EARTH_METRES = 6_371_000;
const rad = Math.PI / 180;

function metres(a: GpxGeometryPoint, b: GpxGeometryPoint): number {
  const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return EARTH_METRES * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

/** Review hints for the final trimmed geometry, never a substitute for server-side validation. */
export function assessGpxReview(
  segments: readonly (readonly GpxGeometryPoint[])[],
  kind: GpxReviewType,
  sourceQuality?: GpxSourceQuality,
): { reasons: GpxReviewReason[]; distanceM: number; discardedPointsWarning: boolean } {
  const reasons = new Set<GpxReviewReason>();
  const isFerrata = kind === 'ferrata';
  let previousEnd: GpxGeometryPoint | undefined;
  let count = 0, distanceM = 0;
  for (const segment of segments) {
    if (!segment.length) continue;
    if (previousEnd && metres(previousEnd, segment[0]) > (isFerrata ? 4000 : 8000)) reasons.add('large_segment_gap');
    for (let i = 1; i < segment.length; i++) {
      const step = metres(segment[i - 1], segment[i]);
      distanceM += step;
      if (step > (isFerrata ? 600 : 1500)) reasons.add('large_point_jump');
    }
    count += segment.length;
    previousEnd = segment[segment.length - 1];
  }
  if (count < 4 && distanceM > 500) reasons.add('sparse_geometry');
  if (isFerrata && distanceM > 80_000) reasons.add('ferrata_distance_review');
  return {
    reasons: [...reasons],
    distanceM,
    // Source warnings are advice only: we don't transmit or trust a client-side count.
    discardedPointsWarning: sourceQuality != null && sourceQuality.invalidTrackPoints >= 4 &&
      sourceQuality.invalidTrackPoints / sourceQuality.totalTrackPoints >= 0.2,
  };
}
