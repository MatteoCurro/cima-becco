import type { RoutePoint } from '../types';
import { GpxParseError, parseGpxInstant, type ParsedGpx } from './gpx';

/**
 * TCX (Training Center XML) parsing — the format Google Health's
 * exportExerciseTcx endpoint returns for workouts with GPS. Parsed with the
 * browser's DOMParser in the tab, same as GPX files: the track never leaves
 * the device except through the publish step the user confirms.
 *
 * Heart rate, cadence and other <extensions> are dropped on read — the
 * archive keeps the track, not the body.
 */

const SPORT_LABEL: Record<string, string> = {
  running: 'Run',
  biking: 'Ride',
  walking: 'Walk',
  hiking: 'Hike',
  other: 'Workout',
};

/**
 * Read a TCX document into the same shape parseGpx returns, so imported
 * workouts flow through the same simplify / elevation / publish pipeline as
 * dropped GPX files.
 */
export function parseTcx(xml: string): ParsedGpx {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new GpxParseError('That file is not valid XML.');
  }
  if (!doc.querySelector('TrainingCenterDatabase')) {
    throw new GpxParseError('That file has no TrainingCenterDatabase root — is it really a TCX?');
  }

  const points: RoutePoint[] = [];
  const times: (number | null)[] = [];
  const segments: ParsedGpx['segments'] = [];
  let previousTrack: Element | null = null;
  let segmentStart = 0;
  let trackIndex = -1;
  const close = () => {
    if (points.length > segmentStart) segments.push({
      startIndex: segmentStart, endIndexExclusive: points.length, trackIndex, isRecorded: true,
    });
    segmentStart = points.length;
  };
  // Trackpoints without a Position (heart-rate-only rows) carry no track.
  for (const node of Array.from(doc.getElementsByTagName('Trackpoint'))) {
    if (node.parentElement !== previousTrack) {
      close();
      previousTrack = node.parentElement;
      trackIndex++;
    }
    const position = node.getElementsByTagName('Position')[0];
    const rawLat = position?.getElementsByTagName('LatitudeDegrees')[0]?.textContent?.trim();
    const rawLng = position?.getElementsByTagName('LongitudeDegrees')[0]?.textContent?.trim();
    const lat = rawLat ? Number(rawLat) : NaN;
    const lng = rawLng ? Number(rawLng) : NaN;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) { close(); continue; }
    const eleText = node.getElementsByTagName('AltitudeMeters')[0]?.textContent;
    const ele = eleText ? Number(eleText) : 0;
    points.push([lng, lat, Number.isFinite(ele) ? ele : 0]);
    times.push(parseGpxInstant(node.getElementsByTagName('Time')[0]?.textContent ?? ''));
  }

  close();
  if (points.length === 0) {
    throw new GpxParseError('No GPS track points found in that workout.');
  }

  const activity = doc.getElementsByTagName('Activity')[0];
  const sport = activity?.getAttribute('Sport')?.toLowerCase() ?? '';
  const startedAt = points.length
    ? (activity?.getElementsByTagName('Id')[0]?.textContent ??
      activity?.getElementsByTagName('Lap')[0]?.getAttribute('StartTime') ??
      null)
    : null;

  return {
    name: SPORT_LABEL[sport] ?? null,
    points,
    waypoints: [],
    startedAt: startedAt && Number.isFinite(Date.parse(startedAt)) ? startedAt : (times[0] ? new Date(times[0]).toISOString() : null),
    times,
    segments,
  };
}
