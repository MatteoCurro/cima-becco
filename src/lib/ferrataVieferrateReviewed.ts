/** Strict client-side reader for reviewed VieFerrate G2 editorial dossiers. */
export interface ReviewedVieferrate {
  sourceId: string;
  status: 'published';
  kind: 'ferrata'|'equipped_trail';
  sourceUrl: string;
  checkedAt: string;
  canonicalId: string;
  slug: string;
  name: string;
  identityEvidence: Array<{url:string; note?:string}>;
  geo: {lat:number;lng:number;role:'ferrata_reference'|'ferrata_entry'|'ferrata_exit'|'technical_waypoint';method:'reported'|'crosschecked';sourceUrl:string};
  editorial: {summary:string;ferrata:string;approach:string;return:string;planning?:string};
  facts: {
    originalGrade?:string|null;
    gradeScale?:string|null;
    equipment?:string[];
    sourceDurationsMinutesByRole?:Record<string,number|null>;
    sourceGainMetresByRole?:Record<string,number|null>;
    [key:string]: unknown;
  };
  attribution: {sourceUrl:string;licenceNote:string;author?:string};
  qualityGate:'G2';
  seoIndexable:true;
  routingAllowed:false;
}

const SOURCE=/^https:\/\/www\.vieferrate\.it\/pag-relazioni\/[a-z0-9/-]+\.html$/i;
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID=/^vieferrate:article:[0-9a-f]{20}$/;
const ROLES=['ferrata_reference','ferrata_entry','ferrata_exit','technical_waypoint'];
const external=(url:string)=>{try{return new URL(url).hostname!=='www.vieferrate.it'&&new URL(url).hostname!=='vieferrate.it';}catch{return false;}};

function validReviewed(v:unknown):v is ReviewedVieferrate{
  if(!v||typeof v!=='object')return false;
  const x=v as Partial<ReviewedVieferrate>;
  if(x.status!=='published'||(x.kind!=='ferrata'&&x.kind!=='equipped_trail')||x.qualityGate!=='G2'||x.seoIndexable!==true||x.routingAllowed!==false||
    !x.sourceId||!ID.test(x.sourceId)||!x.sourceUrl||!SOURCE.test(x.sourceUrl)||
    !x.canonicalId?.startsWith('cb-ferrata-')||!x.slug||!SLUG.test(x.slug)||
    !x.name||x.name.length<4||!x.checkedAt)return false;
  const geo=x.geo;
  if(!geo||!ROLES.includes(geo.role)||!Number.isFinite(geo.lat)||!Number.isFinite(geo.lng)||
    geo.lat<35||geo.lat>48.5||geo.lng<6||geo.lng>20||
    !['reported','crosschecked'].includes(geo.method))return false;
  if(!Array.isArray(x.identityEvidence)||x.identityEvidence.length<2)return false;
  const urls=new Set(x.identityEvidence.map(s=>s.url));
  if(urls.size<2||!urls.has(x.sourceUrl)||!urls.has(geo.sourceUrl)||
    ![...urls].some(external))return false;
  const text=x.editorial;
  if(!text||typeof text.ferrata!=='string'||text.ferrata.length<120||
    typeof text.summary!=='string'||text.summary.length<30||
    typeof text.approach!=='string'||text.approach.length<30||
    typeof text.return!=='string'||text.return.length<30)return false;
  if(!x.facts||typeof x.facts!=='object'||!x.attribution||
     x.attribution.sourceUrl!==x.sourceUrl||!x.attribution.licenceNote)return false;
  return true;
}

export function verifyReviewedVieferrateRelease(v:unknown):ReviewedVieferrate[]{
  if(!v||typeof v!=='object')throw Error('Missing reviewed VieFerrate release');
  const r=v as {schemaVersion?:string;releaseChannel?:string;isPublished?:boolean;
    counts?:{informativeG2Published?:number;totalVieFerrateSources?:number};entities?:unknown[]};
  if(r.schemaVersion!=='1.0'||r.releaseChannel!=='FERRATA_VIEFERRATE_REVIEWED_G2_V1'||
     r.counts?.totalVieFerrateSources!==249||!Array.isArray(r.entities)||
     r.counts?.informativeG2Published!==r.entities.length||
     r.isPublished!==(r.entities.length>0))throw Error('Malformed reviewed VieFerrate release');
  const slugs=new Set<string>(),ids=new Set<string>(),canon=new Set<string>();
  for(const value of r.entities){
    if(!validReviewed(value))throw Error('Unverified G0 source in reviewed VieFerrate feed');
    if(slugs.has(value.slug)||ids.has(value.sourceId)||canon.has(value.canonicalId))
      throw Error('Duplicate reviewed ferrata identity');
    slugs.add(value.slug);ids.add(value.sourceId);canon.add(value.canonicalId);
  }
  return r.entities as ReviewedVieferrate[];
}

let promise:Promise<ReviewedVieferrate[]>|null=null;
export function loadReviewedVieferrate():Promise<ReviewedVieferrate[]> {
  if(!promise)promise=fetch(import.meta.env.BASE_URL+'data/atlas/ferrata-vieferrate-reviewed-v1.json')
    .then(r=>{if(!r.ok)throw Error('Curated VieFerrate release missing');return r.json();})
    .then(verifyReviewedVieferrateRelease)
    .catch(e=>{promise=null;throw e;});
  return promise;
}
