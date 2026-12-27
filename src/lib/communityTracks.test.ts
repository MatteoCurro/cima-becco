import {describe,expect,it,vi} from 'vitest';
vi.mock('./api',()=>({supabase:{}}));
import {atlasRouteReference,communityTrackSegments} from './communityTracks';
describe('GPX community',()=>{
 it('conserva i segmenti separati senza inventare tratti di collegamento',()=>{
  const xml='<gpx><trk><trkseg><trkpt lat="46" lon="12"/><trkpt lat="46.1" lon="12.1"/></trkseg><trkseg><trkpt lat="47" lon="13"/><trkpt lat="47.1" lon="13.1"/></trkseg></trk></gpx>';
  const tracks=communityTrackSegments(xml,'Test');expect(tracks).toHaveLength(2);expect(tracks[0].coordinates).toHaveLength(2);expect(tracks[1].coordinates[0][1]).toBe(47);expect(tracks[0].elevationAvailable).toBe(false);
 });
 it('rifiuta coordinate assenti e fuori intervallo',()=>{
  expect(()=>communityTrackSegments('<gpx><trk><trkseg><trkpt lon="12"/><trkpt lat="46" lon="13"/></trkseg></trk></gpx>','Test')).toThrow();
  expect(()=>communityTrackSegments('<gpx><trk><trkseg><trkpt lat="91" lon="12"/><trkpt lat="46" lon="13"/></trkseg></trk></gpx>','Test')).toThrow();
 });
 it('riconosce i link Atlante senza accettare siti estranei',()=>{
  expect(atlasRouteReference('https://www.cimabecco.it/route/osm-hiking-123/')).toBe('osm-hiking-123');
  expect(atlasRouteReference('https://www.cimabecco.it/#route/osm-hiking-123')).toBe('osm-hiking-123');
  expect(()=>atlasRouteReference('https://example.com/route/osm-hiking-123/')).toThrow();
 });
});
