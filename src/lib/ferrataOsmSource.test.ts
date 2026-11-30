import { describe, expect, it } from 'vitest';
import { nearbyFerrataSourceLines, parseFerrataOsmSource } from './ferrataOsmSource';
function fixture(){
  return {type:'FeatureCollection',features:Array.from({length:1243},(_,i)=>({
    type:'Feature',
    properties:{sourceId:'osm:way:'+(i+1),nameOriginal:i?'':'',
      qualityGate:'G0',sourceOnly:true,routingAllowed:false},
    geometry:{type:'LineString',coordinates:[[11.7,46.5],[11.701,46.501]]},
  }))};
}
describe('national OSM ferrata G0 source overlay',()=>{
  it('preserves all 1243 exact OSM way IDs and original lines',()=>{
    const rows=parseFerrataOsmSource(fixture());
    expect(rows).toHaveLength(1243);
    expect(rows[0].slug).toBe('osm:way:1');
    expect(rows[0].coordinates).toEqual([[11.7,46.5],[11.701,46.501]]);
    expect(rows[0].name).toContain('Tratto OSM');
  });
  it('never accepts a routing-capable or promoted G1/G2 line',()=>{
    const d=fixture();d.features[0].properties.routingAllowed=true;
    expect(()=>parseFerrataOsmSource(d)).toThrow();
    d.features[0].properties.routingAllowed=false;
    d.features[0].properties.qualityGate='G2';
    expect(()=>parseFerrataOsmSource(d)).toThrow();
  });
  it('rejects duplicate source identities, incorrect shapes and missing ways',()=>{
    const d=fixture();d.features[1].properties.sourceId=d.features[0].properties.sourceId;
    expect(()=>parseFerrataOsmSource(d)).toThrow();
    d.features[1].properties.sourceId='osm:way:2';
    d.features[1].geometry.coordinates=[[100,40],[110,44]];
    expect(()=>parseFerrataOsmSource(d)).toThrow();
    d.features.pop();expect(()=>parseFerrataOsmSource(d)).toThrow();
  });
  it('finds only mapped nearby lines without building synthetic route links',()=>{
    const lines=parseFerrataOsmSource(fixture());
    expect(nearbyFerrataSourceLines(lines,{lat:46.5005,lng:11.7005},150)).toHaveLength(18);
    expect(nearbyFerrataSourceLines(lines,{lat:46.8,lng:12.7},150)).toEqual([]);
    expect(nearbyFerrataSourceLines(lines,{lat:46.5005,lng:11.7005},0)).toEqual([]);
    const crossing=[{slug:'osm:way:1234',name:'Fonte OSM',coordinates:[[11.68,46.5],[11.72,46.5]]}];
    expect(nearbyFerrataSourceLines(crossing,{lat:46.5,lng:11.7},40)).toHaveLength(1);
    expect(nearbyFerrataSourceLines(crossing,{lat:46.6,lng:11.7},40)).toHaveLength(0);
  });

});
