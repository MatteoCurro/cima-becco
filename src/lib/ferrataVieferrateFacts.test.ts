import {describe,expect,it} from 'vitest';
import {verifyVieferrateFactualFeed} from './ferrataVieferrateFacts';

function fixture(){
  const entries=Array.from({length:249},(_,i)=>({
    sourceId:'vieferrate:article:'+String(i+1).padStart(20,'0'),
    qualityGate:'G0',sameAsOSMVerified:false,seoIndexable:false,routingAllowed:false,
    facts:i===248?null:{
      originalDifficultyLabel:i===0?'facile':null,
      originalDifficultyScale:i===0?'vieferrate_historical_descriptive_italian':null,
      historicalFixedEquipmentFeatures:i===0?['safety_cable','chains']:[],
      historicalPersonalGearMentions:i===0?['helmet']:[],
      sourceDurationsMinutesByRole:i===0?{technical_section:60,whole_tour:225}:{},
      sourceGainMetresByRole:i===0?{technicalEquippedPartGainM:145}:{},
      explicitUnclassifiedSourceCoordinate:null,
      descriptionCopied:false,
    },
  }));
  return {releaseChannel:'FERRATA_VIEFERRATE_FACTUAL_SOURCE_FEED_G0_V2',
    qualityGate:'G0',isPublished:false,seoIndexable:false,routingAllowed:false,
    physicalFerrataSameAsVerified:false,
    counts:{sourceDocuments:249,withFactualDetails:248},records:entries};
}

describe('source-only VieFerrate historical technical metadata',()=>{
  it('retains 249 IDs; historical difficulty, cables and durations are distinct fields',()=>{
    const r=verifyVieferrateFactualFeed(fixture());
    expect(r.size).toBe(249);
    const f=r.get('vieferrate:article:'+'1'.padStart(20,'0'))!;
    expect(f.originalDifficultyLabel).toBe('facile');
    expect(f.fixedEquipment).toEqual(['safety_cable','chains']);
    expect(f.personalEquipment).toEqual(['helmet']);
    expect(f.timeMinutesByContext.technical_section).toBe(60);
    expect(f.timeMinutesByContext.whole_tour).toBe(225);
    expect(f.heightGainMByContext.technicalEquippedPartGainM).toBe(145);
    expect(f.sameAsOSMVerified).toBe(false);
    expect(f.historical).toBe(true);
  });
  it('rejects missing, duplicated, route-promoted or incomplete source data',()=>{
    const d=fixture();
    d.records.pop();
    expect(()=>verifyVieferrateFactualFeed(d)).toThrow();
    const e=fixture();
    e.records[1].sourceId=e.records[0].sourceId;
    expect(()=>verifyVieferrateFactualFeed(e)).toThrow();
    const promoted=fixture();
    promoted.physicalFerrataSameAsVerified=true;
    expect(()=>verifyVieferrateFactualFeed(promoted)).toThrow();
  });
  it('rejects converted grades, invalid safety metrics and invented entry points',()=>{
    const d=fixture();
    d.records[0].facts!.originalDifficultyScale='A-F';
    expect(()=>verifyVieferrateFactualFeed(d)).toThrow();
    const e=fixture();
    (e.records[0].facts as {sourceDurationsMinutesByRole:Record<string,number>}).sourceDurationsMinutesByRole={technical_section:99999};
    expect(()=>verifyVieferrateFactualFeed(e)).toThrow();
    const g=fixture();
    (g.records[0].facts as {explicitUnclassifiedSourceCoordinate:unknown}).explicitUnclassifiedSourceCoordinate={
      lat:46.5,lng:11.4,role:'verified_technical_entry',sourcePositionVerified:true,
      routingAllowed:true,
    };
    expect(()=>verifyVieferrateFactualFeed(g)).toThrow();
  });
});
