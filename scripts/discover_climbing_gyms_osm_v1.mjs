/**
 * Offline audit for an Italian Overpass snapshot, prepared upstream and reviewed for source terms.
 * Outputs candidates only; never writes to public/data and never creates gym records.
 * Query shape: sport=climbing and either sports-centre / sports-hall / fitness-centre
 * or indoor=yes / climbing:indoor=yes; obtain node positions and way centres via out center.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const values = input => typeof input === 'string' ? input.toLowerCase().split(';').map(x=>x.trim()) : [];
const NEUTRAL_FACILITIES = new Set(['sports_centre','sports_hall','fitness_centre']);
const INACTIVE = new Set(['disused','abandoned','demolished','removed','proposed','construction']);

export function candidateReport(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.elements) || snapshot.remark)
    throw Error('Snapshot OSM assente, incompleto o con errori: non pubblicare nulla');
  const candidates = new Map();
  const counts = { read: snapshot.elements.length, duplicates: 0, rejected: 0, noPoint: 0 };
  for (const entry of snapshot.elements) {
    const t = entry?.tags ?? {};
    const sport = values(t.sport);
    const indoor = t.indoor === 'yes' || t['climbing:indoor'] === 'yes';
    const artificialFacility = NEUTRAL_FACILITIES.has(t.leisure);
    const inactive = Object.keys(t).some(k => [...INACTIVE].some(prefix=>k.startsWith(prefix+':'))) ||
      [...INACTIVE].some(k=>t[k]==='yes') || INACTIVE.has(t.leisure);
    const outdoorRock = t.natural === 'cliff' || t.natural === 'rock' ||
      values(t.climbing).some(x => ['crag','route','boulder','area','sector'].includes(x)) ||
      t['climbing:rock'] === 'yes' || t.indoor === 'no' || t['climbing:indoor'] === 'no';
    if (!entry || !['node','way','relation'].includes(entry.type) ||
      !Number.isSafeInteger(entry.id) || entry.id <= 0 || !sport.includes('climbing') ||
      (!indoor && !artificialFacility) || outdoorRock || inactive || (typeof t.name !== 'string' || !t.name.trim())) {
      counts.rejected++;
      continue;
    }
    const objectId = entry.type + '/' + entry.id;
    if (candidates.has(objectId)) { counts.duplicates++; continue; }
    const p = entry.type === 'node' ? entry : entry.center;
    const point = p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ?
      {lat:p.lat,lng:p.lon,kind:entry.type==='node'?'node':'osm_feature_center'} : null;
    if (!point) counts.noPoint++;
    candidates.set(objectId, {
      name:t.name.trim(), address:[t['addr:street'],t['addr:housenumber'],t['addr:city']].filter(Boolean).join(' ') || null,
      website:t['contact:website'] || t.website || null, explicitIndoor:indoor, geometry:point,
      candidateOnly:true, source:'https://www.openstreetmap.org/'+objectId,
    });
  }
  return {source:'OpenStreetMap',license:'ODbL',attribution:'© OpenStreetMap contributors',
    counts:{...counts,candidates:candidates.size,published:0},
    candidates:[...candidates.values()].sort((a,b)=>a.source.localeCompare(b.source))};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Usage: node scripts/discover_climbing_gyms_osm_v1.mjs snapshot.json > gym-candidates.json');
  const output = candidateReport(JSON.parse(readFileSync(process.argv[2], 'utf8')));
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
}
