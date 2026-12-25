import { describe, it, expect } from 'vitest';
import type { Route } from '../types';
import { routeEffortTag, routePresentationCategory, routePhysicalEffort } from './routeClassification';
import { trailMood } from './routeEditorial';
const example=(over:Partial<Route>={}):Route=>({
  slug:'test',name:'Sentiero 12',venueSlugs:[],distanceM:6000,gainM:300,lossM:200,
  elevationAvailable:true,loop:false,coordinates:[[12,46,1000],[12.03,46.04,1300]],
  source:'curated',activity:'hike',...over,
});
describe('Catalogazione cauta senza modificare l’importatore',()=>{
  it('riconosce le ferrate dai dati espliciti e dai nomi come indizio',()=>{
    expect(routePresentationCategory(example({activity:'ferrata'})).kind).toBe('ferrata');
    expect(routePresentationCategory(example({viaFerrataScale:'3+'})).evidence).toBe('catalogued');
    expect(routePresentationCategory(example({name:'Via Ferrata delle Aquile'})).evidence).toBe('inferred');
  });
  it('non equipara un EEA o poche corde fisse a una ferrata verificata',()=>{
    expect(routePresentationCategory(example({caiDifficulty:'EEA'})).kind).toBe('attrezzato');
    expect(routePresentationCategory(example({caiDifficulty:'EE'})).kind).toBe('escursione');
    expect(routePresentationCategory(example({name:'Sentiero attrezzato degli Alpini'})).kind).toBe('attrezzato');
  });
  it('non confonde fatica fisica e difficoltà tecnica',()=>{
    const strenuous=example({distanceM:18000,gainM:1230,caiDifficulty:'E'});
    expect(routePhysicalEffort(strenuous).level).toBe('demanding');
    expect(routePhysicalEffort(strenuous).explanation).toContain('salita');
    expect(routePresentationCategory(strenuous).kind).toBe('escursione');
  });
  it('mantiene il bollino fisico indipendente dalla scala tecnica',()=>{
    const route=example({distanceM:9000,gainM:870});
    expect(routeEffortTag({...route,caiDifficulty:'E'})?.name).toBe('STRATTONA');
    expect(routeEffortTag({...route,caiDifficulty:'EE'})?.name).toBe('STRATTONA');
    expect(routeEffortTag(example({distanceM:7000,gainM:300}))?.name).toBe('NON SPIANA');
    expect(routeEffortTag(example())?.name).toBe('MERENDEROS');
  });
  it('non attribuisce un bollino rassicurante a dati incompleti o alla sola ferrata',()=>{
    expect(routeEffortTag(example({elevationAvailable:false,gainM:0}))).toBeNull();
    expect(routeEffortTag(example({activity:'ferrata'}))).toBeNull();
    expect(routeEffortTag(example({distanceM:20000,elevationAvailable:false,gainM:0}))?.detail).toContain('almeno elevato');
  });
  it('non tratta un dislivello non disponibile come 0 metri reali',()=>{
    const missing=routePhysicalEffort(example({elevationAvailable:false,gainM:0,distanceM:10000}));
    expect(missing.gainM).toBeNull();
    expect(missing.explanation).toMatch(/parziale/);
    expect(missing.level).toBe('unknown');
  });
  it('non presenta una breve traccia senza dislivello come facile o merenderos',()=>{
    const incomplete=example({distanceM:4000,gainM:0,elevationAvailable:false,caiDifficulty:'E'});
    expect(routePhysicalEffort(incomplete).level).toBe('unknown');
    expect(trailMood(incomplete).label).toContain('CAI E');
    expect(trailMood(incomplete).quip).toBeNull();
  });
  it('una dimensione molto impegnativa resta evidente anche se l’altra manca',()=>{
    const long=example({distanceM:20000,gainM:0,elevationAvailable:false});
    expect(routePhysicalEffort(long).level).toBe('demanding');
    expect(trailMood(long).quip).toBe('GAMBE IN SCIOPERO');
  });
  it('non ricava un grado ferrata da numeri inseriti in testo ambiguo',()=>{
    expect(trailMood(example({activity:'ferrata',viaFerrataScale:'K3'})).quip).toBe('AVAMBRACCI IN LEASING');
    expect(trailMood(example({activity:'ferrata',viaFerrataScale:'Nota informale livello 3'})).quip)
      .toBe('GRADO IN LATITANZA');
  });
});
