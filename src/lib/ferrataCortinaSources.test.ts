import {describe,expect,it} from 'vitest';
import identities from '../../data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json';
import facts from '../../data/snapshots/ferrata-cortina-official-tour-facts-2026-11-29-g0.json';
import {cortinaSourceDocuments,verifyCortinaSourceDocs} from './ferrataCortinaSources';

const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
describe('Cortina: 26 G0 source-document views and zero inferred ferrata identities',()=>{
  it('cross-checks exactly all 26 real official first-party pages',()=>{
    const docs=verifyCortinaSourceDocs(identities,facts);
    expect(docs).toHaveLength(26);
    expect(cortinaSourceDocuments).toHaveLength(26);
    expect(new Set(docs.map(d=>d.sourceUrl)).size).toBe(26);
    expect(docs.filter(d=>d.tourKind==='named_ferrata_tour_g0')).toHaveLength(22);
    expect(docs.filter(d=>d.tourKind==='equipped_trail_g0')).toHaveLength(3);
    expect(docs.filter(d=>d.tourKind==='composite_tour_g0')).toHaveLength(1);
  });
  it('keeps unknown metric null, never an invented zero',()=>{
    const docs=cortinaSourceDocuments;
    expect(docs.find(d=>d.slug==='via-ferrata-vandelli')?.gainM).toBeNull();
    expect(docs.find(d=>d.slug==='via-ferrata-ra-bujela')?.lossM).toBeNull();
    expect(docs.find(d=>d.slug==='via-ferrata-tomaselli')?.durationMin).toBe(360);
    expect(docs.find(d=>d.slug==='via-ferrata-tomaselli')?.startAsText).toBe('Rifugio Lagazuoi');
  });
  it('never promotes a bibliography row to routable or geolocated ferrata G1/G2',()=>{
    expect(cortinaSourceDocuments.every(d=>d.kind==='source_document'&&
      d.qualityGate==='G0'&&!d.seoIndexable&&!d.routingAllowed&&
      !d.technicalGradeVerified&&d.geo===null&&
      d.technicalEntryPoint===null&&d.technicalExitPoint===null&&
      d.technicalFerrataGeometry===null)).toBe(true);
    expect(cortinaSourceDocuments.some(d=>d.namedPlaceMentions.length>=4)).toBe(true);
    expect(cortinaSourceDocuments.every(d=>d.namedPlaceMentions.every(x=>
      !x.atlasIdentityVerified&&!x.accessVerified))).toBe(true);
  });
  it('rejects mismatched source ID, duplicate name, grade fake, missing record and metrics',()=>{
    const id=clone(identities);
    id.sourceArticles[0].sourceUrl='https://evil.example/fake';
    expect(verifyCortinaSourceDocs(id,facts)).toHaveLength(0);
    const id2=clone(identities);
    id2.sourceArticles[1].sourceName=id2.sourceArticles[0].sourceName;
    expect(verifyCortinaSourceDocs(id2,facts)).toHaveLength(0);
    const id3=clone(identities);
    id3.sourceArticles[0].sourceCoarseDifficultyOriginal='F';
    expect(verifyCortinaSourceDocs(id3,facts)).toHaveLength(0);
    const modified=clone(facts);
    modified.facts.pop();
    expect(verifyCortinaSourceDocs(identities,modified)).toHaveLength(0);
    const wrong=clone(facts);
    wrong.facts[0][1]=-1;
    expect(verifyCortinaSourceDocs(identities,wrong)).toHaveLength(0);
  });
  it('preserves original Cortina relative source region instead of faking GPS',()=>{
    for(const d of cortinaSourceDocuments){
      expect(d.sourceRegionalContext).toBe('Cortina Dolomiti · raccolta ufficiale');
      expect(d.sourceUrl.startsWith('https://cortina.dolomiti.org/it/vie-ferrate/')).toBe(true);
      expect(d.namedPlaceMentions.every(p=>['tour_start','tour_end','source_named_support_place'].includes(p.role))).toBe(true);
    }
  });
});
