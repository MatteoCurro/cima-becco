import {describe,expect,it} from 'vitest';
import {parseClimbingSourceCensus,climbingSourceKindLabel} from './climbingSourceCensus';

const SAMPLE={
  schemaVersion:1,releaseChannel:'CLIMBING_SOURCE_CENSUS_MAP_G0_V1',
  sourceOnlyCatalogue:true,mapVisible:true,seoIndexable:false,
  individualPagesAllowed:false,isPublishedG1:false,isPublishedG2:false,
  recordCount:1,generatedAt:'2026-11-29T06:00:00+00:00',
  records:[{
    id:'osm:node:1001',kind:'crag',name:'Placche test',
    lat:45.9,lng:10.9,
    sourceProvider:'osm',sourceUrl:'https://www.openstreetmap.org/node/1001',
    sourceLicence:'ODbL-1.0',pointMethod:'osm_node',
    qualityGate:'G0',sourceOnly:true,previewOnly:true,
    individualPageAllowed:false,seoIndexable:false,
    accessVerified:false,hierarchyVerified:false,geometryVerified:false,
    routesCountReported:12,
  }],
} as const;

describe('climbing G0 map source data gate',()=>{
  it('loads one verified source record without creating canonical pages',()=>{
    const parsed=parseClimbingSourceCensus(SAMPLE);
    expect(parsed.recordCount).toBe(1);
    expect(parsed.records[0].sourceUrl).toBe('https://www.openstreetmap.org/node/1001');
    expect(parsed.records[0].individualPageAllowed).toBe(false);
    expect(climbingSourceKindLabel(parsed.records[0].kind)).toBe('Falesia');
  });
  it('denies any G1/G2 or SEO promotion flag',()=>{
    for(const mutation of [
      {isPublishedG1:true},{isPublishedG2:true},
      {seoIndexable:true},{individualPagesAllowed:true},
      {releaseChannel:'OTHER_CHANNEL'},
    ]){
      expect(parseClimbingSourceCensus({...SAMPLE,...mutation}).recordCount).toBe(0);
    }
  });
  it('rejects duplicates, fabricated access and incomplete geo',()=>{
    const rec=SAMPLE.records[0];
    expect(parseClimbingSourceCensus({...SAMPLE,recordCount:2,records:[rec,rec]}).recordCount).toBe(0);
    expect(parseClimbingSourceCensus({...SAMPLE,records:[{...rec,accessVerified:true}]}).recordCount).toBe(0);
    expect(parseClimbingSourceCensus({...SAMPLE,records:[{...rec,lat:55}]}).recordCount).toBe(0);
  });
  it('rejects untrusted URLs',()=>{
    expect(parseClimbingSourceCensus({...SAMPLE,records:[
      {...SAMPLE.records[0],sourceUrl:'https://fake.example.org/node/1001'}
    ]}).recordCount).toBe(0);
  });
  it('rejects incorrect count and invalid payload',()=>{
    expect(parseClimbingSourceCensus({...SAMPLE,recordCount:3}).recordCount).toBe(0);
    expect(parseClimbingSourceCensus(null).recordCount).toBe(0);
  });
});
