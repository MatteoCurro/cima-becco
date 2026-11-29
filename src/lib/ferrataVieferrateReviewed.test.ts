import {describe,it,expect} from 'vitest';
import initial from '../../public/data/atlas/ferrata-vieferrate-reviewed-v1.json';
import {verifyReviewedVieferrateRelease} from './ferrataVieferrateReviewed';

const example={
  status:'published',kind:'equipped_trail',
  sourceId:'vieferrate:article:07f891dac32d76e19e99',
  sourceUrl:'https://www.vieferrate.it/pag-relazioni/abruzzo/106-gran-sasso/229-ventricini.html',
  canonicalId:'cb-ferrata-9001',
  slug:'sentiero-ventricini-esempio',
  name:'Sentiero attrezzato esempio',
  checkedAt:'2026-11-29T18:00:00+01:00',
  qualityGate:'G2',seoIndexable:true,routingAllowed:false,
  identityEvidence:[
    {url:'https://www.vieferrate.it/pag-relazioni/abruzzo/106-gran-sasso/229-ventricini.html'},
    {url:'https://www.openstreetmap.org/way/123456'}
  ],
  geo:{lat:42.45,lng:13.55,role:'ferrata_reference',method:'crosschecked',
    sourceUrl:'https://www.openstreetmap.org/way/123456'},
  editorial:{
    summary:'Descrizione documentata del riferimento geografico e delle caratteristiche del percorso montano.',
    ferrata:'Questa è una descrizione tecnica di prova per il validatore, non una relazione pubblicabile realmente. '.repeat(3),
    approach:'Avvicinamento da documentare con una fonte specifica.',
    return:'Rientro da documentare con una fonte specifica.'
  },
  facts:{originalGrade:null,gradeScale:null,equipment:[]},
  attribution:{sourceUrl:'https://www.vieferrate.it/pag-relazioni/abruzzo/106-gran-sasso/229-ventricini.html',
    licenceNote:'Attribuzione e licenza della fonte'}
};
const wrap=(entities:unknown[])=>({
  schemaVersion:'1.0',releaseChannel:'FERRATA_VIEFERRATE_REVIEWED_G2_V1',
  isPublished:entities.length>0,
  counts:{informativeG2Published:entities.length,totalVieFerrateSources:249},entities,
});

describe('Reviewed VieFerrate publication gate',()=>{
  it('publishes only quality-gated G2 records and excludes raw G0 sources',()=>{
    const reviewed=verifyReviewedVieferrateRelease(initial);
    expect(reviewed).toHaveLength(initial.entities.length);
    expect(reviewed.every(e=>e.status==='published'&&e.qualityGate==='G2')).toBe(true);
    expect(reviewed.every(e=>e.geo?.sourceUrl&&e.identityEvidence.length>=2)).toBe(true);
  });
  it('accepts a structurally verified dossier with two sources and geoRole',()=>{
    expect(verifyReviewedVieferrateRelease(wrap([example]))).toHaveLength(1);
  });
  it('rejects source-only G0, missing geography and unsafe routing',()=>{
    expect(()=>verifyReviewedVieferrateRelease(wrap([{...example,qualityGate:'G0'}]))).toThrow();
    expect(()=>verifyReviewedVieferrateRelease(wrap([{...example,kind:'unknown'}]))).toThrow();
    expect(()=>verifyReviewedVieferrateRelease(wrap([{...example,geo:null}]))).toThrow();
    expect(()=>verifyReviewedVieferrateRelease(wrap([{...example,routingAllowed:true}]))).toThrow();
  });
  it('rejects duplicated slugs and single-source matches',()=>{
    expect(()=>verifyReviewedVieferrateRelease(wrap([example,{...example,sourceId:'vieferrate:article:1c7b605a8be7f0fd7039'}]))).toThrow();
    expect(()=>verifyReviewedVieferrateRelease(wrap([{...example,identityEvidence:example.identityEvidence.slice(0,1)}]))).toThrow();
  });
});
