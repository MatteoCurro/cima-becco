import type { ParsedGpx } from './gpx';
import { parseGpxInstant } from './gpx';

type Track = Pick<ParsedGpx, 'points' | 'times' | 'segments'>;
export type CaptureTime = { dateTimeOriginal?: string | null; offsetTimeOriginal?: string | null };
export type PhotoTrackPoint = { lng: number; lat: number; segmentIndex: number; method: 'timestamp' | 'manual' };
const MAX_GAP_MS = 120_000;
const rad = Math.PI / 180;
const wrap = (n: number) => ((n + 180) % 360 + 360) % 360 - 180;

export function suggestPhotoTrackPoint(track: Track, exif: CaptureTime): PhotoTrackPoint | null {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(exif.dateTimeOriginal ?? '');
  const offset = exif.offsetTimeOriginal ?? '';
  // -00:00 is not a trusted statement of the capture zone.
  if (!match || !/^[+-]\d{2}:\d{2}$/.test(offset) || offset === '-00:00') return null;
  const time = parseGpxInstant(match[1] + '-' + match[2] + '-' + match[3] + 'T' + match[4] + offset);
  if (time === null) return null;
  let candidate: PhotoTrackPoint | null = null;
  let candidateIndex = -1;
  for (const [segmentIndex, segment] of track.segments.entries()) {
    // Planned routes can carry scheduled times, not proof of actual travel.
    if (segment.isRecorded === false) continue;
    const { startIndex, endIndexExclusive } = segment;
    let last = -Infinity;
    let trustworthy = true;
    for (let i = startIndex; i < endIndexExclusive; i++) {
      const t = track.times[i];
      if (t == null) continue;
      if (t <= last) { trustworthy = false; break; }
      last = t;
    }
    if (!trustworthy) continue;
    for (let i = startIndex; i + 1 < endIndexExclusive; i++) {
      const a = track.times[i], b = track.times[i + 1];
      if (a == null || b == null || b - a > MAX_GAP_MS || time < a || time > b) continue;
      const exactIndex = time === a ? i : time === b ? i + 1 : -1;
      if (candidate) {
        if (exactIndex >= 0 && exactIndex === candidateIndex && segmentIndex === candidate.segmentIndex) continue;
        return null;
      }
      const [x, y] = track.points[i], [u, v] = track.points[i + 1];
      const f = (time - a) / (b - a);
      candidate = { lng: wrap(x + f * wrap(u - x)), lat: y + f * (v - y), segmentIndex, method: 'timestamp' };
      candidateIndex = exactIndex;
    }
  }
  return candidate;
}

export function nearestPhotoTrackPoint(track: Track, lng: number, lat: number): PhotoTrackPoint | null {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
  const scale = Math.max(1e-8, Math.cos(lat * rad));
  let best: PhotoTrackPoint | null = null;
  let distance = Infinity;
  for (const [segmentIndex, segment] of track.segments.entries()) {
    for (let i = segment.startIndex; i < segment.endIndexExclusive; i++) {
      const [x, y] = track.points[i];
      const [u, v] = track.points[Math.min(i + 1, segment.endIndexExclusive - 1)];
      const ox = wrap(x - lng) * scale, oy = y - lat;
      const dx = wrap(u - x) * scale, dy = v - y;
      const norm = dx * dx + dy * dy;
      const f = norm > 0 ? Math.max(0, Math.min(1, -(ox * dx + oy * dy) / norm)) : 0;
      const d = (ox + f * dx) ** 2 + (oy + f * dy) ** 2;
      if (d < distance) {
        best = { lng: wrap(x + f * wrap(u - x)), lat: y + f * dy, segmentIndex, method: 'manual' };
        distance = d;
      }
    }
  }
  return best;
}

/** Keep thumbnail metadata local. Read only JPEG headers, not GPS tags or photo pixels. */
export async function readJpegCaptureTime(file: Blob): Promise<Required<CaptureTime> | null> {
  const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer);
  for (let p = 2; p < bytes.length;) {
    if (bytes[p++] !== 0xff) return null;
    while (bytes[p] === 0xff) p++;
    const marker = bytes[p++];
    if (marker == null || marker === 0xda || marker === 0xd9 || p + 2 > bytes.length) break;
    const length = view.getUint16(p);
    if (length < 2 || p + length > bytes.length) break;
    if (marker === 0xe1 && length >= 16 && [69, 120, 105, 102, 0, 0].every((v, i) => bytes[p + 2 + i] === v)) {
      return readExifTiff(new DataView(bytes.buffer, p + 8, length - 8));
    }
    p += length;
  }
  return null;
}

function readExifTiff(tiff: DataView): Required<CaptureTime> | null {
  const order = tiff.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  const u16 = (p: number) => tiff.getUint16(p, le);
  const u32 = (p: number) => tiff.getUint32(p, le);
  if (u16(2) !== 42) return null;
  const entry = (ifd: number, tag: number) => {
    if (ifd < 8 || ifd + 2 > tiff.byteLength) return null;
    const count = u16(ifd);
    if (ifd + 2 + 12 * count > tiff.byteLength) return null;
    for (let n = 0, p = ifd + 2; n < count; n++, p += 12)
      if (u16(p) === tag) return p;
    return null;
  };
  const pointer = entry(u32(4), 0x8769);
  if (pointer == null || u16(pointer + 2) !== 4 || u32(pointer + 4) !== 1) return null;
  const exif = u32(pointer + 8);
  const ascii = (tag: number, len: number) => {
    const p = entry(exif, tag);
    if (p == null || u16(p + 2) !== 2 || u32(p + 4) !== len) return null;
    const offset = u32(p + 8);
    if (offset < 8 || offset + len > tiff.byteLength || tiff.getUint8(offset + len - 1) !== 0) return null;
    return String.fromCharCode(...new Uint8Array(tiff.buffer, tiff.byteOffset + offset, len - 1));
  };
  const dateTimeOriginal = ascii(0x9003, 20);
  const offsetTimeOriginal = ascii(0x9011, 7);
  return dateTimeOriginal && offsetTimeOriginal ? { dateTimeOriginal, offsetTimeOriginal } : null;
}
