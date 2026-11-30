import {describe,expect,it} from 'vitest';
import {parseCuratedClimbing} from './climbingCurated';

const orientation={
  sourceProvider:'osm',sourceUrl:'https://www.openstreetmap.org/node/991',
  sourceEntityId:'osm:node:991',method:'exact_source_tag',
  observedAt:'2026-11-30',sourceLicense:'ODbL-1.0',
};
const site={
  id:'cragguide:site:one',kind:'site',name:'Parete Sole',parentId:null,
  sourceProvider:'cragguide',sourceUrl:'https://crag.guide/crags/1',
  sourceOnly:false,point:{lat:45.4,lon:11.7,method:'source',role:'site_reference'},
  orientationReported:'SO',factProvenance:{orientationReported:orientation},
};
const route={
  id:'cragguide:route:two',kind:'route',name:'Via Blu',
  parentId:site.id,sourceProvider:'cragguide',
  sourceUrl:'https://crag.guide/crags/1',sourceOnly:false,
  gradeReported:'6b',gradeSystemReported:'french',
};
const payload={
  schema:'cimabecco.climbing-curated-public.v1',
  qualityGate:'G1',publicationEnabled:true,seoIndexable:false,
  individualSeoPagesEnabled:false,records:[site,route],
  heldForPrivateReviewCount:0,counts:{site:1,route:1},
};
describe('M4 new per-field G1 source contract',()=>{
  it('accepts explicit orientation with exact provenance and no new geometries',()=>{
    const parsed=parseCuratedClimbing(payload);
    expect(parsed.records[0].factProvenance?.orientationReported?.observedAt).toBe('2026-11-30');
    expect(parsed.records[1].gradeReported).toBe('6b');
    expect(parsed.records[1].point).toBeUndefined();
  });
  it('rejects unsourced orientation and source-less access/permission claims',()=>{
    expect(()=>parseCuratedClimbing({...payload,
      records:[{...site,factProvenance:undefined},route]})).toThrow();
    expect(()=>parseCuratedClimbing({...payload,
      records:[{...site,accessReported:'Sempre aperta'},route]})).toThrow();
  });
  it('rejects broken source URLs and invalid observation metadata',()=>{
    expect(()=>parseCuratedClimbing({...payload,records:[{
      ...site,factProvenance:{orientationReported:{...orientation,sourceUrl:'http://unsafe.test'}},
    },route]})).toThrow();
    expect(()=>parseCuratedClimbing({...payload,records:[{
      ...site,factProvenance:{orientationReported:{...orientation,observedAt:'ieri'}},
    },route]})).toThrow();
  });
});
