import { describe, expect, it } from 'vitest';
import { parseGpx, parseGpxInstant, type ParsedGpx } from './gpx';
import { assessGpxReview, type GpxGeometryPoint } from './gpxReview';
import { parseTcx } from './tcx';
import { nearestPhotoTrackPoint, readJpegCaptureTime, suggestPhotoTrackPoint } from './gpxPhoto';

const time = Date.UTC(2026, 9, 25, 0, 30);
const capture = { dateTimeOriginal: '2026:10:25 02:30:00', offsetTimeOriginal: '+02:00' };
const track = (times: ParsedGpx['times'] = [time - 15_000, time + 15_000], split = false) => ({
  points: [[11.01, 45, 99], [11.03, 45.01, 99]] as ParsedGpx['points'],
  times,
  segments: split
    ? [{ startIndex: 0, endIndexExclusive: 1, trackIndex: 0 }, { startIndex: 1, endIndexExclusive: 2, trackIndex: 0 }]
    : [{ startIndex: 0, endIndexExclusive: 2, trackIndex: 0 }],
});

describe('strict GPX and photo times', () => {
  it('distinguishes both sides of the DST fold and drops unstated zones', () => {
    expect(parseGpxInstant('2026-10-25T02:30:00+02:00')).toBe(time);
    expect(parseGpxInstant('2026-10-25T02:30:00+01:00')).toBe(time + 3_600_000);
    expect(parseGpxInstant('2026-10-25T02:30:00')).toBeNull();
    expect(parseGpxInstant('2026-02-31T12:00:00Z')).toBeNull();
    expect(parseGpxInstant('2026-10-25T02:30:00+14:30')).toBeNull();
  });
  it('interpolates only when explicitly timed and within a useful bracket', () => {
    const p = suggestPhotoTrackPoint(track(), capture);
    expect(p?.lng).toBeCloseTo(11.02);
    expect(p?.lat).toBeCloseTo(45.005);
    expect(p?.method).toBe('timestamp');
    expect(suggestPhotoTrackPoint(track(), { ...capture, offsetTimeOriginal: undefined })).toBeNull();
    expect(suggestPhotoTrackPoint(track(), { ...capture, offsetTimeOriginal: '+01:00' })).toBeNull();
    expect(suggestPhotoTrackPoint(track([time - 90_000, time + 90_000]), capture)).toBeNull();
    expect(suggestPhotoTrackPoint(track([time + 10, time - 10]), capture)).toBeNull();
    expect(suggestPhotoTrackPoint(track([null, time + 15_000]), capture)).toBeNull();
    expect(suggestPhotoTrackPoint(track(undefined, true), capture)).toBeNull();
  });
  it('does not bridge disconnected track pieces when manually snapping', () => {
    expect(nearestPhotoTrackPoint(track(), 11.02, 45.005)?.lng).toBeCloseTo(11.02);
    expect(nearestPhotoTrackPoint(track(undefined, true), 11.028, 45.008)?.lng).toBeCloseTo(11.03);
  });
  it('rejects conflicting track locations for one time', () => {
    const initial = track();
    expect(suggestPhotoTrackPoint({
      points: [...initial.points, [12, 46, 0], [13, 47, 0]],
      times: [...initial.times, ...initial.times],
      segments: [...initial.segments, { startIndex: 2, endIndexExclusive: 4, trackIndex: 1 }],
    }, capture)).toBeNull();
  });
});

function jpeg(le: boolean, withOffset: boolean) {
  const b = new Uint8Array(100);
  b.set([0xff, 0xd8, 0xff, 0xe1, 0, 94, 69, 120, 105, 102, 0, 0]);
  const v = new DataView(b.buffer, 12);
  const u16 = (p: number, x: number) => v.setUint16(p, x, le);
  const u32 = (p: number, x: number) => v.setUint32(p, x, le);
  u16(0, le ? 0x4949 : 0x4d4d); u16(2, 42); u32(4, 8);
  u16(8, 1); u16(10, 0x8769); u16(12, 4); u32(14, 1); u32(18, 30);
  u16(30, withOffset ? 2 : 1);
  u16(32, 0x9003); u16(34, 2); u32(36, 20); u32(40, 58);
  u16(44, 0x9011); u16(46, 2); u32(48, 7); u32(52, 78);
  const bytes = new TextEncoder();
  b.set(bytes.encode(capture.dateTimeOriginal), 12 + 58);
  b.set(bytes.encode(capture.offsetTimeOriginal), 12 + 78);
  return new Blob([b]);
}

describe('local JPEG metadata', () => {
  it('reads both byte orders and ignores missing or truncated metadata', async () => {
    expect(await readJpegCaptureTime(jpeg(true, true))).toEqual(capture);
    expect(await readJpegCaptureTime(jpeg(false, true))).toEqual(capture);
    expect(await readJpegCaptureTime(jpeg(true, false))).toBeNull();
    expect(await readJpegCaptureTime(jpeg(true, true).slice(0, 91))).toBeNull();
    expect(await readJpegCaptureTime(new Blob(['not a JPEG']))).toBeNull();
  });
});

describe('parse actual GPX structure', () => {
  it('reads namespaced tracks, subdividing at invalid points but not forging coords', () => {
    const xml = '<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1" xmlns:ext="urn:vendor"><g:trk><g:name>Test</g:name><g:trkseg><g:trkpt lat="45" lon="11"><ext:time>2026-10-25T02:30:00+02:00</ext:time></g:trkpt><g:trkpt lat="45"/><g:trkpt lat="45" lon="12"><g:time>2026-10-25T02:30:00+02:00</g:time></g:trkpt></g:trkseg><g:trkseg><g:trkpt lat="46" lon="13"/></g:trkseg></g:trk><g:trk><g:trkseg><g:trkpt lat="47" lon="14"/></g:trkseg></g:trk></g:gpx>';
    const g = parseGpx(xml);
    expect(g.name).toBe('Test');
    expect(g.points).toEqual([[11, 45, 0], [12, 45, 0], [13, 46, 0], [14, 47, 0]]);
    expect(g.times).toEqual([null, time, null, null]);
    expect(g.elevations).toEqual([null, null, null, null]);
    expect(g.sourceQuality).toEqual({ invalidTrackPoints: 1, totalTrackPoints: 5 });
    expect(g.segments).toEqual([0, 0, 0, 1].map((trackIndex, i) => ({ startIndex: i, endIndexExclusive: i + 1, trackIndex, isRecorded: true })));
  });
  it('does not trust planned route points or an XML document with a nested fake root', () => {
    const g = parseGpx('<gpx><rte><rtept lat="45" lon="11"><time>2026-10-25T00:29:30Z</time></rtept><rtept lat="45" lon="12"><time>2026-10-25T00:30:30Z</time></rtept></rte></gpx>');
    expect(g.times).toEqual([time - 30_000, time + 30_000]);
    expect(suggestPhotoTrackPoint(g, capture)).toBeNull();
    expect(() => parseGpx('<root><gpx/></root>')).toThrow();
    expect(() => parseGpx('<!DOCTYPE gpx><gpx/>')).toThrow();
    expect(() => parseGpx('<gpx><trk><trkseg><trkpt lat="91" lon="11"/></trkseg></trk></gpx>')).toThrow();
  });
});

describe('advisory trail review hints', () => {
  it('flags only material category-specific geometry warnings', () => {
    const sparse: GpxGeometryPoint[][] = [[[11, 45], [11, 45.006]]];
    expect(assessGpxReview(sparse, 'ferrata').reasons).toEqual(['large_point_jump', 'sparse_geometry']);
    expect(assessGpxReview(sparse, 'hike').reasons).toEqual(['sparse_geometry']);
    const long = [Array.from({ length: 701 }, (_, i): GpxGeometryPoint => [11, 45 + i * .0012])];
    expect(assessGpxReview(long, 'hike').reasons).toEqual([]);
    expect(assessGpxReview(long, 'ferrata').reasons).toEqual(['ferrata_distance_review']);
  });
  it('does not count the gap as trail distance or hold solely because of missing optional values', () => {
    const gap: GpxGeometryPoint[][] = [[[11, 45], [11, 45.001]], [[11, 45.1], [11, 45.101]]];
    const review = assessGpxReview(gap, 'trail', { invalidTrackPoints: 4, totalTrackPoints: 15 });
    expect(review.reasons).toEqual(['large_segment_gap']);
    expect(review.distanceM).toBeCloseTo(222.39);
    expect(review.discardedPointsWarning).toBe(true);
    expect(assessGpxReview(gap.slice(0, 1), 'trail').reasons).toEqual([]);
  });
  it('keeps TCX track groups compatible with shared preview metadata', () => {
    const tcx = parseTcx('<TrainingCenterDatabase><Track><Trackpoint><Position><LatitudeDegrees>45</LatitudeDegrees><LongitudeDegrees>11</LongitudeDegrees></Position></Trackpoint></Track><Track><Trackpoint><Position><LatitudeDegrees>46</LatitudeDegrees><LongitudeDegrees>12</LongitudeDegrees></Position></Trackpoint></Track></TrainingCenterDatabase>');
    expect(tcx.points.length).toBe(2);
    expect(tcx.segments).toEqual([0, 1].map((trackIndex, i) => ({ startIndex: i, endIndexExclusive: i + 1, trackIndex, isRecorded: true })));
  });
});
