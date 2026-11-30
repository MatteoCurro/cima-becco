import {describe,expect,it} from 'vitest';
import {resolveCuratedClimbingFact,climbingContextHint} from './climbingFactContext';
import type {CuratedClimbingRow,CuratedFactProvenance} from './climbingCurated';
const source=(name:string):CuratedFactProvenance=>({
  sourceProvider:'osm',sourceUrl:'https://www.openstreetmap.org/node/'+name,
  sourceEntityId:'osm:node:'+name,method:'exact_source_tag',
});
const data:CuratedClimbingRow[]=[
  {id:'cragguide:site:one',kind:'site',name:'Parete del Sole',parentId:null,
    sourceProvider:'cragguide',sourceOnly:false,sourceUrl:'https://crag.guide/crags/1',
    rockTypeReported:'calcare',boltingTypeReported:'resinati',
    orientationReported:'SO',accessReported:'Accesso da verificare',
    factProvenance:{
      rockTypeReported:source('1'),boltingTypeReported:source('2'),
      orientationReported:source('3'),accessReported:source('4'),
    }},
  {id:'cragguide:sector:two',kind:'sector',name:'Settore Est',
    parentId:'cragguide:site:one',sourceProvider:'cragguide',sourceOnly:false,
    sourceUrl:'https://crag.guide/crags/1',
    orientationReported:'E',factProvenance:{orientationReported:source('5')}},
  {id:'cragguide:route:three',kind:'route',name:'Via Blu',
    parentId:'cragguide:sector:two',sourceProvider:'cragguide',sourceOnly:false,
    sourceUrl:'https://crag.guide/crags/1',
    boltsCountReported:12,gradeReported:'6b+',
    factProvenance:{boltsCountReported:source('6')}},
];
describe('M4 source-qualified inheritance — no invented route facts',()=>{
  const [site,sector,route]=data;
  it('keeps sector values explicit and stronger than parent values',()=>{
    const r=resolveCuratedClimbingFact(sector,data,'orientationReported');
    expect(r.status).toBe('explicit');expect(r.value).toBe('E');
    expect(r.source?.sourceEntityId).toBe('osm:node:5');
    expect(r.scope).toBe('entity');
  });
  it('carries site geology to route as labeled AREA context, not route measurement',()=>{
    const r=resolveCuratedClimbingFact(route,data,'rockTypeReported');
    expect(r.status).toBe('inherited_context');
    expect(r.value).toBe('calcare');
    expect(r.inheritedFrom).toBe(site.id);
    expect(r.source?.sourceEntityId).toBe('osm:node:1');
    expect(r.scope).toBe('area_context');
    expect(climbingContextHint(r)).toContain('non verificato per la via');
  });
  it('never inherits bolting type, access permissions, grade, bolts or route length',()=>{
    expect(resolveCuratedClimbingFact(route,data,'boltingTypeReported').status).toBe('unknown');
    expect(resolveCuratedClimbingFact(route,data,'accessReported').status).toBe('unknown');
    expect(resolveCuratedClimbingFact(route,data,'gradeReported').value).toBeNull();
    expect(resolveCuratedClimbingFact(route,data,'lengthReportedM').value).toBeNull();
    expect(resolveCuratedClimbingFact(route,data,'boltsCountReported').value).toBe(12);
    expect(resolveCuratedClimbingFact(sector,data,'boltingTypeReported').scope).toBe('area_context');
  });
  it('never mistakes missing metadata for a source-verified fact',()=>{
    const unknownRoute={...route,rockTypeReported:'granito'} as CuratedClimbingRow;
    const r=resolveCuratedClimbingFact(unknownRoute,data,'rockTypeReported');
    expect(r.value).toBe('calcare');
    expect(r.status).toBe('inherited_context');
    expect(resolveCuratedClimbingFact(route,data,'pitchesReported').value).toBeNull();
  });
  it('terminates on cyclic or unknown parents',()=>{
    const one={...site,rockTypeReported:undefined,factProvenance:undefined,
      parentId:route.id};
    expect(resolveCuratedClimbingFact(route,[one,sector,route],'rockTypeReported').status)
      .toBe('unknown');
    expect(resolveCuratedClimbingFact({...route,parentId:'missing'},data,'rockTypeReported').status)
      .toBe('unknown');
  });
});
