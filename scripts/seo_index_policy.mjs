/** Search eligibility is separate from atlas publication and source quality.
 * Never mutate data, IDs, tracks, visible HTML bodies or source gates here.
 * Only existing public, canonical dossiers may enter the search inventory.
 */
import {personPermalink} from '../src/lib/personPermalink.mjs';
import {isApprovedCaiContact} from '../src/lib/caiContactProjection.mjs';
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const https=v=>{try{return new URL(v).protocol==='https:';}catch{return false;}};
const slug=v=>typeof v==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);

export function gymSearchEligible(e){
  // The gym renderer already validates ID, address, disciplines and sources.
  // Local Search value is the sourced address, disciplines and operator or
  // institution link, not an arbitrary word count or optional hours.
  return slug(e.slug)&&[e.name,e.city,e.region,e.address,e.description].every(nonempty)&&
    Array.isArray(e.disciplines)&&e.disciplines.length>0&&e.sources?.some(https);
}

export function caiSearchEligible(e){
  // One official, exact keyed CAI identity is sufficient for a complete contact
  // card. Do not equate this with the existing editorial/reconciliation gate.
  const id=e?.organizationId?.match(/^org:cai:(sezione|sottosezione):([0-9]{4,15})$/);
  if(!id||!slug(e.slug)||!e.quality?.identityVerified||!e.quality?.publishable||e.quality?.reviewRequired===true||
    e.source?.provider!=='cai'||!nonempty(e.name)||e.sourceIds?.cai?.tipo!==id[1]||e.sourceIds?.cai?.codice!==id[2])return false;
  const sourceId='cai:'+id[1]+':'+id[2];
  const official=v=>typeof v==='string'&&v.startsWith('https://www.cai.it/');
  if(e.source.sourceId!==sourceId||!official(e.source.url)||e.headOffice?.sourceId!==sourceId||!official(e.headOffice?.sourceUrl))return false;
  const lines=e.headOffice.addressLines;
  if(!Array.isArray(lines)||lines.length<2||!lines.every(nonempty))return false;
  // Approved, scoped manager revisions are an effective contact, not a CAI assertion.
  const contacts=(e.contacts??[]).filter(c=>(c.sourceId===sourceId&&official(c.sourceUrl))||isApprovedCaiContact(c,e.organizationId));
  return contacts.some(c=>c.type==='telefono'&&typeof c.value==='string'&&c.value.replace(/\D/g,'').length>=6)&&
    contacts.some(c=>c.type==='email'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.value??''));
}

export function summitSearchEligible(e){
  // Rich source-specific summaries only: coordinates/altitude alone are not
  // a mountain dossier. Existing G2 pages are not affected by this rule.
  return slug(e.slug)&&e.quality?.reviewRequired!==true&&nonempty(e.shortSummary)&&
    e.shortSummary.trim().length>=80&&
    !/raggiunge una quota riportata|il punto geografico individua la cima e non rappresenta un itinerario/i.test(e.shortSummary);
}
export function c2cRouteSearchEligible(r){
  // publicRouteRows has already validated exact release identity, source rights,
  // geometry, and activity. An itinerary must also survive the public directory
  // dedup/semantic cutover and have a useful reported technical fact.
  const fact=r?.reported??{};
  return r?.quality?.trackSourceVerified===true&&r?.source?.provider==='camptocamp'&&
    nonempty(r.name)&&Number.isFinite(r.geometryFacts?.distanceM)&&r.geometryFacts.distanceM>0&&
    (Object.entries(fact).some(([k,v])=>/_rating$|_exposition$/.test(k)&&nonempty(v))||
      ['height_diff_up','height_diff_down','route_length','elevation_min','elevation_max'].some(k=>Number.isFinite(fact[k])&&fact[k]>0));
}

/** Explicit exceptions to the old static renderer rules. Unlisted noindex
 * pages, source-only records, redirects, drafts and private pages stay excluded.
 */
export function atlasSearchPolicy({gyms=[],cai=[],summits=[],c2cRoutes=[],directoryRows=[],mountaineers=0,climbingSites=[],people=[]}={}){
  const decisions=new Map();
  const allow=(path,group,reason)=>decisions.set(path,{index:true,group,reason});
  for(const e of gyms)if(gymSearchEligible(e))allow('/palestre/'+e.slug+'/','palestre','gym_visit_information');
  if([...decisions.keys()].some(p=>p.startsWith('/palestre/')))allow('/palestre/','palestre','public_directory');
  for(const e of cai)if(caiSearchEligible(e))allow('/sezioni-cai/'+e.slug+'/','cai','cai_complete_official_contact');
  if([...decisions.keys()].some(p=>p.startsWith('/sezioni-cai/')))allow('/sezioni-cai/','cai','public_directory');
  for(const e of summits)if(summitSearchEligible(e))allow('/cime/'+e.slug+'/','cime','summit_specific_summary');

  const typed=new Map(c2cRoutes.map(r=>[r.id,r]));
  const reviewedLegacy=new Set();
  for(const row of directoryRows){
    const r=typed.get(row.id);
    if(r&&c2cRouteSearchEligible(r)&&['itinerari','sci-alpinismo','vie-alpinistiche'].some(g=>row.path==='/'+g+'/'+r.slug+'/')){
      allow(row.path,row.path.split('/')[1],'documented_c2c_route');
    }else if(row.kind==='documented'&&/^\/route\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(row.path)){
      // Existing indexable, reviewed OSM/MEMO/RPE paths only. Do not override
      // source-level noindex on these legacy pages.
      reviewedLegacy.add(row.path);
    }
  }
  for(const group of ['itinerari','sci-alpinismo','vie-alpinistiche']){
    if([...decisions.values()].some(d=>d.group===group)||(group==='itinerari'&&reviewedLegacy.size))
      allow('/'+group+'/',group,'public_directory');
  }
  if(mountaineers>0)allow('/alpinisti/','alpinisti','public_directory');
  for(const p of people)if(personSearchEligible(p)&&personPermalink(p.name,p.id))
    allow(personPermalink(p.name,p.id),'alpinisti',approvedPersonSearchEligible(p)?'cms_approved_biography':'documented_biography');
  for(const path of climbingSites)if(/^\/falesie\/[a-z0-9-]+\/$/.test(path))allow(path,'falesie','documented_climbing_site');
  if(climbingSites.length)allow('/falesie/','falesie','public_directory');

  return {decisions,reviewedLegacy};
}

/** Input is the previous SEO catalogue's final canonical HTML rows.
 * Network pages and the old paginated network catalogue remain visible but
 * are no longer solicited for search. Never promote a legacy route whose
 * source renderer already marked it noindex.
 */
export function searchDecision(path,previouslyIndexable,policy){
  const explicit=policy.decisions.get(path);
  if(explicit)return explicit;
  if(path.startsWith('/route/')){
    return previouslyIndexable&&policy.reviewedLegacy.has(path)
      ?{index:true,group:'itinerari',reason:'reviewed_legacy_itinerary'}
      :{index:false,reason:'network_not_itinerary'};
  }
  if(/^\/catalogo\/sentieri\//.test(path))return {index:false,reason:'network_directory'};
  return {index:previouslyIndexable,reason:'existing_gate'};
}

/** One indexed parent dossier per useful climbing site, never the whole route
 * graph. Site coordinates belong to the site, not a sector/access point.
 */
export function climbingSearchSites(records,registry){
 const byId=new Map(records.map(r=>[r.id,r])),graded=new Set();
 for(const row of registry.rows)if(row.kind==='route'&&nonempty(byId.get(row.id)?.gradeReported))graded.add(row.siteId);
 return registry.rows.filter(row=>{
  const r=byId.get(row.id),p=r?.point;
  return row.kind==='site'&&r?.sourceOnly===false&&nonempty(r.name)&&/\p{L}/u.test(r.name)&&
   p?.role==='source_reported_position'&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&
   Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&https(r.sourceUrl)&&graded.has(row.id);
 }).map(row=>row.path);
}
const projectedMountaineerRoles=new Set(['alpinista','scialpinista','arrampicatore','guida alpina']);
const projectedRelationTypes=new Set(['born_in','resided_in','worked_in']);
const personTokens=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const notPublic=p=>p?.archive===true||
 (p?.publication_state!=null&&p.publication_state!=='published')||
 (p?.editorialStatus!=null&&p.editorialStatus!=='linked')||p?.quality?.reviewRequired===true||
 (p?.quality?.gate!=null&&p.quality.gate!=='G1');
/** Only the public mountaineer projection produced by renderMountaineerDirectory
 * carries editorialDescription from the exact published CMS delta; raw biography,
 * description, draft text or guessed names are not substitutes for that field. */
export function approvedPersonSearchEligible(p){
 if(!p||notPublic(p)||!personPermalink(p.name,p.id)||
   p.wikidataUrl!=='https://www.wikidata.org/wiki/'+p.id||
   !Array.isArray(p.roles)||!p.roles.some(r=>projectedMountaineerRoles.has(r))||
   !Array.isArray(p.relations)||!p.relations.some(r=>projectedRelationTypes.has(r?.type)&&
     /^municipality:[a-f0-9-]+$/i.test(r.target?.id??'')&&nonempty(r.target?.name)&&
     /^\/comuni\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(r.target?.href??'')))return false;
 const text=typeof p.editorialDescription==='string'?p.editorialDescription.trim():'';
 if(text.length<100||text.length>2000||
   /<[^>]+>|lorem ipsum|placeholder|(?:descrizione|biografia|scheda|testo|contenuto)\s+(?:non disponibile|in aggiornamento|in lavorazione|provvisori[oa]|da completare|da inserire)/i.test(text))return false;
 const tokens=new Set(personTokens(text)),nameTokens=personTokens(p.name);
 return tokens.size>=12&&nameTokens.length>0&&nameTokens.every(token=>tokens.has(token));
}
export function personSearchEligible(p){
 if(!p||notPublic(p))return false;
 if(approvedPersonSearchEligible(p))return true;
 return /^Q[1-9]\d*$/.test(p.id??'')&&nonempty(p.name)&&Array.isArray(p.roles)&&p.roles.length>0&&
   nonempty(p.bio?.text)&&p.bio.text.trim().length>=100&&https(p.bio.sourceUrl)&&nonempty(p.bio.author)&&
   /^CC BY(?:-SA)? [34]\.0$/.test(p.bio.licence??'')&&p.relations?.length>0;
}
