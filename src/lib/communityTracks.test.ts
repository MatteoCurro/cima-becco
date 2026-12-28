import {describe,expect,it,vi} from 'vitest';
vi.mock('./api',()=>({supabase:{}}));
vi.mock('./routeTiles',()=>({loadRouteViewport:vi.fn()}));
import {atlasRouteReference,communityTrackSegments,displayCommunityTitle,suggestCommunityRoute,trimCommunityGpx,trimCommunityGpxByIndices} from './communityTracks';
import {loadRouteViewport} from './routeTiles';
import {totalDistanceM} from './elevation';
describe('GPX community',()=>{
 it('rende leggibili i nomi tecnici senza cambiare i titoli scelti',()=>{
  expect(displayCommunityTitle('passo-valles-forcella-venegia')).toBe('Passo valles forcella venegia');
  expect(displayCommunityTitle('Traversata delle Pale')).toBe('Traversata delle Pale');
 });
 it('conserva i segmenti separati senza inventare tratti di collegamento',()=>{
  const xml='<gpx><trk><trkseg><trkpt lat="46" lon="12"/><trkpt lat="46.1" lon="12.1"/></trkseg><trkseg><trkpt lat="47" lon="13"/><trkpt lat="47.1" lon="13.1"/></trkseg></trk></gpx>';
  const tracks=communityTrackSegments(xml,'Test');expect(tracks).toHaveLength(2);expect(tracks[0].coordinates).toHaveLength(2);expect(tracks[1].coordinates[0][1]).toBe(47);expect(tracks[0].elevationAvailable).toBe(false);
 });
 it('rifiuta coordinate assenti e fuori intervallo',()=>{
  expect(()=>communityTrackSegments('<gpx><trk><trkseg><trkpt lon="12"/><trkpt lat="46" lon="13"/></trkseg></trk></gpx>','Test')).toThrow();
  expect(()=>communityTrackSegments('<gpx><trk><trkseg><trkpt lat="91" lon="12"/><trkpt lat="46" lon="13"/></trkseg></trk></gpx>','Test')).toThrow();
 });
 it('taglia il GPX originale conservando i dati dei punti rimasti ed elimina i waypoint',()=>{
  const xml='<gpx><wpt lat="46" lon="12"/><trk><trkseg><trkpt lat="46" lon="12"><time>2026-01-01T10:00:00Z</time></trkpt><trkpt lat="46.1" lon="12"><time>2026-01-01T11:00:00Z</time></trkpt><trkpt lat="46.2" lon="12"><time>2026-01-01T12:00:00Z</time></trkpt><trkpt lat="46.3" lon="12"><time>2026-01-01T13:00:00Z</time></trkpt></trkseg></trk></gpx>';
  const result=trimCommunityGpx(xml,[.34,1]);expect(result).toContain('11:00:00Z');expect(result).toContain('13:00:00Z');expect(result).not.toContain('10:00:00Z');expect(result).not.toContain('<wpt');
 });
 it('taglia sugli indici selezionati mantenendo i dati originali',()=>{
  const xml='<gpx><trk><trkseg><trkpt lat="46" lon="12"><time>prima</time></trkpt><trkpt lat="46.1" lon="12"><time>inizio</time></trkpt><trkpt lat="46.2" lon="12"><extensions><x>dato</x></extensions></trkpt><trkpt lat="46.3" lon="12"><time>dopo</time></trkpt></trkseg></trk></gpx>';
  const result=trimCommunityGpxByIndices(xml,[1,2]);expect(result).toContain('inizio');expect(result).toContain('<x>dato</x>');expect(result).not.toContain('prima');expect(result).not.toContain('dopo');expect(communityTrackSegments(result,'Test')[0].coordinates).toHaveLength(2);expect(()=>trimCommunityGpxByIndices(xml,[2,2])).toThrow();
 });
 it('propone solo una corrispondenza geometrica univoca',async()=>{
  const [route]=communityTrackSegments('<gpx><trk><trkseg><trkpt lat="46" lon="12"/><trkpt lat="46.01" lon="12"/><trkpt lat="46.02" lon="12"/></trkseg></trk></gpx>','Test');
  const candidate={...route,slug:'osm-hiking-1',source:'curated' as const,distanceM:totalDistanceM(route.coordinates)};
  vi.mocked(loadRouteViewport).mockResolvedValueOnce({status:'ready',routes:[candidate]});
  expect((await suggestCommunityRoute([route]))?.slug).toBe('osm-hiking-1');
  vi.mocked(loadRouteViewport).mockResolvedValueOnce({status:'ready',routes:[candidate,{...candidate,slug:'osm-hiking-2'}]});
  expect(await suggestCommunityRoute([route])).toBeNull();
 });
 it('riconosce i link Atlante senza accettare siti estranei',()=>{
  expect(atlasRouteReference('https://www.cimabecco.it/route/osm-hiking-123/')).toBe('osm-hiking-123');
  expect(atlasRouteReference('https://www.cimabecco.it/#route/osm-hiking-123')).toBe('osm-hiking-123');
  expect(()=>atlasRouteReference('https://example.com/route/osm-hiking-123/')).toThrow();
 });
});
