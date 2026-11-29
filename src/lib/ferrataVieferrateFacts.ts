/** VieFerrate historical factual observations; never canonical ferrata or gear/safety status. */
const FILE='data/atlas/ferrata-vieferrate-structured-facts-g0-v2.json';
const CHANNEL='FERRATA_VIEFERRATE_FACTUAL_SOURCE_FEED_G0_V2';
const SOURCE_ID=/^vieferrate:article:[0-9a-f]{20}$/;
const GRADES=new Set(['facile','media','medio','medio difficile','difficile',
  'molto difficile','estremamente difficile']);
const FIXED=new Set(['safety_cable','chains','ladder','rungs','steps',
  'suspension_bridge','tunnel']);
const PERSONAL=new Set(['helmet','harness','via_ferrata_set','headlamp','gloves']);
const TIME_ROLES=new Set(['technical_section','approach','descent','whole_tour']);
const GAIN_ROLES=new Set(['wholeTourGainM','technicalEquippedPartGainM']);

export interface VieferrateHistoricalFact {
  sourceId:string;
  originalDifficultyLabel:string|null;
  originalDifficultyScale:'vieferrate_historical_descriptive_italian'|null;
  fixedEquipment:string[];
  personalEquipment:string[];
  timeMinutesByContext:Record<string,number|null>;
  heightGainMByContext:Record<string,number|null>;
  explicitCoordinate: {lat:number;lng:number;role:string}|null;
  historical:true;
  sameAsOSMVerified:false;
}
export type VieferrateFactMap=Map<string,VieferrateHistoricalFact>;
const safeNumber=(v:unknown,min:number,max:number)=>
  v===null||(typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max);
const safeRoleMap=(v:unknown,roles:Set<string>,min:number,max:number)=>{
  if(!v||typeof v!=='object'||Array.isArray(v))return false;
  return Object.entries(v).every(([key,value])=>roles.has(key)&&safeNumber(value,min,max));
};
export function verifyVieferrateFactualFeed(input:unknown):VieferrateFactMap{
  if(!input||typeof input!=='object')throw Error('Missing VieFerrate historical facts feed');
  const d=input as {
    releaseChannel?:string;qualityGate?:string;isPublished?:boolean;
    seoIndexable?:boolean;routingAllowed?:boolean;physicalFerrataSameAsVerified?:boolean;
    counts?:{sourceDocuments?:number;withFactualDetails?:number};
    records?:unknown[];
  };
  if(d.releaseChannel!==CHANNEL||d.qualityGate!=='G0'||d.isPublished!==false||
     d.seoIndexable!==false||d.routingAllowed!==false||
     d.physicalFerrataSameAsVerified!==false||
     d.counts?.sourceDocuments!==249||!Array.isArray(d.records)||d.records.length!==249)
    throw Error('Incomplete or promoted VieFerrate G0 technical data');
  const data:VieferrateFactMap=new Map();
  let parsed=0;
  for(const value of d.records){
    const row=value as {sourceId?:string;facts?:unknown;qualityGate?:string;
      sameAsOSMVerified?:boolean;seoIndexable?:boolean;routingAllowed?:boolean};
    if(!row||!row.sourceId||!SOURCE_ID.test(row.sourceId)||data.has(row.sourceId)||
       row.qualityGate!=='G0'||row.sameAsOSMVerified!==false||
       row.seoIndexable!==false||row.routingAllowed!==false)
      throw Error('Invalid VieFerrate source fact ID or promotion');
    if(row.facts===null){
      data.set(row.sourceId,{
        sourceId:row.sourceId,originalDifficultyLabel:null,
        originalDifficultyScale:null,fixedEquipment:[],personalEquipment:[],
        timeMinutesByContext:{},heightGainMByContext:{},explicitCoordinate:null,
        historical:true,sameAsOSMVerified:false,
      });
      continue;
    }
    const facts=row.facts as {
      originalDifficultyLabel?:unknown;originalDifficultyScale?:unknown;
      historicalFixedEquipmentFeatures?:unknown;
      historicalPersonalGearMentions?:unknown;
      sourceDurationsMinutesByRole?:unknown;
      sourceGainMetresByRole?:unknown;
      explicitUnclassifiedSourceCoordinate?:unknown;
      descriptionCopied?:unknown;
    };
    if(!facts||facts.descriptionCopied!==false||
       facts.originalDifficultyLabel!==null&&
       (typeof facts.originalDifficultyLabel!=='string'||
         !GRADES.has(facts.originalDifficultyLabel)||
         facts.originalDifficultyScale!=='vieferrate_historical_descriptive_italian')||
       facts.originalDifficultyLabel===null&&facts.originalDifficultyScale!==null||
       !Array.isArray(facts.historicalFixedEquipmentFeatures)||
       !facts.historicalFixedEquipmentFeatures.every(x=>typeof x==='string'&&FIXED.has(x))||
       !Array.isArray(facts.historicalPersonalGearMentions)||
       !facts.historicalPersonalGearMentions.every(x=>typeof x==='string'&&PERSONAL.has(x))||
       !safeRoleMap(facts.sourceDurationsMinutesByRole,TIME_ROLES,5,1440)||
       !safeRoleMap(facts.sourceGainMetresByRole,GAIN_ROLES,10,3500))
      throw Error('Unsupported source historical fact value or unit');
    const geo=facts.explicitUnclassifiedSourceCoordinate as
      {lat?:unknown;lng?:unknown;role?:unknown;sourcePositionVerified?:unknown;routingAllowed?:unknown}|null;
    if(geo!==null&&(!geo||typeof geo.lat!=='number'||typeof geo.lng!=='number'||
       geo.lat<35||geo.lat>49||geo.lng<5||geo.lng>20||
       geo.sourcePositionVerified!==false||geo.routingAllowed!==false||
       typeof geo.role!=='string'||!geo.role.includes('unclassified')))
      throw Error('Source coordinate cannot assert a technical entrance');
    parsed++;
    data.set(row.sourceId,{
      sourceId:row.sourceId,
      originalDifficultyLabel:facts.originalDifficultyLabel as string|null,
      originalDifficultyScale:facts.originalDifficultyScale as
        'vieferrate_historical_descriptive_italian'|null,
      fixedEquipment:facts.historicalFixedEquipmentFeatures as string[],
      personalEquipment:facts.historicalPersonalGearMentions as string[],
      timeMinutesByContext:facts.sourceDurationsMinutesByRole as Record<string,number|null>,
      heightGainMByContext:facts.sourceGainMetresByRole as Record<string,number|null>,
      explicitCoordinate:geo?{lat:geo.lat as number,lng:geo.lng as number,
                              role:geo.role as string}:null,
      historical:true,sameAsOSMVerified:false,
    });
  }
  if(parsed!==d.counts?.withFactualDetails)
    throw Error('Incomplete source facts detail coverage');
  return data;
}
export async function loadVieferrateFactualFeed():Promise<VieferrateFactMap>{
  const r=await fetch(import.meta.env.BASE_URL+FILE);
  if(!r.ok)throw Error('VieFerrate technical G0 fact feed unavailable');
  return verifyVieferrateFactualFeed(await r.json());
}
