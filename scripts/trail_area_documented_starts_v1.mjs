import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PILOT_SLUGS = ['tappa-si-b04', 'tappa-si-c18n', 'tappa-si-c19n', 'tappa-si-c21n'];
const distance = (a, b) => {
  const rad = Math.PI / 180;
  const h = Math.sin((b[1] - a[1]) * rad / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((b[0] - a[0]) * rad / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
};
const point = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
  Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const equalName = (a, b) => typeof a === 'string' && typeof b === 'string' &&
  a.trim().normalize('NFC').toLowerCase() === b.trim().normalize('NFC').toLowerCase();

/** Uses only published local facts. GPX endpoints check direction; neither endpoint supplies the map point. */
export function documentedStageStarts(trekking, places, readGeometry) {
  const project = trekking.projects.find(trek => trek.slug === 'sentiero-italia');
  return PILOT_SLUGS.map(slug => {
    const matches = (project?.documentedStages ?? []).filter(stage => stage.slug === slug);
    const stage = matches.length === 1 ? matches[0] : null;
    const source = 'https://sentieroitalia.cai.it/track/' + slug.slice(6) + '/';
    const path = '/data/trekking-tracks/sentiero-italia/' + slug + '.json';
    const starts = stage?.accommodations?.filter(entry => entry.role === 'stage_start') ?? [];
    const start = starts.length === 1 ? starts[0] : null;
    const placeSlug = start?.verifiedAtlasPlaceLink?.match(/^\/rifugi\/[a-z\d-]+-(osm-[nw]-\d+)\/$/)?.[1];
    const linked = placeSlug ? places.places.filter(p => p.kind === 'rifugio' && p.slug === placeSlug) : [];
    const place = linked.length === 1 ? linked[0] : null;
    if (!stage || stage.type !== 'source_published_stage' || stage.sourceUrl !== source ||
        stage.geometryPath !== path || stage.quality?.sourceGpxGeometryValidated !== true ||
        stage.quality?.stageIdentitySourceDocumented !== true || start?.sourceUrl !== source ||
        start?.identityMatchingRule !== 'exact_unique_official_place_name' || !place ||
        !equalName(stage.from, start.name) || !equalName(stage.from, place.name)) {
      throw new Error('Partenza non riconciliata: ' + slug);
    }
    const geometry = readGeometry(path.slice('/data/'.length));
    const first = geometry.parts?.[0]?.[0], last = geometry.parts?.at(-1)?.at(-1);
    const at = [place.lng, place.lat];
    if (geometry.sourceStageId !== stage.sourceStageId || geometry.sourceUrl !== source ||
        ![first, last, at].every(point) || distance(at, first) > 100 || distance(at, last) <= 100) {
      throw new Error('Direzione della tappa non verificabile: ' + slug);
    }
    return {slug, label: stage.from, code: stage.sourceStageId, source, lng: place.lng, lat: place.lat};
  });
}
export function readDocumentedStageStarts(root) {
  const parse = path => JSON.parse(readFileSync(join(root, path), 'utf8'));
  return documentedStageStarts(parse('trekking-projects.json'), parse('alpine-places.json'), parse);
}
