/** Canonical informational ferrata dossiers, not GPX, live safety, or a route graph. */
export interface FerrataFact {
  value: number | string;
  unit: string;
  method: 'reported';
  sourceId: string;
  sourceUrl: string;
  licence: string;
  retrievedAt: string;
  sourceUpdatedAt: string | null;
  validFrom: string | null;
  validUntil: string | null;
  confidence: string;
}
export type FerrataTourMetric =
  'distanceKm' | 'durationMin' | 'gainM' | 'lossM' | 'highestM' | 'lowestM';
export interface FerrataDossier {
  id: string;
  kind: 'ferrata';
  subtype: 'via_ferrata';
  name: string;
  displayName: string;
  slug: string;
  aliases: { value: string; lang: string; sourceUrl: string }[];
  shortSummary: string;
  description: string;
  planning: string;
  approachDescription: string;
  returnDescription: string;
  locationLabel: string;
  geo: {
    point: {
      lat: number;
      lng: number;
      role: 'official_route_reference_not_ferrata_entry';
      method: 'reported';
      sourceUrl: string;
    };
    technicalEntryPoint: null;
    technicalExitPoint: null;
    ferrataGeometry: null;
  };
  technicalDifficulty: {
    originalValue: string;
    originalScale: string;
    sourceLabel: string;
    sourceGradeVerbatim: string;
    fact: FerrataFact;
  };
  reportedWholeTour: Record<FerrataTourMetric, FerrataFact>;
  technicalSection: {
    lengthM: null;
    durationMin: null;
    gainM: null;
    entry: null;
    exit: null;
  };
  sourceIds: { valGardenaOutdoor?: string; visitTrentinoTour?: string };
  sources: { id: string; provider: string; url: string; licence: string; retrievedAt: string }[];
  textSources: { sourceId: string; sourceUrl: string; method: string; reviewedAt: string }[];
  sourceNamedPlaces: { name: string; role: string }[];
  documentedAlternativeTours: {
    sourceTourId:string;sourceUrl:string;
    relation:'same_named_ferrata_different_tour';
    evidence:string;geometricRouteEquivalenceVerified:false;
  }[];
  relations: [];
  media: [];
  osmReviewCandidate: null | {
    relationId: number;
    sourceUrl: string;
    identityVerified: false;
    geometryVerified: false;
    reason: string;
  };
  checkedAt: string;
  quality: {
    gate: 'G2';
    identityGatePassed: 'G1';
    seoIndexable: boolean;
    reviewRequired: boolean;
    officialDocumentIdentityVerified: boolean;
    technicalGradeSourceVerified: boolean;
    sourceProvenanceRetained: boolean;
    osmCrosswalkVerified: boolean;
    technicalRouteGeometryVerified: boolean;
    technicalEntryExitVerified: boolean;
    equipmentInspected: boolean;
    operationalStatusVerified: boolean;
    safetyVerified: boolean;
    routingAllowed: boolean;
  };
}
export interface FerrataRelease {
  schemaVersion: '1.0';
  releaseChannel: 'FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1';
  isPublished: boolean;
  generatedAt: string;
  entities: FerrataDossier[];
  counts: {identityG1Verified:number;informativeG2Published:number};
}
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ROUTE_ID=/^[1-9][0-9]*$/;
const LEGAL_SOURCE=/^https:\/\/www\.valgardena\.it\/it\/outdoor\/base\/outdoor\/[a-z0-9-]+\/([1-9][0-9]*)\/$/;
const LEGAL_TRENTINO=/^https:\/\/www\.visittrentino\.info\/it\/guida\/tour\/[a-z0-9-]+_tour_([1-9][0-9]*)$/;
export function officialFerrataSource(value:string){
  const vg=LEGAL_SOURCE.exec(value);
  if(vg)return {key:'valGardenaOutdoor',id:vg[1],prefix:'valgardena:outdoor:'};
  const tr=LEGAL_TRENTINO.exec(value);
  if(tr)return {key:'visitTrentinoTour',id:tr[1],prefix:'visittrentino:tour:'};
  return null;
}
const FIELDS: readonly FerrataTourMetric[]=[
  'distanceKm','durationMin','gainM','lossM','highestM','lowestM',
];
const validFact=(obj:unknown, sourceUrl:string):obj is FerrataFact=>{
  if(!obj||typeof obj!=='object')return false;
  const f=obj as Partial<FerrataFact>;
  return (typeof f.value==='number'||typeof f.value==='string') &&
    Boolean(f.unit&&f.sourceId&&f.licence&&f.retrievedAt) &&
    f.method==='reported'&&f.sourceUrl===sourceUrl;
};
/** Source A/B and C/D labels are preserved, never silently truncated. */
export function validOriginalGrade(value:unknown):value is string {
  if(typeof value!=='string'||!/^[A-F](?:\/[A-F])?$/.test(value))return false;
  const parts=value.split('/');
  return parts.length===1 || parts[1].charCodeAt(0)===parts[0].charCodeAt(0)+1;
}
export function publishableFerrata(value:unknown):value is FerrataDossier{
  if(!value||typeof value!=='object')return false;
  const e=value as Partial<FerrataDossier>;
  const url=e.sources?.[0]?.url;
  const match=typeof url==='string'?officialFerrataSource(url):null;
  if(!match||typeof url!=='string'||!e.sourceIds||
    (match.key==='valGardenaOutdoor'?e.sourceIds.valGardenaOutdoor:e.sourceIds.visitTrentinoTour)!==match.id||
    (match.key==='valGardenaOutdoor'&&e.sourceIds.visitTrentinoTour!==undefined)||
    (match.key==='visitTrentinoTour'&&e.sourceIds.valGardenaOutdoor!==undefined)||
    e.sources?.[0]?.id!==match.prefix+match.id)return false;
  const point=e.geo?.point;
  if(e.kind!=='ferrata'||e.subtype!=='via_ferrata'||!SLUG.test(e.slug||'')||
    !e.id?.startsWith('cb-ferrata-')||!e.name||
    !point||point.role!=='official_route_reference_not_ferrata_entry'||
    !Number.isFinite(point.lat)||!Number.isFinite(point.lng)||
    point.lat<45||point.lat>48||point.lng<10||point.lng>14||
    e.geo?.ferrataGeometry!==null||e.geo?.technicalEntryPoint!==null||
    e.geo?.technicalExitPoint!==null)return false;
  const q=e.quality;
  if(q?.gate!=='G2'||q.identityGatePassed!=='G1'||q.seoIndexable!==true||
     q.reviewRequired!==false||q.officialDocumentIdentityVerified!==true||
     q.technicalGradeSourceVerified!==true||q.sourceProvenanceRetained!==true||
     q.osmCrosswalkVerified!==false||q.technicalRouteGeometryVerified!==false||
     q.equipmentInspected!==false||q.operationalStatusVerified!==false||
     q.safetyVerified!==false||q.routingAllowed!==false)return false;
  const original=e.technicalDifficulty?.originalValue;
  const gradeSource=e.technicalDifficulty?.sourceGradeVerbatim;
  const originalPlusT=typeof original==='string' && typeof gradeSource==='string' &&
    gradeSource.startsWith(original+' ') && /^[A-F](?:\/[A-F])? T[1-6]$/.test(gradeSource);
  if(!e.description||e.description.length<180||!e.planning||!e.approachDescription||
     !e.returnDescription||!validOriginalGrade(original)||
     !validFact(e.technicalDifficulty?.fact,url)||
     e.technicalDifficulty?.fact.value!==original||
     !(gradeSource===original||originalPlusT))return false;
  const facts=e.reportedWholeTour;
  if(!facts||FIELDS.some(key=>!validFact(facts[key],url)||
    typeof facts[key].value!=='number'||facts[key].value<=0))return false;
  const extras=e.documentedAlternativeTours;
  if(!Array.isArray(extras)||extras.some(t=>
    !/^[1-9][0-9]*$/.test(t.sourceTourId)||t.relation!=='same_named_ferrata_different_tour'||
    t.geometricRouteEquivalenceVerified!==false||
    !officialFerrataSource(t.sourceUrl)||
    officialFerrataSource(t.sourceUrl)?.key!==match.key||
    officialFerrataSource(t.sourceUrl)?.id!==t.sourceTourId))return false;
  return Array.isArray(e.textSources)&&e.textSources.some(t=>t.sourceUrl===url) &&
    Array.isArray(e.media)&&e.media.length===0 &&
    Array.isArray(e.relations)&&e.relations.length===0;
}
export function ferrataHref(slug:string){
  return import.meta.env.BASE_URL+'ferrate/'+encodeURIComponent(slug)+'/';
}
export function filteredFerrataRelease(value:unknown):FerrataDossier[]{
  if(!value||typeof value!=='object')return [];
  const doc=value as Partial<FerrataRelease>;
  if(doc.releaseChannel!=='FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1' ||
    doc.schemaVersion!=='1.0'||doc.isPublished!==true||!Array.isArray(doc.entities))return [];
  const seenSlugs=new Set<string>();
  const seenIds=new Set<string>();
  const expected=doc.counts?.informativeG2Published;
  if(doc.entities.length===0||expected!==doc.entities.length||
    doc.counts?.identityG1Verified!==doc.entities.length)return [];
  for(const e of doc.entities){
    const ref=officialFerrataSource(e.sources[0].url);
    const sourceKey=ref?.prefix+ref?.id;
    if(!publishableFerrata(e)||!ref||!ROUTE_ID.test(ref.id)||
      seenSlugs.has(e.slug)||seenIds.has(sourceKey))return [];
    seenSlugs.add(e.slug);seenIds.add(sourceKey);
  }
  return doc.entities;
}
let cached:Promise<FerrataDossier[]>|null=null;
export async function loadFerrataDossiers():Promise<FerrataDossier[]> {
  if(!cached){
    cached=fetch(import.meta.env.BASE_URL+'data/atlas/ferrata-dossiers-v1.json')
      .then(response=>{if(!response.ok)throw new Error('Ferrata release unavailable');return response.json();})
      .then(filteredFerrataRelease)
      .catch((error:unknown)=>{cached=null;throw error;});
  }
  return cached;
}
)
       .test(e.technicalDifficulty.sourceGradeVerbatim))return false;
  const facts=e.reportedWholeTour;
  if(!facts||FIELDS.some(key=>!validFact(facts[key],url)||
    typeof facts[key].value!=='number'||facts[key].value<=0))return false;
  const extras=e.documentedAlternativeTours;
  if(!Array.isArray(extras)||extras.some(t=>
    !/^[1-9][0-9]*$/.test(t.sourceTourId)||t.relation!=='same_named_ferrata_different_tour'||
    t.geometricRouteEquivalenceVerified!==false||
    !LEGAL_SOURCE.test(t.sourceUrl)||!t.sourceUrl.endsWith('/'+t.sourceTourId+'/')))return false;
  return Array.isArray(e.textSources)&&e.textSources.some(t=>t.sourceUrl===url) &&
    Array.isArray(e.media)&&e.media.length===0 &&
    Array.isArray(e.relations)&&e.relations.length===0;
}
export function ferrataHref(slug:string){
  return import.meta.env.BASE_URL+'ferrate/'+encodeURIComponent(slug)+'/';
}
export function filteredFerrataRelease(value:unknown):FerrataDossier[]{
  if(!value||typeof value!=='object')return [];
  const doc=value as Partial<FerrataRelease>;
  if(doc.releaseChannel!=='FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1' ||
    doc.schemaVersion!=='1.0'||doc.isPublished!==true||!Array.isArray(doc.entities))return [];
  const seenSlugs=new Set<string>();
  const seenIds=new Set<string>();
  const expected=doc.counts?.informativeG2Published;
  if(doc.entities.length===0||expected!==doc.entities.length||
    doc.counts?.identityG1Verified!==doc.entities.length)return [];
  for(const e of doc.entities){
    if(!publishableFerrata(e)||!ROUTE_ID.test(e.sourceIds.valGardenaOutdoor)||
      seenSlugs.has(e.slug)||seenIds.has(e.sourceIds.valGardenaOutdoor))return [];
    seenSlugs.add(e.slug);seenIds.add(e.sourceIds.valGardenaOutdoor);
  }
  return doc.entities;
}
let cached:Promise<FerrataDossier[]>|null=null;
export async function loadFerrataDossiers():Promise<FerrataDossier[]> {
  if(!cached){
    cached=fetch(import.meta.env.BASE_URL+'data/atlas/ferrata-dossiers-v1.json')
      .then(response=>{if(!response.ok)throw new Error('Ferrata release unavailable');return response.json();})
      .then(filteredFerrataRelease)
      .catch((error:unknown)=>{cached=null;throw error;});
  }
  return cached;
}
