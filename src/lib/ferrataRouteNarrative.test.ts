import {describe,it,expect} from 'vitest';
import type {Route} from '../types';
import {ferrataRouteNarrative} from './ferrataRouteNarrative';

const route=(overrides:Partial<Route>={}):Route=>({
  slug:'ferrata-prova',name:'Via ferrata prova',source:'curated',activity:'ferrata',
  country:'Italy',coordinates:[[12.15,46.55,1750],[12.16,46.56,1900]],
  venueSlugs:[],distanceM:2700,gainM:380,lossM:200,loop:false,
  ...overrides,
} as Route);
describe('narrativa ferrate da metadati',()=>{
  it('contestualizza solo fatti documentati e distingue il GPX dal tratto tecnico',()=>{
    const text=ferrataRouteNarrative(route({viaFerrataScale:'C',trailRef:'405'}));
    expect(text).toContain('2,7 km');
    expect(text).toContain('380 m');
    expect(text).toContain('C, senza conversioni');
    expect(text).toContain('segnavia registrato è 405');
    expect(text).toContain('non rappresenta necessariamente');
  });
  it('non inventa quota, dislivello, scala o attacco in assenza dei dati',()=>{
    const text=ferrataRouteNarrative(route({distanceM:0,gainM:0,elevationAvailable:false,viaFerrataScale:undefined,trailRef:undefined}));
    expect(text).not.toContain('0 km');
    expect(text).not.toContain('dislivello positivo');
    expect(text).not.toContain('Il valore tecnico');
    expect(text).toContain('non documenta lo stato');
  });
  it('non promuove i nomi evocativi a identità tecnica verificata',()=>{
    const text=ferrataRouteNarrative(route({activity:'hike',name:'Ferrata ipotetica',viaFerrataScale:undefined}));
    expect(text).toContain('senza una verifica tecnica definitiva');
  });
  it('ignora i percorsi escursionistici che non sono attrezzati',()=>{
    expect(ferrataRouteNarrative(route({activity:'hike',name:'Sentiero di prova',viaFerrataScale:undefined}))).toBe('');
  });
});
