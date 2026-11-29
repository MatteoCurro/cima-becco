import {describe,expect,it} from 'vitest';
import historic from '../../public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json';
import {verifyVieferrateSourceCensus} from './ferrataVieferrateSources';

describe('VieFerrate complete source-only catalogue',()=>{
  it('retains 249 immutable source documents but never canonical ferrata identities',()=>{
    const docs=verifyVieferrateSourceCensus(historic);
    expect(docs).toHaveLength(249);
    expect(new Set(docs.map(d=>d.sourceId)).size).toBe(249);
    expect(docs.every(d=>d.qualityGate==='G0'&&!d.physicalFerrataIdentityVerified&&
      !d.hasGeographicPoint)).toBe(true);
    expect(docs.every(d=>d.url.startsWith('https://www.vieferrate.it/pag-relazioni/'))).toBe(true);
  });
  it('rejects missing source rows and improperly indexable G0 releases',()=>{
    const bad=structuredClone(historic);
    bad.records.pop();
    expect(()=>verifyVieferrateSourceCensus(bad)).toThrow();
    const indexable=structuredClone(historic);
    indexable.seoIndexable=true;
    expect(()=>verifyVieferrateSourceCensus(indexable)).toThrow();
  });
  it('rejects invented geolocations and source-ID collisions',()=>{
    const bad=structuredClone(historic);
    (bad.records[0] as {geo: unknown}).geo={lat:46.5,lng:11.7};
    expect(()=>verifyVieferrateSourceCensus(bad)).toThrow();
    const duplicate=structuredClone(historic);
    duplicate.records[1].sourceId=duplicate.records[0].sourceId;
    expect(()=>verifyVieferrateSourceCensus(duplicate)).toThrow();
  });
});
