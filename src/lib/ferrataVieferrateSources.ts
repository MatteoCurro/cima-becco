/** Complete VieFerrate historical source index — documentary identities, NOT ferratas. */
const FILE='data/atlas/ferrata-vieferrate-historical-source-g0-v1.json';
const ORIGINAL_INDEX='FERRATA_VIEFERRATE_HISTORICAL_SOURCE_INDEX_G0_V1';
const ID=/^vieferrate:article:[0-9a-f]{20}$/;
const ARTICLE=/^https:\/\/www\.vieferrate\.it\/pag-relazioni\/[a-z0-9/-]+\.html$/i;

export interface VieferrateSourceG0 {
  sourceId:string;
  name:string;
  group:string|null;
  region:string|null;
  url:string;
  descriptiveWords:string[];
  originalDetailAvailable:boolean;
  physicalFerrataIdentityVerified:false;
  qualityGate:'G0';
  hasGeographicPoint:false;
}

export function verifyVieferrateSourceCensus(payload:unknown):VieferrateSourceG0[]{
  if(!payload||typeof payload!=='object')throw Error('Missing VieFerrate source index');
  const data=payload as {
    releaseChannel?:string;qualityGate?:string;isPublished?:boolean;
    seoIndexable?:boolean;routingAllowed?:boolean;
    counts?:{sourceArticlesParsed?:number;detailsValidated?:number};
    records?:unknown[];
  };
  if(data.releaseChannel!==ORIGINAL_INDEX||data.qualityGate!=='G0'||
     data.isPublished!==false||data.seoIndexable!==false||
     data.routingAllowed!==false||data.counts?.sourceArticlesParsed!==249||
     !Array.isArray(data.records)||data.records.length!==249)
    throw Error('Incomplete or publishable VieFerrate source-index census');
  const ids=new Set<string>(), urls=new Set<string>();
  const out:VieferrateSourceG0[]=[];
  for(const value of data.records){
    const row=value as {
      sourceId?:string;sourceUrl?:string;sourceNameOriginal?:string;
      sourceGroupOriginal?:string|null;sourceIndexUrl?:string;
      historicalDifficultyWordsInCharacteristics?:unknown;
      sourceArticleDetailStatus?:string;
      qualityGate?:string;geo?:unknown;
      routingAllowed?:boolean;seoIndexable?:boolean;
      sameAsOSMVerified?:boolean;
    };
    if(!row||typeof row!=='object'||!row.sourceId||!ID.test(row.sourceId)||
       !row.sourceUrl||!ARTICLE.test(row.sourceUrl)||
       !row.sourceNameOriginal||row.sourceNameOriginal.length>180||
       ids.has(row.sourceId)||urls.has(row.sourceUrl)||
       row.qualityGate!=='G0'||row.geo!==null||
       row.routingAllowed!==false||row.seoIndexable!==false||
       row.sameAsOSMVerified!==false||
       !Array.isArray(row.historicalDifficultyWordsInCharacteristics)||
       !row.historicalDifficultyWordsInCharacteristics.every(x=>
         typeof x==='string'&&x.length>0&&x.length<40))
      throw Error('Invalid/unverified historic VieFerrate source record');
    const path=new URL(row.sourceUrl).pathname;
    const region=path.split('/')[2]||null;
    ids.add(row.sourceId);urls.add(row.sourceUrl);
    out.push({
      sourceId:row.sourceId,name:row.sourceNameOriginal,
      group:row.sourceGroupOriginal||null,
      region:region?.replaceAll('-',' ')||null,
      url:row.sourceUrl,
      descriptiveWords:row.historicalDifficultyWordsInCharacteristics as string[],
      originalDetailAvailable:row.sourceArticleDetailStatus==='validated_same_page',
      physicalFerrataIdentityVerified:false,qualityGate:'G0',hasGeographicPoint:false,
    });
  }
  return out.sort((a,b)=>a.name.localeCompare(b.name,'it'));
}

export async function loadVieferrateSourceCensus():Promise<VieferrateSourceG0[]>{
  const response=await fetch(import.meta.env.BASE_URL+FILE);
  if(!response.ok)throw Error('Original VieFerrate source census not available');
  return verifyVieferrateSourceCensus(await response.json());
}
