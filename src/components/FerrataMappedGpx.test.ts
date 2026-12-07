// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {ferrataTrackSegments} from './FerrataMappedGpx';

const pt=(lat:string,lon:string)=>'<trkpt lat="'+lat+'" lon="'+lon+'"/>';
const gpx=(...segments:string[])=>'<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk>'+
  segments.map(segment=>'<trkseg>'+segment+'</trkseg>').join('')+'</trk></gpx>';

describe('Ferrata PAT map geometry',()=>{
  it('retains the original coordinate order and never joins separated GPX segments',()=>{
    const input=gpx(pt('45.9','10.8')+pt('45.91','10.82'),pt('46.21','11.3')+pt('46.22','11.32'));
    expect(ferrataTrackSegments(input,4)).toEqual([
      [[10.8,45.9,0],[10.82,45.91,0]],
      [[11.3,46.21,0],[11.32,46.22,0]],
    ]);
    expect(ferrataTrackSegments(input,3)).toBeNull();
  });
  it('fails closed on bad coordinates, single/identical points, empty tracks and bad XML',()=>{
    expect(ferrataTrackSegments(gpx(pt('','10.8')+pt('45.91','10.82')),2)).toBeNull();
    expect(ferrataTrackSegments(gpx(pt('45.9','10.8')),1)).toBeNull();
    expect(ferrataTrackSegments(gpx(pt('45.9','10.8')+pt('45.9','10.8')),2)).toBeNull();
    expect(ferrataTrackSegments(gpx(),0)).toBeNull();
    expect(ferrataTrackSegments('<gpx>',2)).toBeNull();
  });
});
