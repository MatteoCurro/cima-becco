#!/usr/bin/env node
import {readPrivateReleaseDelta} from './atlas_v2_release_delta.mjs';
import {semanticPage,sourceLicense} from './seo_semantics.mjs';
import {geographicContext} from './seo_geographic_context.mjs';
import {personPermalink} from '../src/lib/personPermalink.mjs';
import { writeClimbingGymPages } from './climbing_gyms_v1.mjs';
/* global process, console */
/**
 * Pages search engines and AI assistants can read.
 *
 * The app keeps places and routes behind `#venue/…` addresses, which search
 * engines treat as one page (the home page). After `vite build`, this writes
 * a small static page for every hill, every summit in the world-peaks index,
 * every country and every committed route into `dist/`, each with a real
 * title, description, link-preview tags and schema.org data, and a button
 * into the live map. It also writes `sitemap.xml`, `robots.txt` and
 * `llms.txt`.
 *
 * Site address: SITE_URL (the deploy workflow sets it from public/CNAME, or the
 * GitHub Pages address), defaulting to the Pages address.
 *
 * Usage: node scripts/build_seo.mjs   (run by `npm run build`)
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import {editorialCatalogCategory,catalogName,catalogIdentity,catalogTerritory,sourceIdentityAliases,finalizeEditorialCatalog} from '../src/lib/editorialCatalogRegistry.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {shelterEditorialIdentity} from '../src/lib/shelterEditorialIdentity.mjs';
import { mergeRefugesForSeo } from './merge_refuges_for_seo.mjs';
import { mergeSheltersForSeo } from './merge_shelters_for_seo.mjs';
import { mergeSettlementsForSeo } from './merge_settlements_for_seo.mjs';
import { applyRuralStructureEvidence } from '../src/lib/ruralStructureEvidence.js';
import {routeDataset,publicRouteRows} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {renderC2cRoutePages} from './c2c_route_pages.mjs';
import {renderMountaineerDirectory,selectPublicMountaineers,mountaineerRows,writeOsmFerrataProjection} from './public_activity_directory.mjs';
import { c2cSummitRows } from '../src/lib/c2cSummitRelease.mjs';
import { makeCentralCredits } from './build_source_credits.mjs';
import { buildClimbingPermalinks } from '../src/lib/climbingPermalinks.mjs';
import { climbingNarrative, mountainSeoDescription, trailNarrative } from '../src/lib/mountainEditorial.js';
import { atlasCanonicalPath,atlasLegacyPath,canonicalAtlasSlug } from '../src/lib/placePermalinks.js';
import { resolveRefugeTerritory, relatedAtlasPlaces } from '../src/lib/atlasConnections.js';
import { refugeFact, refugeOverview, refugeSeoDescription, refugeServiceFacts } from '../src/lib/refugeEditorial.js';
import { hutAliases,hutServiceFacts,sortHutServices,shelterSeoDescription } from '../src/lib/hutEditorial.js';
import { shelterSchemaProperties } from '../src/lib/shelterStructuredData.js';
import { renderFerrataSeo } from './ferrata_seo_v1.mjs';
import { renderReviewedVieFerrateSeo } from './ferrata_vieferrate_reviewed_seo_v1.mjs';
import { renderCortinaSourceSeo } from './ferrata_cortina_source_seo_g0.mjs';
import { refugeSchemaProperties } from '../src/lib/refugeStructuredData.js';

import { buildAtlasSitemaps } from './build_atlas_sitemaps.mjs';
import {atlasSearchPolicy,climbingSearchSites} from './seo_index_policy.mjs';
import {stageCaiPublicCatalog} from './stage_cai_public_catalog_v1.mjs';
import {stageExternalExcursions} from './stage_external_excursions_v1.mjs';
import {stageProposedLoops} from './stage_proposed_loops_v1.mjs';
import {includeCaiOverlayInTrailPilot} from './trail_area_cai_overlay_v1.mjs';
import { summarizeImportCatalog, importHistory } from './import_metrics_v1.mjs';
import { findTrailLandmark, indexTrailLandmarks, numberedTrailTitle } from '../src/lib/trailNumberTitle.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SOURCE_DATA = join(ROOT, 'public', 'data');
const atlasReleaseDelta=readPrivateReleaseDelta(ROOT);
const DATA=atlasReleaseDelta?join(DIST,'data'):SOURCE_DATA;
const SITE = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://www.cimabecco.it').replace(/\/+$/, '');
const TODAY = new Date().toISOString().slice(0, 10);
const TILE = 5;
// Cloudflare Pages' free plan takes at most 20,000 files per deployment.
// Place pages fill whatever room the app leaves, most useful first.
const MAX_FILES = Number(process.env.MAX_SITE_FILES || 19500);

if (!existsSync(DIST)) {
  console.error('dist/ is missing: run vite build first.');
  process.exit(1);
}
// Start from the app alone, so a second run does not count its own pages.
for (const dir of ['place', 'country', 'route', 'cime', 'passi', 'laghi', 'ferrate', 'falesie', 'sezioni-cai', 'palestre', 'sci-alpinismo', 'vie-alpinistiche', 'itinerari', 'alpinisti']) rmSync(join(DIST, dir), { recursive: true, force: true });

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const caiPublic=stageCaiPublicCatalog({source:SOURCE_DATA,dist:DIST,
  release:join(ROOT,'data/osm2cai/public-release-v1.json'),idsPath:join(ROOT,'data/osm2cai/confirmed-ids-v1.json')});
const externalExcursionCount=stageExternalExcursions({root:join(DIST,'data'),release:join(ROOT,'data/escursioni/external-release-v1.json')});
const proposedLoopCount=stageProposedLoops({root:join(DIST,'data'),release:join(ROOT,'data/escursioni/anelli-proposti/release.v1.json')});
const routeDataPath=atlasReleaseDelta||caiPublic||externalExcursionCount||proposedLoopCount?join(DIST,'data'):DATA;
if(atlasReleaseDelta)atlasReleaseDelta.applyDirect(DATA);
if(externalExcursionCount)console.log('Escursioni da fonti aperte importate:',externalExcursionCount);
if(caiPublic)console.log('Catalogo CAI:',caiPublic.visible,'visibili;',caiPublic.archive.length,'archiviati;',caiPublic.pilot);
if(caiPublic){
  const area=includeCaiOverlayInTrailPilot(routeDataPath);
  if(area.candidates) console.log('Campione territoriale CAI:', area);
}

const venues = readJson(join(DATA, 'venues.json')).venues;
const descriptions = existsSync(join(DATA, 'descriptions.json')) ? readJson(join(DATA, 'descriptions.json')).descriptions ?? {} : {};
const index = readJson(join(DATA, 'peaks', 'index.json'));
const peakPhotos = existsSync(join(DATA, 'peaks', 'photos.json')) ? readJson(join(DATA, 'peaks', 'photos.json')).photos ?? {} : {};
const summitReleasePath=join(DATA,'atlas','summits-v1.json');
const summitRelease=existsSync(summitReleasePath)?readJson(summitReleasePath):null;
const summits=summitRelease?.releaseChannel==='GEONAMES_SUMMITS_G2' &&
  summitRelease?.isPublished===true && Array.isArray(summitRelease.entities)
  ? summitRelease.entities.filter(e=>e.kind==='summit' &&
      e.quality?.gate==='G2' && e.quality?.seoIndexable===true &&
      !e.quality?.reviewRequired && !e.quality?.slugRequiresReview &&
      e.geo?.point && e.textSources?.some(t=>t.text&&t.licence&&t.sourceUrl) &&
      e.media?.some(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.licence&&m.author))
  : [];
const c2cSummits=c2cSummitRows(summitRelease);
const c2cRouteCatalog=existsSync(join(DATA,routeDataset))?readJson(join(DATA,routeDataset)):{schema:'cimabecco.c2c-verified-routes.v1',rows:[]};
const c2cRoutes=publicRouteRows(c2cRouteCatalog);
const publishedSummitLegacySlugs=new Set(summits.flatMap(e=>
  (e.slugAliases||[]).filter(s=>/^gn[1-9][0-9]*-m?[0-9]+xm?[0-9]+$/.test(s))));
const legacyPeakCredits=Object.fromEntries(Object.entries(peakPhotos).filter(
  ([slug])=>!publishedSummitLegacySlugs.has(slug)));
// Natural-feature source identity never overrides the existing summit/OSM catalog.
// Only complete G2 passes go to public HTML. The build fails closed otherwise.
const naturalReleasePath=join(DATA,'atlas','natural-features-v1.json');
const naturalRelease=existsSync(naturalReleasePath)?readJson(naturalReleasePath):null;
const naturalPasses=naturalRelease?.releaseChannel==='NATURAL_FEATURES_PASSES_G2' &&
  naturalRelease?.isPublished===true && Array.isArray(naturalRelease.entities)
    ? naturalRelease.entities.filter(e=>e.kind==='natural_feature' &&
        ['mountain_pass','saddle'].includes(e.subtype) &&
        e.quality?.gate==='G2' && e.quality.seoIndexable===true &&
        !e.quality.reviewRequired && !e.quality.slugRequiresReview &&
        !e.quality.elevationConflictReview && !e.quality.wikiAltitudeDisagreementReview &&
        e.geo?.point && typeof e.facts?.elevationM?.value==='number' &&
        e.sourceIds?.geonames && e.sourceIds?.wikidataVerifiedBy==='P1566+P625' &&
        e.textSources?.some(t=>t.text?.length>=120 && t.licence==='CC BY-SA 4.0') &&
        e.media?.some(m=>m.kind==='photo' && m.subjectVerified && m.reuseAllowed &&
          m.licence && m.author && m.sourceUrl?.startsWith('https://commons.wikimedia.org/')))
    : [];


// Source catalogues are NOT verified G1/G2 entities. Named official polygons
// can have separate noindex source previews, without inflating the G2 sitemap.
const lakeCensusPath=join(DATA,'atlas','natural-lake-census-map-v1.json');
const lakeCensus=existsSync(lakeCensusPath)?readJson(lakeCensusPath):null;
const lakePreviews=lakeCensus?.releaseChannel==='NATURAL_LAKE_SOURCE_CENSUS_MAP_G0_V1' &&
  lakeCensus.sourceOnlyCatalogue===true&&
  lakeCensus.sourcePreviewPagesNoindexAllowed===true&&
  lakeCensus.isPublishedG2===false&&lakeCensus.seoIndexable===false&&
  lakeCensus.individualPagesAllowed===false&&
  lakeCensus.canonicalAtlasEntitiesAdded===0&&
  Array.isArray(lakeCensus.records)&&lakeCensus.records.length===lakeCensus.shownPolygons
    ? lakeCensus.records.filter(r=>r.previewOnly===true&&r.previewNoindex===true&&
      r.qualityGate==='G0'&&r.seoIndexable===false&&r.canonicalSubtypeVerified===false&&
      typeof r.name==='string'&&r.name.length>=3&&
      /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{7}$/.test(r.previewSlug||'')&&
      r.geom?.type==='MultiPolygon'&&r.geom?.coordinates?.length>0&&
      Number.isFinite(r.derivedMappedKm2)&&r.derivedMappedKm2>0 &&
      typeof r.sourceUrl==='string'&&r.sourceUrl.startsWith('https://'))
    : [];
if(lakeCensus?.sourcePreviewPagesNoindexAllowed===true&&
   lakePreviews.length!==lakeCensus.sourcePreviewsReady)
  throw Error('Unverified G0 source profile attempted HTML publish');

// Source-verified lakes are separate from the spring/fountain water catalog.
// A center point is insufficient: exact OSM multipolygon provenance is mandatory.
const naturalLakesPath=join(DATA,'atlas','natural-lakes-v1.json');
const naturalLakesRelease=existsSync(naturalLakesPath)?readJson(naturalLakesPath):null;
const naturalLakes=naturalLakesRelease?.releaseChannel==='NATURAL_FEATURES_LAKES_G2' &&
  naturalLakesRelease?.isPublished===true && Array.isArray(naturalLakesRelease.entities)
  ? naturalLakesRelease.entities.filter(e=>e.kind==='natural_feature' &&
      ['lake','reservoir'].includes(e.subtype) &&
      e.quality?.gate==='G2' && e.quality?.seoIndexable===true &&
      e.quality?.geometryTopologyVerified===true &&
      !e.quality.reviewRequired && !e.quality.slugRequiresReview &&
      !e.quality.areaNotVerified && !e.quality.elevationConflictReview &&
      !e.quality.wikiAltitudeDisagreementReview &&
      e.geo?.area?.type==='MultiPolygon' && e.geo.area.coordinates?.length &&
      e.geo?.areaSourceUrl==='https://www.openstreetmap.org/'+e.sourceIds?.osm &&
      e.geo?.point &&
      e.sourceIds?.wikidataVerifiedBy==='P1566+P625' &&
      e.sourceIds?.osmVerifiedBy==='P1566_P625_and_exact_OSM_QID_or_GeoNames_ID' &&
      e.facts?.osmMappedWaterSurfaceKm2?.method==='derived' &&
      e.facts?.osmMappedWaterSurfaceKm2?.licence==='ODbL 1.0' &&
      e.facts?.osmMappedWaterSurfaceKm2?.unit==='km2' &&
      Number.isFinite(e.facts.osmMappedWaterSurfaceKm2.value) &&
      Number.isFinite(e.facts?.elevationM?.value) &&
      e.textSources?.some(t=>t.text?.length>=120 && t.licence==='CC BY-SA 4.0' &&
        t.sourceId?.startsWith('wikipedia:it:') &&
        t.sourceUrl?.startsWith('https://it.wikipedia.org/')) &&
      e.media?.some(m=>m.kind==='photo' && m.subjectVerified && m.reuseAllowed &&
        m.sourceId==='wikidata:'+e.sourceIds.wikidata+':P18' &&
        m.author && m.licence && m.sourceUrl?.startsWith('https://commons.wikimedia.org/')))
  : [];

// Independently identified point/optional-shoreline lakes G1. Never promote
// to G2 just because a P18 or a Wikipedia page exists; no index/sitemap.
const pointLakeG1Path=join(DATA,'atlas','natural-lake-points-g1-v1.json');
const pointLakeG1Release=existsSync(pointLakeG1Path)?readJson(pointLakeG1Path):null;
const lakePointsG1=pointLakeG1Release?.releaseChannel==='NATURAL_LAKE_IDENTIFIED_PROFILES_G1_V1'&&
  pointLakeG1Release?.isCanonicalPublished===false&&
  pointLakeG1Release?.seoIndexable===false&&
  pointLakeG1Release?.noindexFollow===true&&
  pointLakeG1Release?.crossSourceWfsMerges===0&&
  pointLakeG1Release?.g2Duplicated===0&&
  Array.isArray(pointLakeG1Release.entities)&&
  pointLakeG1Release.counts?.profiles===pointLakeG1Release.entities.length
  ? pointLakeG1Release.entities.filter(e=>
    e?.quality?.gate==='G1'&&e.quality.seoIndexable===false&&
    e.quality.sourcePointVerified===true&&
    e.quality.wikidataIdentityVerified===true&&
    e.identitySource==='exact_P1566_P625_one_to_one'&&
    e.sourceIds?.wikidataVerifiedBy==='P1566+P625'&&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug||'')&&
    /^[1-9][0-9]*$/.test(e.sourceIds?.geonames||'')&&
    /^Q[1-9][0-9]*$/.test(e.sourceIds?.wikidata||'')&&
    Number.isFinite(e.geo?.point?.lat)&&Number.isFinite(e.geo?.point?.lng)&&
    !naturalLakes.some(v=>
      v.sourceIds?.geonames===e.sourceIds.geonames||
      v.sourceIds?.wikidata===e.sourceIds.wikidata))
  : [];
if(pointLakeG1Release&&
  (lakePointsG1.length!==pointLakeG1Release.counts?.profiles||
   new Set(lakePointsG1.map(x=>x.slug)).size!==lakePointsG1.length))
  throw Error('G1 lake source failed noindex exclusion or canonical identity separation');

const alpinePlacesBase = mergeSheltersForSeo(mergeRefugesForSeo(
  existsSync(join(DATA, 'alpine-places.json')) ? readJson(join(DATA, 'alpine-places.json')).places ?? [] : [],
  existsSync(join(DATA, 'atlas', 'refuges-v1.json')) ? readJson(join(DATA, 'atlas', 'refuges-v1.json')) : null
), existsSync(join(DATA, 'atlas', 'shelters-v1.json')) ?
  readJson(join(DATA, 'atlas', 'shelters-v1.json')) : null);
const settlementReleasePath=join(DATA,'atlas','settlements-v1.json');
const settlementRelease=existsSync(settlementReleasePath)?readJson(settlementReleasePath):null;
const alpinePlacesBeforeRural=mergeSettlementsForSeo(alpinePlacesBase,settlementRelease);
const ruralEvidencePath=join(DATA,'atlas','alpine-structure-evidence-v1.json');
const alpinePlaces=applyRuralStructureEvidence(alpinePlacesBeforeRural,
  existsSync(ruralEvidencePath)?readJson(ruralEvidencePath):null);
const alpinePlaceBySlug=new Map(alpinePlaces.map(p=>[p.slug,p]));
// Nearby landmarks supply optional context for numbered routes in both the
// static dossier and the app. Keep the raw name, ID, coordinates and catalog intact.
const peakLandmarks = Object.keys(index.cells).filter(key=>/^(35|40|45)_(0|5|10|15)$/.test(key))
  .flatMap(key=>readJson(join(DATA,'peaks',key+'.json')))
  .filter(([id,,lat,lng,,,country,feature])=>Number.isSafeInteger(id) && Number.isFinite(lat) &&
    Number.isFinite(lng) && country==='IT' && ['MT','PK'].includes(feature))
  .map(([id,name,lat,lng])=>({id:'geonames:'+id,name,lat,lng,kind:'summit'}));
const trailLandmarkIndex=indexTrailLandmarks([
  ...alpinePlaces.filter(p=>p.osmUrl?.startsWith('https://www.openstreetmap.org/')||p.id)
    .map(({id,slug,name,lat,lng,kind,osmUrl})=>({id:id||osmUrl||slug,name,lat,lng,kind})),
  ...summits.map(e=>({id:'geonames:'+e.sourceIds.geonames,name:e.name,...e.geo.point,kind:'summit'})),
  ...peakLandmarks,
]);
let trailLandmarkCount=0;
function applyTrailLandmarks(rows) {
  let changed=false;
  for (const route of rows) {
    // When CAI release isn't staged, leave the original public source strictly read-only.
    if (!caiPublic) break;
    const landmark=findTrailLandmark(route,trailLandmarkIndex);
    if(!landmark) continue;
    route.titleLandmark = landmark;
    trailLandmarkCount++;
    changed=true;
  }
  return changed;
}
let routesFile = readJson(join(routeDataPath, 'routes.json'));
const initialFeatured=Array.isArray(routesFile)?routesFile:routesFile.routes;
const featuredLandmarksChanged=applyTrailLandmarks(initialFeatured);
const projectedFeatured=atlasReleaseDelta?.applyRoute('routes.json',routesFile)??routesFile;
if(featuredLandmarksChanged||projectedFeatured!==routesFile)writeFileSync(join(routeDataPath,'routes.json'),JSON.stringify(projectedFeatured)+'\n');
routesFile=projectedFeatured;
const featured = Array.isArray(routesFile) ? routesFile : routesFile.routes;
// Il generatore SEO legge gli shard solo in build: nessun download aggiuntivo sul telefono.
const routeIndex = new Map(featured.map((route) => [route.slug, route]));
const manifestPath = join(routeDataPath, 'routes-manifest.json');
if (existsSync(manifestPath)) {
  const originalManifest = readJson(manifestPath);
  const manifest=atlasReleaseDelta?.applyRoute('routes-manifest.json',originalManifest)??originalManifest;
  if(manifest!==originalManifest)writeFileSync(manifestPath,JSON.stringify(manifest)+'\n');
  for (const tile of manifest.tiles ?? []) {
    for (const file of tile.files ?? []) {
      if (!/^routes-tiles\/it_\d+_\d+_\d+\.json$/.test(file)) continue;
      const shardPath = join(routeDataPath, file);
      if (!existsSync(shardPath)) continue;
      const shard=readJson(shardPath);
      const landmarksChanged=applyTrailLandmarks(shard.routes??[]);
      const projected=atlasReleaseDelta?.applyRoute(file,shard)??shard;
      if(landmarksChanged||projected!==shard)writeFileSync(shardPath,JSON.stringify(projected)+'\n');
      for (const route of projected.routes ?? []) routeIndex.set(route.slug, route);
    }
  }
}
if(atlasReleaseDelta)console.log('Atlas private release delta: applied files',atlasReleaseDelta.finish());
if(caiPublic)console.log('Riferimenti geografici per titoli numerici:',trailLandmarkCount);
const routes = [...routeIndex.values()].filter((route) => !['cycle', 'run'].includes(route.activity));

// Selezione home già pronta nel pacchetto: niente 4.000 GPX scaricati all'apertura.
// Preferire sentieri con rifugi realmente identificati, quote e segnavia.
const picks = routes.filter((r) => r.coordinates?.length >= 2 && r.distanceM >= 1200 && r.distanceM <= 32000)
  .sort((a,b) => {
    const score = r => (r.stops?.filter(s=>s.kind==='rifugio').length || 0)*18
      + (r.stops?.filter(s=>s.kind==='borgo').length || 0)*5
      + (r.elevationAvailable!==false ? 5 : 0)
      + (r.caiDifficulty ? 6 : 0)
      + (r.trailRef ? 3 : 0)
      + (r.photos?.length ? 3 : 0);
    return score(b)-score(a) || a.slug.localeCompare(b.slug);
  });
const featuredRoutes = [];
const gridCells = new Set();
for (const r of picks) {
  if (featuredRoutes.length >= 20) break;
  const mid = r.coordinates[Math.floor(r.coordinates.length/2)];
  const cell = Math.floor(mid[0]*5) + ':' + Math.floor(mid[1]*5);
  if (gridCells.has(cell) && featuredRoutes.length < 10) continue;
  gridCells.add(cell);
  featuredRoutes.push(r);
}
mkdirSync(join(DIST,'data'),{recursive:true});
writeFileSync(join(DIST,'data','featured-routes.json'),JSON.stringify({generatedAt:TODAY,routes:featuredRoutes}));


// Comuni G2, dataset semantico distinto dagli OSM borghi.
const municipalityReleasePath=join(DATA,'atlas','municipalities-v1.json');
const municipalityRelease=existsSync(municipalityReleasePath)?readJson(municipalityReleasePath):null;
const municipalities=municipalityRelease?.releaseChannel==='ISTAT_DAIT_MUNICIPALITIES' &&
  municipalityRelease?.isPublished && Array.isArray(municipalityRelease?.entities)
  ? municipalityRelease.entities.filter(e=>e.kind==='municipality'&&e.quality?.gate==='G2'&&
     e.quality?.seoIndexable && e.geo?.point && e.textSources?.length &&
     e.media?.some(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.sourceUrl&&m.licence)) : [];
// Credits derived from every published image and text, not a second source of truth.
const peopleReleasePath=join(DATA,'atlas','people-v1.json');
const peopleRelease=existsSync(peopleReleasePath)?readJson(peopleReleasePath):null;
const people=peopleRelease?.releaseChannel==='ALPINE_PEOPLE_LINKS' &&
    Array.isArray(peopleRelease?.entities)?peopleRelease.entities:[];
 const publishedMountaineersByQid=new Map(selectPublicMountaineers(people).map(person=>[person.qid,person.name]));
// CAI organizations: verified G1 stays noindex; G2 receives an HTML dossier.
// Read only an explicitly published release. Incomplete, disputed and G0
// records can never leak into SEO or the generated sitemap.
const caiOrganizationPath=join(DATA,'atlas','cai-organizations-v1.json');
const caiOrganizationRelease=existsSync(caiOrganizationPath)?readJson(caiOrganizationPath):null;
const caiVerifiedOrganizations=caiOrganizationRelease?.releaseChannel==='CAI_ORGANIZATIONS_G1_G2'&&
  caiOrganizationRelease.isPublished===true&&Array.isArray(caiOrganizationRelease.entities)
  ?caiOrganizationRelease.entities.filter(e=>
    e.kind==='organization' && ['cai_section','cai_subsection'].includes(e.subtype)&&
    e.quality?.publishable===true&&['G1','G2'].includes(e.quality.gate)&&
    /^org:cai:(?:sezione|sottosezione):[0-9]{4,15}$/.test(e.organizationId)&&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug||''))
  :[];
const caiSourcePath=join(DATA,'atlas','cai-national-source-profiles-v1.json');
const caiSourceRelease=existsSync(caiSourcePath)?readJson(caiSourcePath):null;
const caiSourceProfiles=caiSourceRelease?.schemaVersion==='CAI_NATIONAL_SOURCE_PROFILES_V1'&&Array.isArray(caiSourceRelease.entities)
  ?caiSourceRelease.entities.filter(e=>e.kind==='organization'&&e.subtype==='cai_section'&&e.quality?.gate==='G0'&&e.quality.seoIndexable===false&&e.quality.publishable===true&&/^org:cai:sezione:[0-9]{4,15}$/.test(e.organizationId)&&/^cai-sezione-[0-9]{4,15}$/.test(e.slug)&&e.source?.provider==='cai'): [];
const caiVerifiedIds=new Set(caiVerifiedOrganizations.map(e=>e.organizationId));
const caiOrganizations=[...caiVerifiedOrganizations,...caiSourceProfiles.filter(e=>!caiVerifiedIds.has(e.organizationId))];
if(new Set(caiOrganizations.map(e=>e.slug)).size!==caiOrganizations.length||
   new Set(caiOrganizations.map(e=>e.organizationId)).size!==caiOrganizations.length)
  throw Error('CAI organization slug/source identity collision');

const climbingTopoPath=join(DATA,'atlas','climbing-photo-topos-approved-v1.json');
const climbingTopos=existsSync(climbingTopoPath)?readJson(climbingTopoPath):null;
if(climbingTopos && (climbingTopos.schema!=='cimabecco.climbing-photo-topos-approved.v1'||
   climbingTopos.qualityGate!=='G1'||climbingTopos.seoIndexable!==false))
  throw Error('Unapproved climbing topo manifest found in public data');
const gymsCreditFile=join(DATA,'atlas','climbing-gyms-v1.json');
const gymsForCredits=existsSync(gymsCreditFile)?readJson(gymsCreditFile).gyms??[]:[];
const centralCredits = makeCentralCredits(alpinePlaces, routes, legacyPeakCredits, TODAY,municipalities,people,[...summits,...c2cSummits],naturalPasses,naturalLakes,lakePointsG1,caiOrganizations,climbingTopos,c2cRoutes,gymsForCredits);
mkdirSync(join(DIST,'data','atlas'),{recursive:true});
writeFileSync(join(DIST,'data','atlas','credits-v1.json'),JSON.stringify(centralCredits));
// Lightweight, public catalogue observability; regenerate on every deploy from
// exactly the JSON included in this build. No browser-user analytics mixed in.
const importTelemetry=summarizeImportCatalog();
importTelemetry.history=importHistory().events;
writeFileSync(join(DIST,'data','atlas','import-insights-v1.json'),JSON.stringify(importTelemetry));
const trekProjects = existsSync(join(DATA, 'trekking-projects.json')) ? readJson(join(DATA, 'trekking-projects.json')).projects ?? [] : [];
const alpineWater=existsSync(join(DATA,'alpine-water.json')) ? readJson(join(DATA,'alpine-water.json')).sources ?? [] : [];
const byStop = new Map();
for (const route of routes) {
  for (const stop of route.stops || []) {
    const list = byStop.get(stop.slug) || [];
    list.push(route);
    byStop.set(stop.slug, list);
  }
}

const regionName = new Intl.DisplayNames(['it'], { type: 'region' });
const countryName = (code) => {
  try {
    return regionName.of(code) ?? code;
  } catch {
    return code;
  }
};

const escape = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const metres = (m) => `${Math.round(m).toLocaleString('en')} m`;
const km = (m) => `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
const token = (n) => (n < 0 ? `m${-n}` : String(n));
const peakSlug = (id, lat, lng) => `gn${id}-${token(Math.floor(lat / TILE) * TILE)}x${token(Math.floor(lng / TILE) * TILE)}`;
const appLink = (hash) => `${SITE}/${hash}`;

function photoUrl(file) {
  if (!file) return null;
  return /^https?:/.test(file) ? file : `${SITE}/${file.replace(/^\/+/, '')}`;
}

const STYLE = `

:root{--ink:#143d2f;--muted:#637766;--accent:#ff2677;--line:#e1e8de;--sage:#eaf1e8;--paper:#fbfcf8}
*{box-sizing:border-box}body{margin:0;font:16px/1.65 'Space Grotesk',-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--paper)}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;max-width:880px;margin:0 auto;padding:18px 20px;border-bottom:1px solid var(--line)}
.brand{display:inline-flex;align-items:center;gap:8px;color:var(--accent);font-weight:700;font-size:21px;text-decoration:none;letter-spacing:-.03em}
.brand svg{width:28px;height:28px}
main{max-width:880px;margin:0 auto;padding:28px 20px 56px}
nav.crumbs{font-size:14px;color:var(--muted);margin-bottom:12px}nav.crumbs a{color:var(--muted)}
h1{margin:0 0 12px;font:900 clamp(34px,5vw,53px)/1.03 'Bricolage Grotesque',sans-serif;letter-spacing:-.028em}h2{font-family:'Bricolage Grotesque',sans-serif;letter-spacing:-.035em}
.sub{margin:0 0 20px;color:var(--muted)}
.facts{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 22px;padding:0;list-style:none}
 .facts li{padding:13px 16px;border:1px solid var(--line);background:#f5f8f2;border-radius:12px;font-size:13px}.facts strong{display:block;font-size:18px}
figure{margin:0 0 22px}figure img{width:100%;max-height:440px;object-fit:cover;border-radius:16px;background:#f2f2f2}
figcaption{margin-top:6px;color:var(--muted);font-size:12px}
.cta{display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 22px;border-radius:10px;background:var(--ink);color:#fff;font-weight:600;text-decoration:none}
.cta:hover{background:#50765f}
ul.list{padding-left:20px}ul.list li{margin:4px 0}ul.list a{color:var(--ink)}
footer{max-width:880px;margin:0 auto;padding:20px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}footer a{color:var(--muted)}
.cima-seo-trail{max-width:900px;margin:auto}
.cima-seo-eyebrow{color:#658272;font-size:12px;font-weight:800;letter-spacing:.17em;margin-bottom:14px}
.cima-seo-lead{font-size:16px;max-width:750px;color:#506558;line-height:1.8;margin:0 0 20px}
.cima-seo-tags{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0 24px}
.cima-seo-tags span{border-radius:99px;background:#e7eee2;color:#48684d;padding:6px 12px;font-weight:800;font-size:12px}
.cima-seo-tags span.fun{background:#ff2677;color:#fff;font:900 30px/.93 'Barlow Condensed',Impact,sans-serif;letter-spacing:.01em;border-radius:5px;transform:rotate(-2deg);box-shadow:4px 4px 0 #143d2f}
.route-sketch{border-radius:18px;background:linear-gradient(145deg,#e2eade,#c9d9c7);padding:18px 25px;overflow:hidden;margin:0 0 23px;position:relative;color:#3b5947}
.route-sketch::before{content:'';position:absolute;inset:0;opacity:.23;background:repeating-radial-gradient(ellipse at 80% 20%,transparent 0px,transparent 17px,#7f9d88 19px,#7f9d88 20px,transparent 22px,transparent 38px);pointer-events:none}
.route-sketch svg{display:block;position:relative;width:100%;height:auto;max-height:260px;filter:drop-shadow(0 1px 1px #fafff7)}
.route-sketch-caption{font-weight:800;font-size:12px;letter-spacing:.12em}
.route-sketch small{position:relative;display:block;color:#557462;font-size:11px}
.cima-seo-photo img{max-height:400px;object-fit:cover;display:block;width:100%;border-radius:18px}
.cima-seo-facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:18px 0 24px}
.cima-seo-facts strong{color:#2f573e;white-space:normal;line-height:1.3}
.cima-seo-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:24px 0 34px}
.cima-seo-actions .cta{background:#ff2677;border-radius:6px;font-weight:900;box-shadow:3px 3px 0 #143d2f}
.cima-seo-secondary{font-weight:800;color:#436e53;text-decoration:none;border:1px solid #d8e4d8;border-radius:12px;padding:11px 16px}
.cima-seo-secondary:hover{background:#e5eee4}
.cima-seo-body{border-top:1px solid #dfe6db;padding-top:12px;max-width:760px}
.cima-seo-body h2{font-size:23px;margin:25px 0 10px}
.cima-seo-details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.cima-seo-details div{background:#f0f5ed;border-radius:10px;padding:12px}
.cima-seo-details dt{font-size:11px;color:#687869}
.cima-seo-details dd{margin:2px 0 0;font-weight:800}
.cima-seo-refuge-details{gap:0 24px}
.cima-seo-refuge-details div{padding:13px 0;border:0;border-bottom:1px solid #e1e8de;
  background:transparent;border-radius:0}
.cima-seo-refuge-details dt{font-size:10px;text-transform:uppercase;letter-spacing:.07em}
.cima-seo-refuge-details dd{font-size:18px;line-height:1.5}
.cima-seo-refuge-facts li{padding:14px 15px 14px 0;border:0;border-bottom:1px solid #dde8d9;
  border-radius:0;background:transparent}
.cima-seo-refuge-facts strong{font-size:clamp(22px,2.8vw,33px)}
.cima-hut-aliases{margin:6px 0 15px;color:#315c45;font-size:14px;line-height:1.6}
.cima-hut-aliases strong{font-weight:800}
.cima-seo-amenities{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;
  padding:0;margin:12px 0 22px;list-style:none}
.cima-seo-amenities li{position:relative;padding:9px 12px 9px 35px;
  border-bottom:1px solid #e0e9df;color:#28593d;font-size:13px;font-weight:700}
.cima-seo-amenities li::before{content:'';position:absolute;top:9px;left:10px;width:16px;height:16px;background:#2c7b4d;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='m5 12 4 4L19 6' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E") center/contain no-repeat}
.cima-seo-amenities li.is-unavailable{color:#916a6d}
.cima-seo-amenities li.is-unavailable::before{background:#a14b60;mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='m6 6 12 12M18 6 6 18' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E")}
.cima-seo-amenities li small{display:block;color:#8a6066}
@media(max-width:580px){.cima-seo-amenities{grid-template-columns:1fr}}
.cima-seo-warning{font-size:13px;color:#6b6249;background:#f6f0e3;padding:12px 16px;border-radius:10px;margin-top:24px}
.cima-seo-territory{margin:27px 0;padding:24px;border-radius:13px;background:#193f2e;color:#ecf6e7}
.cima-seo-territory h2{margin:0 0 10px;font-size:27px}
.cima-seo-territory p{margin:0 0 11px;line-height:1.8}
.cima-seo-territory a{color:#dbf5b0;text-decoration:underline}
.cima-seo-territory small{color:#c6dfc8;font-size:12px}
.cima-seo-related{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 0 30px}
.cima-seo-related a{display:grid;gap:5px;padding:15px;border-radius:9px;background:#edf4e9;
  color:#234c33;text-decoration:none;border:1px solid #d7e5d5}
.cima-seo-related small{color:#658172}
.cb-atlas-relations .cima-seo-related img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover}
.cima-seo-services{display:grid;gap:10px;margin:16px 0}
.cima-seo-services p{margin:0;padding:12px 14px;background:#f2f8ef;border-left:3px solid #80ae77}
.cima-seo-photo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.cima-seo-photo-grid figure{margin:0}
.cima-seo-photo-grid img{width:100%;aspect-ratio:4/3;object-fit:cover}
.cima-seo-photo-grid figcaption{overflow-wrap:anywhere}
@media(max-width:660px){.cima-seo-photo-grid,.cima-seo-related{grid-template-columns:1fr}}
@media(max-width:660px){.cima-seo-facts,.cima-seo-details{grid-template-columns:repeat(2,minmax(0,1fr))}header{flex-wrap:wrap}main{padding-top:18px}}

`;
// Identical prerender rules, shared instead of duplicated in each dossier.
// Use the same root/subpath as the Vite build and keep this link before APP_ASSETS.
const SEO_STATIC_CSS_NAME = 'seo-prerender-' + createHash('sha256').update(STYLE).digest('hex').slice(0,16) + '.css';
const SEO_STATIC_CSS_BASE = (process.env.VITE_BASE || '/').replace(/\/+$/, '');
const SEO_STATIC_CSS_LINK = `<link rel="stylesheet" href="${escape(SEO_STATIC_CSS_BASE + '/assets/' + SEO_STATIC_CSS_NAME)}">`;
// Le pagine SEO contengono HTML leggibile senza JS; con JS montano la stessa
// SPA interattiva della home, senza un layout duplicato su permalink.
const APP_SHELL=readFileSync(join(DIST,'index.html'),'utf8');
const APP_ASSETS=[
  ...(APP_SHELL.match(/<script\b[^>]*\btype=["']module["'][^>]*><\/script>/gi)||[]),
  ...(APP_SHELL.match(/<link\b[^>]*\brel=["']stylesheet["'][^>]*>/gi)||[])
].filter(tag=>/\b(?:src|href)=["']\/(?:[^"']*\/)?assets\//.test(tag)).join('\n');
const MARK = '<svg viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" rx="25" fill="#143d2f"/><path d="M18 18 Q18 54 42 57 L51 31 L68 55 Q96 50 99 19" fill="none" stroke="#ff2677" stroke-width="13" stroke-linecap="square"/><path d="M30 66 L54 42 L78 62 L69 90 L39 90Z" fill="#e4ffbe"/><path d="M77 63 L108 73 L74 79Z" fill="#ff2677"/><circle cx="57" cy="65" r="3.7" fill="#143d2f"/></svg>';const pages = [];
const editorialAdminEnabled=process.env.VITE_EDITORIAL_ADMIN_ENABLED==='true';
const editorialCatalogEnabled=editorialAdminEnabled||process.env.CB_CANONICAL_REGISTRY_QA==='true';
const editorialCatalog=new Map();
const geographicFacts=new Map();
let climbingSeoSites=[];

const SEO_ARROW='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="vertical-align:-.16em"><path d="M5 19 19 5M8 5h11v11"/></svg>';
function page({ path, title, description, image, jsonLd, body, noindex = false, seo, staticOnly = false, canonicalStatic = false, atlas }) {
  path = path.replace(/^\/+|\/+$/g, '') + '/';
  const url = `${SITE}/${path}`;
  if(editorialCatalogEnabled){
    const category=editorialCatalogCategory('/'+path),name=catalogName(title,seo,jsonLd);
    if(category&&name){
      const legacyFerrataArchive=atlas?.archiveReason==='legacy_ferrata_geometry'&&/^osm-ferrata-[1-9]\d*$/.test(atlas?.legacySourceId??'')&&'/'+path==='/route/'+atlas.legacySourceId+'/';
      const typedStatic=canonicalStatic===true&&staticOnly===true&&['ski_tour','alpine_route','itinerary'].includes(atlas?.kind)&&/^c2c:route:[1-9]\d*$/.test(atlas?.id??'');
      const archive=(staticOnly===true&&!typedStatic)||legacyFerrataArchive||/^\/(?:laghi\/(?:censiti|identificati)\/|ferrate\/fonti\/)/.test('/'+path);
      const identity=archive||!atlas?null:catalogIdentity(category,atlas.kind,atlas.id,atlas.aliases??[]);
      editorialCatalog.set('/'+path,{category,name:typeof atlas?.name==='string'&&atlas.name.trim()&&atlas.name.length<=280?atlas.name.trim():name,path:'/'+path,archive,
        territory:catalogTerritory(atlas?.territory),identity,...(image?{previewImage:image}:{}),...(atlas?.geometryPath?{geometryPath:atlas.geometryPath}:{}),...(legacyFerrataArchive?{archiveReason:'legacy_ferrata_geometry',legacySourceId:atlas.legacySourceId}:{})});
    }
  }
  ({title,description,jsonLd}=semanticPage({path,title,description,jsonLd,seo,atlas,site:SITE}));
  const node=jsonLd['@graph']?.find(n=>n.geo&&Number.isFinite(n.geo.latitude)&&Number.isFinite(n.geo.longitude));
  const point=seo?.point??(node?{lat:node.geo.latitude,lng:node.geo.longitude}:null);
  if(point&&Number.isFinite(point.lat)&&Number.isFinite(point.lng))geographicFacts.set('/'+path,{path:'/'+path,name:seo?.name||atlas?.name||node?.name||title,lat:point.lat,lng:point.lng,kind:seo?.kind==='route'||seo?.kind==='typed_route'?'route_start':path.split('/')[0]});
  const previewImage=image || `${SITE}/og-image.png`;
  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=Bricolage+Grotesque:opsz,wght@12..96,200..800&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
<link rel="canonical" href="${url}">
<link rel="icon" href="${SITE}/favicon.svg" type="image/svg+xml">
<meta property="og:site_name" content="Cima Becco">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${escape(previewImage)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(title)}">
<meta name="twitter:description" content="${escape(description)}">
<meta name="twitter:image" content="${escape(previewImage)}">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
${SEO_STATIC_CSS_LINK}
${staticOnly?'':APP_ASSETS}
</head>
<body>
<div id="root">
<header><a class="brand" href="${SITE}/">${MARK}Cima Becco</a><a href="${SITE}/#map">Esplora la mappa</a></header>
<main>
${body}
</main>
<footer>Cima Becco · Ogni cima, un nuovo percorso. <a href="${SITE}/catalogo/">Catalogo completo</a> · <a href="${SITE}/fonti-e-crediti/">Fonti e crediti</a> · <a href="${SITE}/alpinisti/">Alpinisti</a>${c2cRoutes.some(r=>r.kind==='ski_tour')?' · <a href="'+SITE+'/sci-alpinismo/">Scialpinismo</a>':''}${c2cRoutes.some(r=>r.kind==='alpine_route')?' · <a href="'+SITE+'/vie-alpinistiche/">Vie alpinistiche</a>':''}${c2cRoutes.some(r=>r.kind==='itinerary')?' · <a href="'+SITE+'/itinerari/">Itinerari</a>':''} · <a href="${SITE}/#privacy">Privacy</a></footer>
</div>
</body>
</html>
`;
  const file = join(DIST, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  if (!noindex) pages.push(url);
}

const crumbs = (items) =>
  `<nav class="crumbs"><a href="${SITE}/">Cima Becco</a>${items.map(([label, href]) => ` <span aria-hidden="true">/</span> ${href ? `<a href="${href}">${escape(label)}</a>` : escape(label)}`).join('')}</nav>`;
const breadcrumbLd = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [['Cima Becco', `${SITE}/`], ...items].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(item ? { item } : {}) })),
});

// Only reviewed G1 source-backed climbing records are browser-visible.
// No individual SEO dossier is emitted until a separate G2 editorial gate.
page({
  path:'falesie/',
  title:'Falesie, settori e vie verificate · Cima Becco',
  description:'Catalogo curato delle falesie e delle vie con identità e relazioni documentate. Le posizioni dei settori non sono indicate come accessi verificati.',
  noindex:true,
  jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',
    name:'Falesie, settori e vie · schede G1',
    url:SITE+'/falesie/'},
  body:crumbs([['Falesie e arrampicata',null]])+
    '<div class="cima-seo-eyebrow">CIMA BECCO · FALESIE DOCUMENTATE</div>'+
    '<h1>Falesie, settori e vie</h1>'+
    '<p>Il catalogo mostra soltanto le schede con identità, relazioni e provenienza documentate. I dati non verificati sono esclusi dalla pubblicazione.</p>'+
    '<p>Le coordinate indicano il luogo censito dalla fonte, non l’accesso alla parete o la partenza di una via.</p>'+
    '<p><a href="'+SITE+'/#falesie">Esplora il catalogo curato</a></p>'
});

function placePage({ slug, name, lat, lng, heightM, kind, country, countryCode, text, photo, routesHere }) {
  const where = country ? ` in ${country}` : '';
  const heightText = heightM ? `${metres(heightM)} ${kind === 'hill' ? 'summit' : 'climb'}` : 'climb';
  const description = text || `${name} is a ${heightText}${where}. See it on the Cima Becco map with routes, photos, weather and directions.`;
  const image = photo ? photoUrl(photo.file) : null;
  const countryHref = countryCode ? `${SITE}/country/${countryCode.toLowerCase()}/` : null;
  placeUrlBySlug.set(slug, `${SITE}/place/${slug}/`);
  page({
    path: `place/${slug}/`,
    // Legacy worldwide HillGPX data: preserve the URL, but noindex outside the alpine scope or without substantive source content.
    noindex: !['IT','AT','CH','FR','DE','SI','LI','MC'].includes(countryCode) || !(routesHere.length || (typeof text==='string' && text.trim().length>=120)),
    title: `${name}${heightM ? ` (${metres(heightM)})` : ''}${where} · Cima Becco`,
    description: description.slice(0, 300),
    image,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': ['Place', 'TouristAttraction'],
          name,
          description,
          url: `${SITE}/place/${slug}/`,
          geo: { '@type': 'GeoCoordinates', latitude: lat, longitude: lng, ...(heightM ? { elevation: heightM } : {}) },
          ...(country ? { containedInPlace: { '@type': 'Country', name: country } } : {}),
          ...(image ? { image } : {}),
          isAccessibleForFree: true,
        },
        breadcrumbLd([...(country ? [[country, countryHref]] : []), [name, null]]),
      ],
    },
    body: `${crumbs([...(country ? [[country, countryHref]] : []), [name]])}
<h1>${escape(name)}</h1>
<p class="sub">${escape(kind === 'hill' ? 'Hill or mountain' : 'Climb')}${escape(where)}</p>
<ul class="facts">${heightM ? `<li><strong>${metres(heightM)}</strong>elevation</li>` : ''}<li><strong>${lat.toFixed(4)}, ${lng.toFixed(4)}</strong>coordinates</li>${routesHere.length ? `<li><strong>${routesHere.length}</strong>GPX route${routesHere.length === 1 ? '' : 's'}</li>` : ''}</ul>
${image ? `<figure><img src="${escape(image)}" alt="${escape(name)}" loading="lazy"><figcaption>Fotografia del luogo</figcaption></figure>` : ''}
<p>${escape(description)}</p>
${routesHere.length ? `<h2>Rete sentieristica circostante</h2><p>Contesto cartografico, non accessi documentati.</p><ul class="list">${routesHere.map((route) => `<li>${escape(route.name)} · ${km(route.distanceM)}</li>`).join('')}</ul>` : ''}
<p><a class="cta" href="${appLink(`#venue/${slug}`)}">Open ${escape(name)} on the map</a></p>`,
  });
}

// Gym pilots have working direct Pages routes, but stay out of sitemaps until editorial review.
writeClimbingGymPages({file:join(DATA,'atlas','climbing-gyms-v1.json'),site:SITE,page,escape,crumbs,dynamicGallery:editorialAdminEnabled,editorialDescription:id=>atlasReleaseDelta?.editorialDescription('gym',id)});

// Render CAI organizations after page() is defined.
const caiG2=e=>e.quality?.gate==='G2'&&e.quality.seoIndexable===true&&
  e.quality.sourceEditorialVerified===true&&
  typeof e.description==='string'&&e.description.length>=150&&
  e.textSources?.some(t=>t.textReuse==='original_editorial_synthesis'&&
    t.sourceUrl?.startsWith('https://')&&t.licence)&&
  Array.isArray(e.boardLinks)&&e.boardLinks.length>0;
if(caiOrganizations.length>0){
  const items=caiOrganizations.slice().sort((a,b)=>a.name.localeCompare(b.name,'it'));
  page({
    path:'sezioni-cai/',
    title:'Sezioni e sottosezioni CAI verificate · Cima Becco',
    description:'Sezioni e sottosezioni del Club Alpino Italiano con sedi, contatti e collegamenti a corsi e notizie ufficiali verificati.',
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'CollectionPage',name:'Sezioni CAI',url:SITE+'/sezioni-cai/'},
      breadcrumbLd([['Sezioni CAI',null]])]},
    body:crumbs([['Sezioni CAI']])+
      '<h1>Sezioni e sottosezioni CAI</h1>'+
      '<p>Organizzazioni territoriali identificate con fonte ufficiale. Le date dei corsi vanno sempre ricontrollate sul sito della sezione.</p>'+
      '<ul class="list">'+items.map(e=>'<li><a href="'+SITE+'/sezioni-cai/'+escape(e.slug)+'/">'+
        escape(e.displayName||e.name)+'</a> · '+(e.subtype==='cai_subsection'?'Sottosezione':'Sezione')+'</li>').join('')+'</ul>',
    noindex:!caiOrganizations.some(caiG2)
  });
  for(const e of caiOrganizations){
    const indexable=caiG2(e);
    const imgs=(e.media||[]).filter(m=>m.subjectVerified&&m.reuseAllowed&&m.author&&m.licence&&
      m.sourceUrl?.startsWith('https://')&&m.url?.startsWith('https://'));
    const mark=imgs.find(m=>m.kind==='institutional_logo'||m.kind==='coat_of_arms');
    const name=e.displayName||'CAI '+e.name;
    const editorialDescription=atlasReleaseDelta?.editorialDescription('cai',e.id);
    const description=editorialDescription||(indexable?e.description:'');
    const address=(e.headOffice?.addressLines||[]).join(', ');
    const year=e.facts?.foundationYearReported?.value;
    const official=e.verifiedHomepage?.url?.startsWith('https://')?e.verifiedHomepage.url:null;
    const sourceLink=e.source?.url?.startsWith('https://www.cai.it/')?e.source.url:null;
    const verifiedLinks=(e.boardLinks||[]).filter(v=>v.url?.startsWith('https://'));
    const boardHtml=verifiedLinks.length?'<h2>Notizie, corsi e attività</h2><ul class="list">'+
      verifiedLinks.map(x=>'<li><a href="'+escape(x.url)+'" rel="noopener noreferrer">'+
        escape(x.name)+'</a></li>').join('')+'</ul>':'';
    const courses=(e.courseListings||[]).filter(x=>x.sourceUrl?.startsWith('https://')&&
      x.dateType==='course_start_date_reported'&&/^\d{4}-\d{2}-\d{2}$/.test(x.startsOn||''))
      .sort((a,b)=>a.startsOn.localeCompare(b.startsOn)).slice(0,12);
    const coursesHtml=courses.length?'<h2>Corsi con inizio dichiarato</h2><ul class="list">'+
      courses.map(x=>'<li><a href="'+escape(x.sourceUrl)+'" rel="noopener noreferrer">'+
        escape(x.title)+'</a> · inizio indicato '+escape(x.startsOn)+
        ' · iscrizioni da riconfermare</li>').join('')+'</ul>':'';
    const news=(e.boardItems||[]).filter(x=>x.sourceUrl?.startsWith('https://')&&x.title&&(x.publishedAt||x.publishedOn))
      .slice(0,12);
    const newsHtml=news.length?'<h2>Ultimi aggiornamenti documentati</h2><ul class="list">'+
      news.map(x=>'<li><a href="'+escape(x.sourceUrl)+'" rel="noopener noreferrer">'+
        escape(x.title)+'</a> · pubblicazione '+escape((x.publishedAt||x.publishedOn).slice(0,10))+
        (x.startsAt?' · inizio attività '+escape(x.startsAt.slice(0,10)):'')+'</li>').join('')+'</ul>':'';
    page({
      atlas:{kind:'cai',id:e.id,name,territory:e.headOffice?.addressLines?.slice(1)},
      path:'sezioni-cai/'+e.slug+'/',
      title:name+' · Sede, corsi e notizie · Cima Becco',
      description:(description||name+' · anagrafica e contatti istituzionali in verifica').slice(0,300),
      image:mark?.url||imgs.find(m=>m.kind==='photo')?.url||null,
      seo:{kind:'cai',name,city:e.headOffice?.addressLines?.[1],address:e.headOffice?.addressLines?.[0],phone:e.contacts?.find(c=>c.type==='telefono')?.value,email:e.contacts?.find(c=>c.type==='email')?.value,board:verifiedLinks.length>0,approvedDescription:editorialDescription,specificDescription:description},
      noindex:!indexable,
      jsonLd:{'@context':'https://schema.org','@graph':[
        {'@type':'Organization',name,url:SITE+'/sezioni-cai/'+e.slug+'/',
         ...(official?{sameAs:official}:{}),
         ...(address?{address:{'@type':'PostalAddress',streetAddress:address}}:{}),
         ...(year?{foundingDate:String(year)}:{}),
         ...(description?{description}:{}),
         ...(mark?{logo:mark.url}:{})},
        breadcrumbLd([['Sezioni CAI',SITE+'/sezioni-cai/'],[name,null]])]},
      body:crumbs([['Sezioni CAI',SITE+'/sezioni-cai/'],[name]])+
       '<h1>'+escape(name)+'</h1>'+
       '<p class="sub">'+(e.subtype==='cai_subsection'?'Sottosezione':'Sezione')+' · Atlante organizzazioni CAI</p>'+
       (mark?'<figure><img src="'+escape(mark.url)+'" alt="'+escape(name)+'"></figure>':'')+
       (address?'<p><strong>Sede legale dichiarata:</strong> '+escape(address)+'</p>':'')+
       (year?'<p><strong>Fondata nel:</strong> '+escape(year)+'</p>':'')+
       (description?'<p class="cima-seo-lead">'+escape(description)+'</p>':'<p>Dati istituzionali in aggiornamento. Le informazioni non corroborate non sono pubblicate.</p>')+
       (official?'<p><a href="'+escape(official)+'" rel="noopener noreferrer">Sito ufficiale della sezione</a></p>':'')+
       (sourceLink?'<p><a href="'+escape(sourceLink)+'" rel="noopener noreferrer">Anagrafica ufficiale CAI</a></p>':'')+
       boardHtml+coursesHtml+newsHtml+
       '<p class="cima-seo-warning">La pubblicazione di un corso non dimostra disponibilità di posti né data attuale. Verifica eventuali modifiche presso l’organizzazione.</p>'
    });
  }
}

const placeUrlBySlug = new Map();
const placeSpecs = [];
// Coarse country boxes for the local hills (the same ones src/lib/regions.ts
// uses to label cards), checked in order.
const REGIONS = [
  ['Singapore', 103.6, 1.16, 104.1, 1.48], ['Hong Kong', 113.82, 22.15, 114.44, 22.57], ['Taiwan', 119.3, 21.8, 122.1, 25.4],
  ['Malaysia', 99.6, 0.85, 119.3, 7.4], ['Thailand', 97.3, 5.6, 105.7, 20.5], ['Vietnam', 102.1, 8.4, 109.5, 23.4],
  ['Philippines', 116.9, 4.6, 126.6, 21.1], ['Indonesia', 95, -11, 141, 6], ['Japan', 129.4, 30.9, 145.9, 45.6],
  ['South Korea', 125.8, 33.1, 129.6, 38.7], ['Australia', 112.9, -43.7, 153.7, -10.6], ['New Zealand', 166.4, -47.3, 178.6, -34.4],
];
const regionOf = (lng, lat) => REGIONS.find(([, w, s, e, n]) => lng >= w && lng <= e && lat >= s && lat <= n)?.[0] ?? null;
const routesByVenue = new Map();
for (const route of routes) for (const slug of route.venueSlugs ?? []) routesByVenue.set(slug, [...(routesByVenue.get(slug) ?? []), route]);

// Hills and mountains in the local data (blocks and stairwells are thousands of
// near-identical pages, so they stay in the app).
for (const venue of venues) {
  if (venue.type !== 'hill' || /^[\d\s.,m]+$/i.test(venue.name)) continue;
  const text = descriptions[venue.slug]?.text || (venue.notes && !venue.notes.startsWith('Summit elevation from') ? venue.notes : '');
  placeSpecs.push({
    slug: venue.slug,
    name: venue.name,
    lat: venue.lat,
    lng: venue.lng,
    heightM: venue.summitM ?? venue.gainM,
    kind: 'hill',
    country: regionOf(venue.lng, venue.lat),
    countryCode: null,
    text,
    photo: venue.photo,
    routesHere: routesByVenue.get(venue.slug) ?? [],
  });
}

// The world's tallest summits from the peaks index.
const peaksByCountry = new Map();
for (const [id, name, lat, lng, ele, , code, feature] of index.top) {
  // Ranges (MTS, HLLS) are areas, not summits you can stand on.
  if (feature === 'MTS' || feature === 'HLLS') continue;
  const slug = peakSlug(id, lat, lng);
  const stored = peakPhotos[slug];
  const photo = stored ? { file: stored[0], credit: stored[2], licence: stored[3], source: 'Wikimedia Commons' } : null;
  const country = code ? countryName(code) : null;
  placeSpecs.push({ slug, name, lat, lng, heightM: ele, kind: 'hill', country, countryCode: code || null, text: descriptions[slug]?.text || '', photo, routesHere: [] });
  if (code) peaksByCountry.set(code, [...(peaksByCountry.get(code) ?? []), { slug, name, ele, lat, lng }]);
}

// The local data's hills (Mount Fuji among them) are not in the world index,
// so add them to their country's list too.
const codeByName = new Map(Object.keys(index.byCountry).map((code) => [countryName(code), code]));
for (const venue of venues) {
  if (venue.type !== 'hill' || !venue.summitM) continue;
  const code = codeByName.get(regionOf(venue.lng, venue.lat));
  if (code) peaksByCountry.set(code, [...(peaksByCountry.get(code) ?? []), { slug: venue.slug, name: venue.name, ele: venue.summitM, lat: venue.lat, lng: venue.lng }]);
}

// Write the place pages that fit: places with routes, a photo or a written
// description first, then the tallest.
const countFiles = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, entry) => n + (entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1), 0);
const refugeAliases = alpinePlaces.filter(p=>(p.kind==='rifugio'||p.kind==='bivacco') && canonicalAtlasSlug(p)!==p.slug).length;
const formerRefugeAliases=alpinePlaces.filter(p=>p.kind==='bivacco'&&(p.seoLegacyRefugeAlias||p.classificationEvidence?.previousKind==='rifugio')).reduce((n,p)=>n+(canonicalAtlasSlug(p)===p.slug?1:2),0);
// Unlisted admin entry for GitHub Pages; no private data is baked into the shell.
const adminDir=join(DIST,'amministrazione');
rmSync(adminDir,{recursive:true,force:true});
const manageDir=join(DIST,'gestione');
rmSync(manageDir,{recursive:true,force:true});
const dossierManagementEnabled=process.env.VITE_ORG_DOSSIER_MANAGEMENT_ENABLED==='true';
// These isolated, opt-in admin chunks must not displace any public place.
const privateAdminAssets=editorialAdminEnabled&&existsSync(join(DIST,'assets'))
  ? readdirSync(join(DIST,'assets')).filter(f=>/^EditorialAdminPage-[\w-]+\.(?:js|css)$/.test(f)).length : 0;
const privateManageAssets=dossierManagementEnabled&&existsSync(join(DIST,'assets'))
  ? readdirSync(join(DIST,'assets')).filter(f=>/^DossierManagementPage-[\w-]+\.(?:js|css)$/.test(f)).length : 0;
const reserved = countFiles(DIST) - privateAdminAssets - privateManageAssets + Object.keys(index.byCountry).length + routes.length +
  alpinePlaces.length + refugeAliases + formerRefugeAliases + trekProjects.length + summits.length * 2 + naturalPasses.length + naturalLakes.length + 17;
const room = Math.max(0, MAX_FILES - reserved);
const score = (spec) => (spec.routesHere.length ? 4 : 0) + (spec.photo ? 2 : 0) + (spec.text ? 1 : 0);
placeSpecs.sort((a, b) => score(b) - score(a) || (b.heightM ?? 0) - (a.heightM ?? 0));
for (const spec of placeSpecs.slice(0, room)) placePage(spec);

// Source-verified alpine summit dossiers supplement the existing GeoNames map.
// The old gn-ID permalink is retained as a noindex redirect, not a second
// indexable page. The live map continues to use the stable legacy venue slug.
for (const e of summits) {
  const legacy=(e.slugAliases||[]).find(s=>publishedSummitLegacySlugs.has(s));
  if(!legacy)continue;
  const photo=e.media.find(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.author&&m.licence);
  const p=e.geo.point;
  const height=e.facts?.elevationM?.value??e.facts?.wikidataElevationReportedM?.value;
  const wikipedia=e.textSources.find(t=>t.text&&t.sourceUrl)?.text||'';
  const approvedDescription=atlasReleaseDelta?.editorialDescription('summit',e.id)?.trim()||null;
  const narrative=approvedDescription||wikipedia;
  const near=(e.relations||[]).filter(rel=>rel.type==='near'&&rel.target?.slug&&
    ['refuge','bivouac','shelter'].includes(rel.target.kind)&&
    Number.isFinite(rel.straightLineKm)).slice(0,6);
  const href=SITE+'/cime/'+encodeURIComponent(e.slug)+'/';
  const summary=e.name+(Number.isFinite(height)?', '+metres(height):'')+
    '. '+wikipedia.slice(0,200);
  const nearHtml=near.length?
    '<section class="cima-seo-related"><h2>Rifugi e bivacchi nei dintorni</h2>'+
    near.map(rel=>'<a href="'+SITE+'/'+(rel.target.kind==='refuge'?'rifugi':'bivacchi')+'/'+
      encodeURIComponent(rel.target.slug)+'/"><strong>'+escape(rel.target.name)+
      '</strong><small>'+escape(rel.straightLineKm)+' km in linea d’aria, non un accesso verificato</small></a>').join('')+
    '</section>':'';
  const alt=e.facts?.wikidataElevationReportedM?.value;
  const metrics='<ul class="facts cima-seo-facts">'+[
    ...(Number.isFinite(height)?[['Quota GeoNames',metres(height)]]:[]),
    ...(Number.isFinite(alt)&&alt!==height?[['Quota riportata su Wikidata',metres(alt)]]:[]),
    ['Coordinate',p.lat.toFixed(4)+', '+p.lng.toFixed(4)]
  ].map(([label,value])=>'<li><strong>'+escape(value)+'</strong>'+escape(label)+'</li>').join('')+'</ul>';
  page({
    atlas:{kind:'summit',id:e.id,name:e.name,aliases:sourceIdentityAliases(e.sourceIds),territory:catalogTerritory(e.administrativeHierarchy?.province,e.administrativeHierarchy?.region)},
    path:'cime/'+e.slug+'/',
    title:e.name+(Number.isFinite(height)?' ('+metres(height)+')':'')+' · Storia e territorio | Cima Becco',
    description:approvedDescription||summary.slice(0,295),
    seo:{kind:'summit',name:e.name,approvedDescription},
    image:photo?.url,
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'Place','@id':href+'#cima',name:e.name,url:href,description:narrative,
       geo:{'@type':'GeoCoordinates',latitude:p.lat,longitude:p.lng,
         ...(Number.isFinite(height)?{elevation:height}: {})},
       ...(photo?.url?{image:photo.url}:{}),
       identifier:[{'@type':'PropertyValue',propertyID:'GeoNames',value:e.sourceIds.geonames},
                   {'@type':'PropertyValue',propertyID:'Wikidata',value:e.sourceIds.wikidata}],
       ...(e.localNames?.length?{alternateName:e.localNames.map(a=>a.value)}:{})},
      breadcrumbLd([['Cime',SITE+'/cime/'],[e.name,null]])
    ]},
    body:crumbs([['Cime',SITE+'/cime/'],[e.name]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · CIMA DOCUMENTATA</div>'+
      '<h1>'+escape(e.name)+'</h1>'+
      (photo?.url?'<figure class="cima-seo-photo"><img src="'+escape(photo.url)+
        '" alt="'+escape('Fotografia documentata di '+e.name)+'" loading="lazy"></figure>':'')+
      metrics+'<section class="cima-seo-body"><h2>Territorio e caratteristiche</h2>'+
      narrative.split(/\r?\n\s*\r?\n/).map(text=>'<p>'+escape(text)+'</p>').join('')+'</section>'+nearHtml+
      '<p class="sub">Le quote delle diverse fonti non vanno confuse con misure certificate. '+
      'La vicinanza dei sentieri e dei rifugi non garantisce accessibilità o condizioni di sicurezza.</p>'+
      '<p><a class="cta" href="'+appLink('#venue/'+encodeURIComponent(legacy))+
      '">Esplora la cima sulla mappa</a></p>'
  });
  placeUrlBySlug.set(legacy,href);
  const path='place/'+legacy+'/';
  const listed=pages.indexOf(SITE+'/'+path);
  if(listed>=0)pages.splice(listed,1);
  const aliasFile=join(DIST,path,'index.html');
  mkdirSync(dirname(aliasFile),{recursive:true});
  writeFileSync(aliasFile,'<!doctype html><html lang="it"><head><meta charset="utf-8">'+
    '<meta name="robots" content="noindex,follow"><link rel="canonical" href="'+escape(href)+'">'+
    '<meta http-equiv="refresh" content="0;url='+escape(href)+'"></head><body>'+
    '<p><a href="'+escape(href)+'">'+escape(e.name)+'</a></p></body></html>');
}
for(const e of c2cSummits){
  const p=e.geo.point,h=e.facts.elevationM.value;
  const approvedDescription=atlasReleaseDelta?.editorialDescription('summit',e.id)?.trim()||null;
  const narrative=approvedDescription||e.shortSummary;
  const href=SITE+'/cime/'+e.slug+'/';
  page({path:'cime/'+e.slug+'/',noindex:true,
    atlas:{kind:'summit',id:e.id,name:e.name,aliases:e.sourceIds.geonames?[e.id,'geonames:'+e.sourceIds.geonames]:[e.id]},
    title:e.name+' ('+metres(h)+') | Cima Becco',
    description:approvedDescription||e.shortSummary.slice(0,295),
    seo:{kind:'summit',name:e.name,approvedDescription},
    jsonLd:{'@context':'https://schema.org','@type':'Place',name:e.name,url:href,
      ...(approvedDescription?{description:approvedDescription}:{}),
      geo:{'@type':'GeoCoordinates',latitude:p.lat,longitude:p.lng,elevation:h}},
    body:crumbs([['Cime',SITE+'/cime/'],[e.name]])+
      '<h1>'+escape(e.name)+'</h1><ul class="facts"><li><strong>'+escape(metres(h))+'</strong>Quota</li><li><strong>'+escape(p.lat.toFixed(5)+', '+p.lng.toFixed(5))+'</strong>Coordinate</li></ul>'+
      '<section class="cima-seo-body"><h2>Territorio e caratteristiche</h2>'+narrative.split(/\r?\n\s*\r?\n/).map(text=>'<p>'+escape(text)+'</p>').join('')+'</section>'+
      '<p><a class="cta" href="'+appLink('#venue/'+encodeURIComponent(e.slugAliases[0]))+'">Esplora la cima sulla mappa</a></p>'
  });
  placeUrlBySlug.set(e.slugAliases[0],href);
  const aliasFile=join(DIST,'cime','c2c-'+e.sourceIds.camptocamp,'index.html');
  if(existsSync(aliasFile))throw Error('C2C summit alias collision');
  mkdirSync(dirname(aliasFile),{recursive:true});
  writeFileSync(aliasFile,'<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><link rel="canonical" href="'+escape(href)+'"><meta http-equiv="refresh" content="0;url='+escape(href)+'"></head><body><a href="'+escape(href)+'">'+escape(e.name)+'</a></body></html>');
}
if(summits.length||c2cSummits.length) {
  page({path:'cime/',title:'Cime alpine e montagne documentate | Cima Becco',
    description:'Cime alpine con dati GeoNames e Wikidata verificati, fotografie Commons attribuite e testi documentati.',
    jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Cime alpine',url:SITE+'/cime/'},
    body:crumbs([['Cime']])+'<h1>CIME DOCUMENTATE.</h1>'+
      '<p class="cima-seo-lead">Dossier documentati e schede geografiche delle cime, con quote e coordinate.</p>'+
      '<ul class="list">'+[...summits,...c2cSummits].map(e=>'<li><a href="'+SITE+'/cime/'+
         encodeURIComponent(e.slug)+'/">'+escape(e.name)+'</a></li>').join('')+'</ul>'});
}

// Verified natural pass dossiers: a unique canonical /passi/<slug>/ path.
// No pass access, route crossing, potable water or road opening is inferred.
for (const e of naturalPasses) {
  const geo=e.geo.point;
  const primary=e.facts?.elevationM;
  const altitude=primary?.value;
  const photo=e.media.find(m=>m.kind==='photo' && m.subjectVerified && m.reuseAllowed &&
    m.sourceId==='wikidata:'+e.sourceIds.wikidata+':P18');
  const narrative=e.textSources.find(t=>t.text?.length>=120 &&
    t.sourceId?.startsWith('wikipedia:it:'))?.text||'';
  if(!photo || !narrative || !Number.isFinite(altitude))continue;
  const href=SITE+'/passi/'+encodeURIComponent(e.slug)+'/';
  const typeName=e.subtype==='saddle'?'Sella o forcella':'Passo alpino';
  const approvedDescription=atlasReleaseDelta?.editorialDescription('pass',e.id);
  const summary=e.name+', '+metres(altitude)+'. '+narrative.slice(0,210);
  const wikiAlt=e.facts?.wikidataElevationReportedM?.value;
  const alternatives=(e.factsAlternatives||[]).filter(x=>x.key==='elevationM'&&
    typeof x.fact?.value==='number'&&x.fact.value!==altitude);
  const facts=[
    [primary.method==='estimated'?'Quota GeoNames · stima DEM':'Quota GeoNames · registrata',metres(altitude)],
    ...(Number.isFinite(wikiAlt)&&wikiAlt!==altitude?[['Quota dichiarata Wikidata',metres(wikiAlt)]]:[]),
    ['Coordinate',geo.lat.toFixed(4)+', '+geo.lng.toFixed(4)]
  ];
  const other=alternatives.map(x=>'<p class="cima-seo-warning">'+
    'Quota riportata nella voce enciclopedica: '+escape(metres(x.fact.value))+
    '. Le fonti mantengono metodi distinti.</p>').join('');
  page({
    atlas:{kind:'pass',id:e.id,name:e.name,aliases:sourceIdentityAliases(e.sourceIds),territory:catalogTerritory(e.administrativeHierarchy?.province,e.administrativeHierarchy?.region)},
    path:'passi/'+e.slug+'/',
    title:e.name+' ('+metres(altitude)+') · '+typeName+' | Cima Becco',
    description:summary.slice(0,295),
    seo:{approvedDescription},
    image:photo.url,
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'Place','@id':href+'#passo',name:e.name,url:href,
       description:approvedDescription||narrative,
       geo:{'@type':'GeoCoordinates',latitude:geo.lat,longitude:geo.lng,elevation:altitude},
       image:photo.url,
       identifier:[{'@type':'PropertyValue',propertyID:'GeoNames',value:e.sourceIds.geonames},
                   {'@type':'PropertyValue',propertyID:'Wikidata',value:e.sourceIds.wikidata}],
       ...(e.localNames?.length?{alternateName:e.localNames.map(a=>a.value)}:{})},
      breadcrumbLd([['Passi',SITE+'/passi/'],[e.name,null]])
    ]},
    body:crumbs([['Passi',SITE+'/passi/'],[e.name]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · '+escape(typeName.toUpperCase())+'</div>'+
      '<h1>'+escape(e.name)+'</h1>'+
      '<figure class="cima-seo-photo"><img loading="lazy" src="'+escape(photo.url)+
      '" alt="'+escape('Immagine documentata associata a '+e.name)+'"></figure>'+
      '<ul class="facts cima-seo-facts">'+facts.map(([key,value])=>
      '<li><strong>'+escape(value)+'</strong>'+escape(key)+'</li>').join('')+'</ul>'+
      other+
      '<section class="cima-seo-body"><h2>Territorio e caratteristiche</h2>'+
      (approvedDescription||narrative).split(/\n\s*\n/).map(x=>'<p>'+escape(x)+'</p>').join('')+'</section>'+
      '<p class="cima-seo-warning">I sentieri cartografati e i rifugi vicini non certificano un accesso diretto, l’apertura stradale né condizioni di sicurezza.</p>'+
      '<p><a class="cta" href="'+href+'">ESPLORA IL PASSO NELL’ATLANTE</a></p>'
  });
}
if(naturalPasses.length) {
  page({
    path:'passi/',
    title:'Passi e forcelle delle Alpi · Atlante Cima Becco',
    description:'Valichi alpini con quota, toponimi, fotografie licenziate e informazioni GeoNames e Wikidata documentate.',
    jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Passi e forcelle delle Alpi',url:SITE+'/passi/'},
    body:crumbs([['Passi']])+'<h1>PASSI. NON SCORCIATOIE.</h1>'+
      '<p class="cima-seo-lead">Solo dossier territoriali verificati. Coordinate e tracce vicine non garantiscono percorribilità.</p>'+
      '<ul class="list">'+naturalPasses.map(e=>'<li><a href="'+SITE+'/passi/'+
        encodeURIComponent(e.slug)+'/">'+escape(e.name)+'</a></li>').join('')+'</ul>'
  });
}

// Source verified lake G2. The shoreline is rendered by the existing map and
// never becomes a claimed beach, trail crossing or official water surface.
for(const e of naturalLakes){
  const p=e.geo.point;
  const altitude=e.facts.elevationM.value;
  const surface=e.facts.osmMappedWaterSurfaceKm2.value;
  const photo=e.media.find(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed &&
    m.sourceId==='wikidata:'+e.sourceIds.wikidata+':P18');
  const narrative=e.textSources.find(t=>t.text?.length>=120 &&
    t.sourceId?.startsWith('wikipedia:it:'))?.text;
  if(!photo||!narrative||!Number.isFinite(altitude)||!Number.isFinite(surface))continue;
  const href=SITE+'/laghi/'+encodeURIComponent(e.slug)+'/';
  const kindName=e.subtype==='lake'?'Lago alpino':'Invaso artificiale';
  const areaText=surface<1?
    Number((surface*100).toFixed(1)).toLocaleString('it-IT')+' ha':
    Number(surface.toFixed(2)).toLocaleString('it-IT')+' km²';
  const title=e.name+' ('+metres(altitude)+') · '+kindName+' | Cima Becco';
  const approvedDescription=atlasReleaseDelta?.editorialDescription('lake',e.id);
  const intro=e.name+', quota '+metres(altitude)+'. '+narrative.slice(0,210);
  page({
    atlas:{kind:'lake',id:e.id,name:e.name,aliases:sourceIdentityAliases(e.sourceIds),territory:catalogTerritory(e.administrativeHierarchy?.province,e.administrativeHierarchy?.region)},
    path:'laghi/'+e.slug+'/',title,description:intro.slice(0,295),image:photo.url,seo:{approvedDescription},
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':e.subtype==='lake'?'LakeBodyOfWater':'BodyOfWater',
       '@id':href+'#lago',name:e.name,url:href,description:approvedDescription||narrative,
       geo:{'@type':'GeoCoordinates',latitude:p.lat,longitude:p.lng,elevation:altitude},
       image:photo.url,
       additionalProperty:[{
         '@type':'PropertyValue',name:'Superficie cartografata OpenStreetMap, misura derivata',
         value:surface,unitCode:'KMK',
       }],
       identifier:[
         {'@type':'PropertyValue',propertyID:'GeoNames',value:e.sourceIds.geonames},
         {'@type':'PropertyValue',propertyID:'Wikidata',value:e.sourceIds.wikidata},
         {'@type':'PropertyValue',propertyID:'OpenStreetMap',value:e.sourceIds.osm},
       ],
       ...(e.localNames?.length?{alternateName:e.localNames.map(a=>a.value)}:{})},
      breadcrumbLd([['Laghi',SITE+'/laghi/'],[e.name,null]])
    ]},
    body:crumbs([['Laghi',SITE+'/laghi/'],[e.name]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · '+escape(kindName.toUpperCase())+'</div>'+
      '<h1>'+escape(e.name)+'</h1>'+
      '<figure class="cima-seo-photo"><img loading="lazy" src="'+escape(photo.url)+
        '" alt="'+escape('Immagine documentata associata a '+e.name)+'"></figure>'+
      '<ul class="facts cima-seo-facts">'+
      '<li><strong>'+escape(metres(altitude))+'</strong>'+
        escape(e.facts.elevationM.method==='estimated'?'Quota GeoNames · stimata DEM':'Quota GeoNames · registrata')+'</li>'+
      '<li><strong>'+escape(areaText)+'</strong>Superficie mappata OSM · non ufficiale</li>'+
      '<li><strong>'+escape(p.lat.toFixed(4)+', '+p.lng.toFixed(4))+'</strong>Coordinate GeoNames</li>'+
      '</ul>'+
      '<section class="cima-seo-body"><h2>Paesaggio e territorio</h2>'+
      (approvedDescription||narrative).split(/\n\s*\n/).map(x=>'<p>'+escape(x)+'</p>').join('')+'</section>'+
      '<p class="cima-seo-warning">Il perimetro deriva dalla cartografia OSM; la superficie non è una misura ufficiale. '+
      'Riva, balneabilità, potabilità e accessibilità non sono verificate dalla sola mappa.</p>'+
      '<p><a class="cta" href="'+href+'">ESPLORA IL LAGO NELL’ATLANTE</a></p>',
  });
}
// G1 has a source-verified identity and a map point, but still NO G2
// editorial gate: intentionally unindexed. Missing shoreline is not faked.
for(const e of lakePointsG1){
  const href=SITE+'/laghi/identificati/'+encodeURIComponent(e.slug)+'/';
  const p=e.geo.point;
  const title=e.localNames?.find(x=>x.language==='it')?.value||e.name;
  const article=e.textSources?.[0]?.text||null;
  const image=e.media?.find(m=>m.kind==='photo'&&m.subjectVerified===true&&
    m.reuseAllowed===true&&m.sourceId==='wikidata:'+e.sourceIds.wikidata+':P18');
  const alt=e.facts?.elevationM;
  const mapped=e.facts?.osmMappedWaterSurfaceKm2;
  const coords=p.lat.toFixed(5)+', '+p.lng.toFixed(5);
  const detail=article||(
    title+' è identificato dai riferimenti indipendenti GeoNames e Wikidata. '+
    'La scheda è un profilo G1 senza il dossier editoriale completo.');
  const desc=(title+'. Identità GeoNames e Wikidata verificata. '+
    (e.geo.area?'Perimetro OSM associato. ':'Contorno dello specchio d’acqua non disponibile. ')+
    detail.slice(0,140)).slice(0,300);
  const facts=[
    ['Coordinate GeoNames',coords],
    ...(typeof alt?.value==='number'&&Number.isFinite(alt.value)?
        [['Quota GeoNames '+(alt.method==='estimated'?'· stimata':'· riportata'),metres(alt.value)]]:[]),
    ...(e.geo.area&&typeof mapped?.value==='number'&&Number.isFinite(mapped.value)?
        [['Superficie derivata dal contorno OSM',
          (mapped.value<1?(mapped.value*100).toLocaleString('it-IT',{maximumFractionDigits:2})+' ha':
            mapped.value.toLocaleString('it-IT',{maximumFractionDigits:2})+' km²')]]:[]),
  ];
  page({
    path:'laghi/identificati/'+e.slug+'/',
    noindex:true,
    title:title+' · Lago identificato G1 (noindex) | Cima Becco',
    description:desc,image:image?.url,
    jsonLd:{'@context':'https://schema.org','@type':'WebPage',
      name:title+' · Identità geografica verificata, approfondimento in corso',
      url:href,description:desc,
      isPartOf:{'@type':'CollectionPage',url:SITE+'/laghi/'}},
    body:crumbs([['Laghi',SITE+'/laghi/'],[title]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · IDENTITÀ VERIFICATA G1 · NOINDEX</div>'+
      '<h1>'+escape(title)+'</h1>'+
      (image?'<figure class="cima-seo-photo"><img loading="lazy" src="'+escape(image.url)+
        '" alt="'+escape('Fotografia associata a '+title+' tramite Wikidata P18')+'"></figure>':'')+
      '<p class="cima-seo-lead">'+escape(desc)+'</p>'+
      '<ul class="facts cima-seo-facts">'+facts.map(([label,value])=>
        '<li><strong>'+escape(value)+'</strong>'+escape(label)+'</li>').join('')+'</ul>'+
      (article?'<section class="cima-seo-body"><h2>Paesaggio e territorio</h2><p>'+
        escape(article)+'</p></section>':'')+
      '<p class="cima-seo-warning">'+(e.geo.area?
        'Il contorno OSM è cartografia verificata, non una certificazione di accesso. ':
        'Le coordinate GeoNames non sono una riva né un punto di accesso. ')+
      'Balneabilità, potabilità, apertura e percorribilità non sono dedotte dalla mappa.</p>'+
      '<p><a class="cta" href="'+href+'">APRI LA SCHEDA GEOGRAFICA</a></p>',
  });
}
// Independent evidence pages: noindex,follow; NOT a unique/verified lake,
// no schema.org LakeBodyOfWater assertion, no G2 relation or claimed access.
for(const row of lakePreviews) {
  const href=SITE+'/laghi/censiti/'+row.previewSlug+'/';
  const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
  const fmt=(v,d=0)=>v.toLocaleString('it-IT',{maximumFractionDigits:d});
  const areaText=number(row.agencyReportedAreaM2)
    ?fmt(row.agencyReportedAreaM2/10000,2)+' ha · superficie dichiarata dall’ente'
    :fmt(row.derivedMappedKm2*100,2)+' ha · superficie dal perimetro WFS';
  const where=row.municipalityReported?' · '+row.municipalityReported:'';
  const kind=row.rawClass?'Classificazione della fonte: '+row.rawClass:
    'Tipologia naturale/artificiale non ancora confermata';
  const intro='Scheda di censimento '+row.name+where+'. '+areaText+
    '. Informazioni dell’ente cartografico, identità fra archivi e fotografia non ancora verificate.';
  const items=[
    ['Superficie',areaText],
    ...(number(row.agencyReportedElevationM)?[['Quota dichiarata',fmt(row.agencyReportedElevationM)+' m']]:[]),
    ...(number(row.agencyReportedVolumeM3)?[['Volume dichiarato',fmt(row.agencyReportedVolumeM3)+' m³']]:[]),
    ...(number(row.agencyReportedLengthM)?[['Lunghezza dichiarata',fmt(row.agencyReportedLengthM)+' m']]:[]),
    ...(number(row.agencyReportedWidthM)?[['Larghezza dichiarata',fmt(row.agencyReportedWidthM)+' m']]:[]),
  ];
  page({
    path:'laghi/censiti/'+row.previewSlug+'/',
    title:row.name+' · Scheda di censimento non verificata | Cima Becco',
    description:intro.slice(0,285),
    noindex:true,
    jsonLd:{'@context':'https://schema.org','@type':'WebPage',
      name:row.name+' · Censimento in verifica',url:href,
      isPartOf:{'@type':'CollectionPage',url:SITE+'/laghi/'},
      description:intro},
    body:crumbs([['Laghi',SITE+'/laghi/'],[row.name]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · CENSIMENTO UFFICIALE / IN VERIFICA</div>'+
      '<h1>'+escape(row.name)+'</h1>'+
      '<p class="cima-seo-lead">'+escape(intro)+'</p>'+
      '<ul class="facts cima-seo-facts">'+items.map(([label,value])=>
         '<li><strong>'+escape(value)+'</strong>'+escape(label)+'</li>').join('')+'</ul>'+
      '<section class="cima-seo-body"><h2>Informazioni disponibili</h2>'+
      '<p>'+escape(kind)+'. '+escape(row.municipalityReported?
         'Comune riportato dalla fonte: '+row.municipalityReported+'. ':'')+
      'Questa è una singola scheda di censimento, non un dossier G2 e non una conferma dell’identità tra archivi.</p></section>'+
      '<p class="cima-seo-warning">Il perimetro riportato deriva dal WFS originale: '+
      'non identifica un accesso alle rive e non dimostra potabilità, balneabilità o sicurezza. '+
      'Le eventuali fotografie richiedono una verifica indipendente.</p>'+
      '<p><a class="cta" href="'+href+'">APRI LA MAPPA E I DATI DI CENSIMENTO</a></p>',
  });
}
if(naturalLakes.length){
  page({
    path:'laghi/',
    title:'Laghi alpini e invasi documentati · Cima Becco',
    description:'Laghi alpini e invasi con geometrie OSM verificate, nomi GeoNames e Wikidata, fotografie Commons e testi documentati.',
    jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',
      name:'Laghi alpini documentati',url:SITE+'/laghi/'},
    body:crumbs([['Laghi']])+'<h1>LAGHI. SENZA SPONDE INVENTATE.</h1>'+
      '<p class="cima-seo-lead">Solo bacini con identità, perimetro e fonti documentate. Nessuna deduzione su accessi, potabilità e balneabilità.</p>'+
      '<ul class="list">'+naturalLakes.map(e=>'<li><a href="'+SITE+'/laghi/'+
        encodeURIComponent(e.slug)+'/">'+escape(e.name)+'</a></li>').join('')+'</ul>',
  });
}

if (placeSpecs.length > room) console.warn(`SEO: ${(placeSpecs.length - room).toLocaleString('en')} place pages left out to stay under ${MAX_FILES.toLocaleString('en')} files.`);

// One page per country: its tallest summits.
for (const [code, [count]] of Object.entries(index.byCountry)) {
  const name = countryName(code);
  // Tallest first, skipping points within 3 km of a taller one (a summit's own sub-peaks).
  const peaks = [];
  for (const peak of (peaksByCountry.get(code) ?? []).sort((a, b) => b.ele - a.ele)) {
    const near = peaks.some((other) => 6371000 * Math.hypot(((peak.lat - other.lat) * Math.PI) / 180, (((peak.lng - other.lng) * Math.PI) / 180) * Math.cos((peak.lat * Math.PI) / 180)) < 3000);
    if (!near) peaks.push(peak);
    if (peaks.length === 40) break;
  }
  if (peaks.length === 0) continue;
  const description = `The highest peaks in ${name}, from ${peaks[0].name} (${metres(peaks[0].ele)}) down. ${count.toLocaleString('en')} summits in ${name} are on the Cima Becco map, with GPX routes, photos and weather.`;
  const [, west, south, east, north] = index.byCountry[code];
  page({
    path: `country/${code.toLowerCase()}/`,
    noindex: !['IT','AT','CH','FR','DE','SI','LI','MC'].includes(code),
    title: `Highest peaks in ${name} · Cima Becco`,
    description,
    image: photoUrl(peakPhotos[peaks[0].slug]?.[0]),
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'ItemList',
          name: `Highest peaks in ${name}`,
          itemListElement: peaks.map((peak, i) => ({ '@type': 'ListItem', position: i + 1, name: peak.name, url: placeUrlBySlug.get(peak.slug) ?? appLink(`#venue/${peak.slug}`) })),
        },
        breadcrumbLd([[name, null]]),
      ],
    },
    body: `${crumbs([[name]])}
<h1>Highest peaks in ${escape(name)}</h1>
<p class="sub">${count.toLocaleString('en')} summits mapped</p>
<p>${escape(description)}</p>
<ul class="list">${peaks.map((peak) => `<li><a href="${placeUrlBySlug.get(peak.slug) ?? appLink(`#venue/${peak.slug}`)}">${escape(peak.name)}</a> · ${metres(peak.ele)}</li>`).join('')}</ul>
<p><a class="cta" href="${appLink(`#map/${[west, south, east, north].map((n) => n.toFixed(4)).join(',')}`)}">See ${escape(name)} on the map</a></p>`,
  });
}

// Presentazione editoriale dei GPX: tenere sincronizzata la logica con src/lib/routeEditorial.ts.
function trailArea(route) {
  const p = route.coordinates?.[Math.floor((route.coordinates?.length ?? 1)/2)] ?? [0,0];
  const [lng,lat] = p;
  if (lat>46.1 && lat<47.2 && lng>=10.8 && lng<12) return 'Dolomiti occidentali';
  if (lat>46.1 && lat<47.2 && lng>=12 && lng<13.5) return 'Dolomiti orientali';
  if (lat>45 && lat<47.8 && lng>=6 && lng<11) return 'Alpi occidentali e centrali';
  if (lat>45 && lat<47.8 && lng>=11 && lng<17) return 'Alpi orientali';
  if (lat>43.3 && lat<=45.5) return 'Appennino settentrionale';
  if (lat>40.5 && lat<=43.5) return 'Appennino centrale';
  return 'Italia';
}
function routeDestinationNames(route) {
  const stays = (route.stops || []).filter(s=>(s.kind==='rifugio'||s.kind==='bivacco') && s.distanceM<=180);
  const preferred = [...stays.filter(s=>s.relation==='arrivo'),...stays];
  const chosen=[];
  for(const stop of preferred) if(!chosen.includes(stop.name) && chosen.length<2) chosen.push(stop.name);
  if(!chosen.length) for(const stop of (route.stops||[]).filter(s=>s.kind==='borgo'&&s.distanceM<=350)) {
    if(!chosen.includes(stop.name) && chosen.length<2)chosen.push(stop.name);
  }
  return chosen;
}
function trailName(route) {
  const s=(route.name||'').trim();
  const area=trailArea(route);
  const stops=routeDestinationNames(route);
  const destination=stops.length?stops.join(' · '):area;
  const numbered=numberedTrailTitle(route);
  if(numbered)return numbered;
  if(/^sentiero si$/i.test(s))return 'Sentiero Italia · '+destination;
  if(/^sentiero\s+\d+[a-z]?$/i.test(s))return s+' · '+destination;
  if(!s||/^route\s*\d+$/i.test(s))return (route.activity==='ferrata'?'Via ferrata':'Escursione')+' · '+destination;
  if(stops.length && s.length<54 && !s.toLowerCase().includes(stops[0].toLowerCase()))return s+' · '+stops[0];
  return s;
}
function trailMood(route) {
  if(route.activity==='ferrata') {
    const n=parseInt(route.viaFerrataScale||'',10);
    if(!n)return ['Scala ferrata non disponibile','GRADO IN LATITANZA'];
    if(n<=2)return ['Ferrata poco difficile','BRACCIA IN GITA'];
    if(n===3)return ['Ferrata impegnativa','AVAMBRACCI IN LEASING'];
    return ['Ferrata molto impegnativa',n>=5?'IL VUOTO TI FA CIAO':'LA ROCCIA TI SGAMA'];
  }
  return ({
    T:['Turistico · CAI T','MERENDEROS'],
    E:['Escursionistico · CAI E',route.gainM>=850&&route.elevationAvailable!==false?'GAMBE IN SCIOPERO':'MUOVI QUELLE GAMBE'],
    EE:['Escursionisti esperti · CAI EE',route.gainM>=900&&route.elevationAvailable!==false?'DO VETO MORE?':'OGGI SI BESTEMMIA'],
    EEA:['Esperti con attrezzatura · CAI EEA','NON FARE IL FENOMENO'],
  })[route.caiDifficulty] || ['Difficoltà da verificare','GRADO IN LATITANZA'];
}
function trailText(route) {
  const raw=(route.description||'').trim();
  const stops=(route.stops||[]).filter(s=>(s.kind==='rifugio'||s.kind==='bivacco')).slice(0,4);
  const villages=(route.stops||[]).filter(s=>s.kind==='borgo').slice(0,3);
  const places=[stops.length?'Nei pressi del tracciato: '+stops.map(s=>s.name).join(', ')+'.':'',
    villages.length?'Località attraversate o nelle vicinanze: '+villages.map(s=>s.name).join(', ')+'.':''].filter(Boolean).join(' ');
  if(raw && !/Tracciato OSM da verificare|non certifica percorribilità|^GPX route/i.test(raw))
    return [raw,places].filter(Boolean).join(' ');
  const area=trailArea(route);
  const editorial=trailNarrative(route,{
    name:trailName(route),area,
    lengthKm:Number.isFinite(route.distanceM)&&route.distanceM>0?route.distanceM/1000:undefined,
  });
  return [editorial,places].filter(Boolean).join(' ');
}
function routeSketch(route) {
  const pts=route.coordinates || [];
  if (pts.length<2) return '';
  const minx=Math.min(...pts.map(p=>p[0])), maxx=Math.max(...pts.map(p=>p[0]));
  const miny=Math.min(...pts.map(p=>p[1])), maxy=Math.max(...pts.map(p=>p[1]));
  const dx=Math.max(.0001,maxx-minx),dy=Math.max(.0001,maxy-miny);
  const scale=Math.min(500/dx,170/dy);
  const ox=(560-dx*scale)/2,oy=(230-dy*scale)/2;
  const path=pts.filter((_,i)=>i%Math.max(1,Math.ceil(pts.length/240))===0||i===pts.length-1).map((p,i)=>(i?'L':'M')+(ox+(p[0]-minx)*scale).toFixed(1)+' '+(230-oy-(p[1]-miny)*scale).toFixed(1)).join(' ');
  return '<div class="route-sketch"><div class="route-sketch-caption">IL TRACCIATO · '+escape(trailArea(route))+'</div><svg viewBox="0 0 560 230" role="img" aria-label="Anteprima schematica del tracciato"><path d="'+path+'" fill="none" stroke="#355d47" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" /></svg><small>Rappresentazione schematica. Apri la mappa per il dettaglio.</small></div>';
}
// Count names as rendered, not raw OSM spellings or slugs. Only actual duplicate names
// get an extra factual qualifier; preserve the permalink and the dossier heading.
const routeTitles=new Map(routes.map(route=>[route.slug,trailName(route)]));
const routeTitleFrequency=new Map();
for(const name of routeTitles.values())routeTitleFrequency.set(name,(routeTitleFrequency.get(name)||0)+1);
// Pagine statiche dei sentieri: testo comprensibile, grafico originale della traccia, dati tecnici.
for (const route of routes) {
  const title = routeTitles.get(route.slug);
  const [level, quip] = trailMood(route);
  const area = trailArea(route);
  const passes = (route.venueSlugs ?? []).map((slug) => venues.find((venue) => venue.slug === slug)).filter(Boolean);
  const image = route.photos?.[0] || null;
  const original = route.sourceUrl?.startsWith('https://') ? route.sourceUrl : null;
  const official = route.officialDescriptionUrl?.startsWith('https://') &&
    !/^https:\/\/[^/]*wikipedia\.org\//i.test(route.officialDescriptionUrl) &&
    (new URL(route.officialDescriptionUrl)).pathname.split('/').filter(Boolean).length >= 2 ? route.officialDescriptionUrl : null;
  const stats = [
    ['Distanza', km(route.distanceM)],
    ['Dislivello positivo', route.elevationAvailable !== false ? metres(route.gainM) + ' (stima)' : 'In elaborazione'],
    ['Andamento', route.loop ? 'Anello' : 'Percorso lineare'],
    ['Difficoltà', level],
  ];
  // Existing published route pages only: recover the source ID, never promote a new route.
  const legacyFerrata=route.activity==='ferrata'&&/^osm-ferrata-[1-9]\d*$/.test(route.slug)&&route.sourceUrl==='https://www.openstreetmap.org/relation/'+route.slug.slice(12);
  const existingExternalHike=route.activity==='hike'&&((/^memo-anpi-[1-9]\d*$/.test(route.slug)&&route.sourceUrl?.startsWith('https://memo.anpi.it/percorsi/'+route.slug.slice(10)+'/')&&route.licence==='MEMO – ANPI · CC BY 4.0')||(/^rpe-piemonte-[a-z0-9]{2,13}$/.test(route.slug)&&route.sourceUrl==='https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon:5202db04-0c5f-4417-b9af-de3949066860'&&route.licence==='Regione Piemonte · CC BY 4.0')||(route.slug==='anello-baccu-e-praidas-monte-ferru'&&route.proposalKind==='closed-loop'&&route.seoIndexable===false));
  const editorialTrailId=route.activity!=='ferrata'&&(/^osm-hiking-[1-9]\d*$/.test(route.slug)||existingExternalHike)?route.slug:null;
  const approvedDescription=editorialTrailId?atlasReleaseDelta?.editorialDescription('trail',editorialTrailId):null;
  const description=approvedDescription||trailText(route);
  page({
    atlas:{kind:'trail',id:editorialTrailId,name:title,...(legacyFerrata?{archiveReason:'legacy_ferrata_geometry',legacySourceId:route.slug}:{})},
    path: `route/${route.slug}/`,
    noindex: route.seoIndexable===false || !(route.coordinates?.length>=2 && Number.isFinite(route.distanceM) && route.distanceM>0),
    title: `${title} · GPX e informazioni | Cima Becco`,
    description: mountainSeoDescription(description),
    seo:{kind:'route',name:title,approvedDescription,ferrata:route.activity==='ferrata',hasGeometry:route.coordinates?.length>=2,licence:route.licence,point:route.coordinates?.[0]?{lat:route.coordinates[0][1],lng:route.coordinates[0][0]}:undefined,
      distanceM:route.distanceM,gainM:route.elevationAvailable!==false?route.gainM:null,
      duplicateName:routeTitleFrequency.get(title)>1,loop:route.loop===true},
    image: image?.url || null,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'CreativeWork', name: title, description, url: `${SITE}/route/${route.slug}/`, isAccessibleForFree: true, ...(image ? { image: image.url } : {}), ...(sourceLicense(route.licence) ? {license:sourceLicense(route.licence)} : {}) },
        breadcrumbLd([[title, null]]),
      ],
    },
    body: `${crumbs([['Percorsi', `${SITE}/#routes`], [title]])}
<article class="cima-seo-trail">
  <div class="cima-seo-eyebrow">${route.activity === 'ferrata' ? 'VIA FERRATA' : route.proposalKind === 'closed-loop' ? 'ANELLO PROPOSTO' : 'ESCURSIONE'} · ${escape(area)}</div>
  <h1>${escape(title)}</h1>
  ${approvedDescription?approvedDescription.split(/\n\s*\n/).map(x=>'<p class="cima-seo-lead">'+escape(x)+'</p>').join(''):`<p class="cima-seo-lead">${escape(description)}</p>`}
  <div class="cima-seo-tags"><span class="fun" title="Soprannome editoriale, non scala tecnica">${escape(quip)}</span><span>${escape(level)}</span>${route.trailRef ? `<span>Segnavia ${escape(route.trailRef)}</span>` : ''}</div>
  ${image ? `<figure class="cima-seo-photo"><img src="${escape(image.url)}" alt="${escape(image.caption || title)}" loading="lazy"><figcaption>Fotografia dell’itinerario</figcaption></figure>` : routeSketch(route)}
  <ul class="facts cima-seo-facts">${stats.map(([label,value]) => `<li><strong>${escape(value)}</strong>${escape(label)}</li>`).join('')}</ul>
  <div class="cima-seo-actions"><a class="cta" href="${appLink(`#route/${route.slug}`)}">Apri sulla mappa · Scarica GPX</a>${original ? `<a class="cima-seo-secondary" href="${escape(original)}" target="_blank" rel="noopener noreferrer">Vedi tracciato OSM ${SEO_ARROW}</a>` : ''}</div>
  <section class="cima-seo-body">${approvedDescription?'':`<h2>Il percorso</h2><p>${escape(description)}</p>`}
    <h2>Segnaletica e informazioni</h2><dl class="cima-seo-details">
      ${route.caiDifficulty ? `<div><dt>Classificazione CAI</dt><dd>${escape(route.caiDifficulty)}</dd></div>` : ''}
      ${route.viaFerrataScale ? `<div><dt>Scala ferrata</dt><dd>${escape(route.viaFerrataScale)}</dd></div>` : ''}
      ${route.sacScale ? `<div><dt>Scala escursionistica SAC</dt><dd>${escape(route.sacScale)}</dd></div>` : ''}
      ${route.trailRef ? `<div><dt>Numero sentiero</dt><dd>${escape(route.trailRef)}</dd></div>` : ''}
      ${route.operator ? `<div><dt>Gestore indicato</dt><dd>${escape(route.operator)}</dd></div>` : ''}
      ${route.network ? `<div><dt>Rete</dt><dd>${escape(route.network)}</dd></div>` : ''}
    </dl>
    ${official ? `<p><a href="${escape(official)}" rel="noopener noreferrer" target="_blank">Consulta la scheda del gestore ${SEO_ARROW}</a></p>` : ''}
    ${passes.length ? `<h2>Cime e luoghi vicini (contesto cartografico)</h2><ul class="list">${passes.map((v) => `<li><a href="${SITE}/place/${v.slug}/">${escape(v.name)}</a></li>`).join('')}</ul>` : ''}
    ${route.stops?.length ? `<h2>Rifugi, bivacchi e paesi lungo il percorso</h2><p>Luoghi geograficamente vicini al GPX, non accessi garantiti.</p><ul class="list">${route.stops.slice(0,12).map(s=>{
      const current=alpinePlaceBySlug.get(s.slug);
      const currentKind=current?.kind||s.kind;
      const typeLabel=current?.subtype==='rural_type_unverified'?'Malga / casera (tipologia in verifica)':
        current?.subtype==='support_point'?'Malga e punto d’appoggio':
        current?.shelterTypeLabel||(currentKind==='rifugio'?'Rifugio':currentKind==='bivacco'?'Bivacco':'Paese');
      const permalink=current?SITE+atlasCanonicalPath(current):
        SITE+'/'+(currentKind==='rifugio'?'rifugi':currentKind==='bivacco'?'bivacchi':'borghi')+
        '/'+encodeURIComponent(s.slug)+'/';
      return `<li><a href="${escape(permalink)}">${escape(s.name)}</a> · ${escape(typeLabel)}</li>`;
    }).join('')}</ul>` : ''}
    ${route.activity === 'ferrata' ? '<p class="cima-seo-warning">Una ferrata richiede attrezzatura e competenze specifiche. Il GPX non rappresenta esposizione e difficoltà tecnica.</p>' : '<p class="cima-seo-warning">Traccia e dislivelli sono indicativi: verifica percorribilità e condizioni prima di partire.</p>'}
  </section>
</article>`,
  });
}

// Preserve old direct links without publishing unconfirmed network segments or a GPX here.
for(const route of caiPublic?.archive??[]) {
  const name=route.name||'Tratto archiviato';
  page({path:'route/'+route.slug+'/',noindex:true,staticOnly:true,title:name+' · Tratto archiviato | Cima Becco',
    description:'Questo tratto non compare nel catalogo escursionistico perché non ha ancora un riscontro nel catasto CAI.',
    jsonLd:{'@context':'https://schema.org','@type':'WebPage',name},
    body:'<article class="cima-seo-trail"><div class="cima-seo-eyebrow">TRATTO ARCHIVIATO</div><h1>'+escape(name)+
      '</h1><p>Non compare nei Sentieri: il tratto non ha ancora un riscontro nel catasto CAI.</p><p><a class="cta" href="'+SITE+'/#routes">Esplora i Sentieri</a></p></article>'});
}

// I vecchi URL continuano a funzionare anche su hosting statico GitHub Pages.
function writePlaceAlias(place){
  const old=atlasLegacyPath(place),canonical=atlasCanonicalPath(place);
  if(old===canonical)return;
  const url=SITE+canonical;
  const file=join(DIST,old.replace(/^\//,''),'index.html');
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,`<!doctype html><html lang="it"><head><meta charset="utf-8">
    <title>${escape(place.name)} · Cima Becco</title>
    <link rel="canonical" href="${escape(url)}">
    <meta name="robots" content="noindex,follow">
    <meta http-equiv="refresh" content="0;url=${escape(url)}">
    </head><body><p>La scheda della struttura ha un nuovo indirizzo:
    <a href="${escape(url)}">${escape(place.name)}</a>.</p></body></html>`);
}

// Pagine SEO locali per rifugi, bivacchi e borghi OSM con coordinate e percorsi verificati vicini.
// Evita pagine seriali prive di contenuto: i borghi senza sentieri o fonte propria
// restano consultabili nell'app ma non vengono generati come pagine indicizzabili.
for (const originalPlace of alpinePlaces) {
  // Same approved description as the CMS dossier, rendered in the initial
  // HTML as well as the client-side overlay; the source dataset stays intact.
  const editorialIdentity=shelterEditorialIdentity(originalPlace);
  const isHut=originalPlace.kind==='rifugio'||originalPlace.kind==='bivacco';
  const isVerifiedSettlement=originalPlace.kind==='borgo'&&
    (originalPlace.subtype==='centro_abitato'||originalPlace.subtype==='nucleo_abitato'||
     originalPlace.subtype==='abitato_osm_non_classificato') &&
    originalPlace.sourceIds?.wikidata && originalPlace.media?.some(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed) &&
    typeof originalPlace.description==='string' && originalPlace.description.length>=120;
  const osmDirect=/^https:\/\/www\.openstreetmap\.org\/((?:node|way|relation)\/[1-9]\d*)$/.exec(originalPlace.osmUrl??'')?.[1];
  const releasedSettlement=!isHut&&isVerifiedSettlement&&typeof originalPlace.id==='string'&&settlementRelease?.entities?.some(e=>e.id===originalPlace.id&&e.slug===originalPlace.slug&&e.kind==='settlement'&&e.quality?.gate==='G2'&&e.quality?.seoIndexable===true);
  const settlementId=!isHut?(releasedSettlement?originalPlace.id:osmDirect?'osm:'+osmDirect.replace('/',':'):null):null;
  const approvedDescription=editorialIdentity
    ? atlasReleaseDelta?.editorialDescription(editorialIdentity.kind,editorialIdentity.atlasId)
    : settlementId?atlasReleaseDelta?.editorialDescription('settlement',settlementId):null;
  const place=approvedDescription?{...originalPlace,description:approvedDescription,shortSummary:approvedDescription}:originalPlace;
  if (!isVerifiedSettlement && !/^(?:osm-[nwr]-\d+|cai-\d+)$/.test(place.slug) && !place.sourceIds?.official) continue;
  const related=(byStop.get(place.slug)||[]).slice(0,24);
  const canonicalPath=atlasCanonicalPath(place);
  const territory=isHut ? resolveRefugeTerritory(place,alpinePlaces) : [];
  const nearbyEntities=relatedAtlasPlaces(place,alpinePlaces,8,5);
  const nearbyVillage=nearbyEntities.find(x=>x.place.kind==='borgo'&&x.distanceKm<=5&&x.place.name!==place.name);
  const aliases=isHut ? hutAliases(place) : [];
  // Tutti i luoghi mostrati nel catalogo devono avere una pagina reale: niente link rotti.
  // I borghi poveri di metadati sono consultabili ma non indicizzabili finché non vengono arricchiti.
  const isCaiOnly = Boolean(place.sourceIds?.cai && !place.sourceIds?.osm);
  const category=place.kind==='rifugio'?'rifugi':place.kind==='bivacco'?'bivacchi':'borghi';
  const kind=place.kind==='rifugio'?'rifugio alpino':place.kind==='bivacco'?(place.shelterTypeLabel||'bivacco alpino'):'località di montagna';
  const altitude=Number.isFinite(place.elevationM)?` a ${metres(place.elevationM)} di quota`:'';
  const nearbyWater=alpineWater.filter(w=>Math.abs(w.lat-place.lat)<.017 && Math.abs(w.lng-place.lng)<.03 &&
    Math.hypot((w.lat-place.lat)*111195,(w.lng-place.lng)*111320*Math.cos(place.lat*Math.PI/180))<1400).slice(0,8);
  const description=place.kind==='rifugio' ? refugeSeoDescription(place) :
    place.kind==='bivacco' ? shelterSeoDescription(place) :
    (place.description?`${place.description} `:'')+
    `${place.name} è ${kind==='località di montagna'?'una':'un'} ${kind} mappat${place.kind==='borgo'?'a':'o'} ${isCaiOnly?"nell'Atlante Cima Becco":"nelle Dolomiti"}${altitude}.`+
    (related.length?` Esplora ${related.length} sentieri collegati geograficamente e GPX.`:' Consulta posizione e sentieri nei dintorni.');
  const refugeServices=isHut?sortHutServices(hutServiceFacts(place)):[];
  const refugeBeds=refugeFact(place,'bedsTotal') ?? place.capacity;
  const knownCaiFacts=isHut ? Object.values(place.facts||{}).filter(f=>
    f && f.value!==null && f.value!==undefined && (f.sourceId||f.sourceUrl)).length : 0;
  const additionalPhotos=(place.media||[]).filter(m=>
    (m.kind==='photo'||m.kind==='historical_photo') && m.url && m.url!==place.photo?.url &&
    m.subjectVerified && m.reuseAllowed && m.licence && m.sourceUrl);
  const imageUrls=[...(place.photo?.url?.startsWith('https://')&&place.photo?.license&&place.photo?.sourceUrl?[place.photo.url]:[]),
    ...additionalPhotos.map(m=>m.url)].filter(url=>url.startsWith('https://'));
  const hasDocumentedStay=typeof refugeBeds==='number' && refugeBeds>0;
  const refugeDetailKeys=[
    ['bedsWinter','Posti letto invernali'],['winterRoom','Locale invernale'],['dormitories','Camerate'],
    ['openingHoursReported','Orari dichiarati'],['openingStatus','Stato indicato dalla fonte (non in tempo reale)'],
    ['seasonality','Stagionalità'],['accessRules','Condizioni di accesso'],
    ['owner','Proprietà'],['manager','Gestione'],
    ['nightlyPrice','Prezzo per notte'],['halfBoardPrice','Mezza pensione'],
    ['memberDiscount','Agevolazioni soci'],['priceValidUntil','Prezzi validi fino a'],
    ['yearBuilt','Anno di costruzione'],['yearRebuilt','Anno di ricostruzione'],
    ['yearOpened','Anno di apertura'],['dedication','Intitolazione'],
  ];
  const shelterDetailKeys=[
    ['bedsWinter','Posti indicati in inverno'],['winterRoomReported','Ricovero invernale'],
    ['keysRequired','Chiavi necessarie'],['emergencyUseOnly','Solo uso d’emergenza'],
    ['usageRules','Regole d’uso'],['reservationsRequired','Prenotazione richiesta'],
    ['accessRestrictions','Limitazioni d’accesso'],['maintenanceProvider','Manutenzione'],
    ['lastInspectionAt','Ultimo controllo indicato'],['owner','Proprietà'],
    ['yearBuilt','Anno di costruzione'],
  ];
  const sharedServiceDetails=[['mobileSignalQualityReported','Qualità del segnale mobile'],['familyAccessibilityReported','Adatto alle famiglie'],['mountainBikeAccessibilityReported','Accessibilità in MTB']];
  const publishedDetails=isHut?[...(place.kind==='bivacco'?shelterDetailKeys:refugeDetailKeys),...sharedServiceDetails].map(([key,label])=>({
    label,value:refugeFact(place,key),fact:place.facts?.[key]
  })).filter(entry=>entry.value!==null):[];
  const photo=place.photo?.url?.startsWith('https://') && place.photo?.license && place.photo?.sourceUrl ? place.photo : null;
  // Preserve the exact source identities recovered into the canonical DB. No identity by name or proximity.
  const hutIdentity=isHut?shelterEditorialIdentity(place):null;
const officialHut=isHut&&!hutIdentity&&place.kind==='bivacco'&&place.sourceIds?.official&&typeof place.id==='string'&&/^official:[a-z0-9:-]+$/.test(place.id)&&place.classificationEvidence?.sourceUrl&&place.officialUrl;
  const identityAliases=isHut?(hutIdentity?[...(hutIdentity.osm?['osm:'+hutIdentity.osm]:[]),...(hutIdentity.cai?['cai-shelter:'+hutIdentity.cai]:[])]:officialHut?['official:'+place.sourceIds.official]:[]):releasedSettlement?[...(place.sourceIds?.osm?['osm:'+place.sourceIds.osm]:[]),...(place.sourceIds?.wikidataVerifiedBy&&place.sourceIds?.wikidata?['wikidata:'+place.sourceIds.wikidata]:[])]:osmDirect?['osm:'+osmDirect]:[];
  page({
    atlas:{kind:isHut?(hutIdentity?.kind??(officialHut?'bivouac':null)):'settlement',id:isHut?(hutIdentity?.atlasId??(officialHut?place.id:null)):settlementId,name:place.name,
      aliases:identityAliases,
      territory:catalogTerritory(place.administrativeHierarchy?.province,place.administrativeHierarchy?.region)},
    path:canonicalPath.replace(/^\//,''),
    noindex:Boolean(place.subtype==='rural_type_unverified' || (place.sourceIds?.official && place.quality?.gate!=='G2')) ||
      (place.kind==='borgo' && !related.length && !place.website && !originalPlace.description && !place.photo) ||
      (isCaiOnly && knownCaiFacts<5 && (!originalPlace.description || originalPlace.description.length < 100) && !photo),
    title:`${place.name} · ${place.subtype==='rural_type_unverified'?'Malga o casera':place.subtype==='support_point'?'Malga e ristoro':place.kind==='rifugio'?'Rifugio':place.kind==='bivacco'?'Bivacco':'Paese'}, altitudine, sentieri e meteo | Cima Becco`,
    description:(isHut?description:place.description||place.name+' è una località nell’Atlante Cima Becco. Consulta la posizione e le informazioni documentate.').slice(0,285),
    seo:{kind:isHut?'hut':'settlement',name:place.name,displayName:isHut?aliases.find(a=>!a.historical&&/^(?:rifugio|bivacco)\b/i.test(a.value))?.value:undefined,label:place.subtype==='rural_type_unverified'?'Malga o casera':place.subtype==='support_point'?'Malga e ristoro':place.kind==='rifugio'?'Rifugio':place.kind==='bivacco'?'Bivacco':'Località',territory:place.administrativeHierarchy?.municipalityName||territory.find(t=>t.key==='municipalityNameReported')?.name||place.administrativeHierarchy?.province||place.administrativeHierarchy?.region,elevation:place.elevationM,estimated:place.elevationSource==='dem',beds:refugeBeds,services:refugeServices.filter(s=>s.value===true).map(s=>s.label),relatedCount:related.length,nearbyName:nearbyVillage?.place.name,approvedDescription,specificDescription:place.description,point:{lat:place.lat,lng:place.lng}},
    image:photo?.url||null,
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'WebPage','@id':SITE+canonicalPath+'#webpage',
        url:SITE+canonicalPath,name:place.name+' | Cima Becco',inLanguage:'it',
        mainEntity:{'@id':SITE+canonicalPath+'#luogo'}},
      {'@type':place.kind==='rifugio'&&hasDocumentedStay?'LodgingBusiness':'Place',
        '@id':SITE+canonicalPath+'#luogo',name:place.name,
        mainEntityOfPage:{'@id':SITE+canonicalPath+'#webpage'},
        description:approvedDescription||(isHut&&place.description)||description,
        ...(aliases.length?{alternateName:aliases.map(item=>item.value)}:{}),
        url:SITE+canonicalPath,
        geo:{'@type':'GeoCoordinates',latitude:place.lat,longitude:place.lng,
          ...(place.elevationM?{elevation:place.elevationM}:{})},
        ...(imageUrls.length?{image:imageUrls.slice(0,12)}:{}),
        ...(place.kind==='rifugio'?refugeSchemaProperties(place):
          place.kind==='bivacco'?shelterSchemaProperties(place):{}),
        hasMap:place.osmUrl,
        ...(place.phone?{telephone:place.phone}:{}),
      },breadcrumbLd([[category==='rifugi'?'Rifugi':category==='bivacchi'?'Bivacchi':'Paesi',SITE+'/'+category+'/'],[place.name,null]])]},
    body:`${crumbs([[category==='rifugi'?'Rifugi':category==='bivacchi'?'Bivacchi':'Paesi',SITE+'/'+category+'/'],[place.name]])}
      <div class="cima-seo-eyebrow">CIMA BECCO · ${place.kind==='rifugio'?'RIFUGIO':place.kind==='bivacco'?'BIVACCO':'PAESE'} · ${isCaiOnly?'ITALIA':'DOLOMITI'}</div>
      <h1>${escape(place.name)}</h1>
      ${aliases.length?`<p class="cima-hut-aliases">Conosciuto anche come: ${aliases.map(item=>`<strong>${escape(item.value)}</strong>${item.historical?' (nome storico)':''}`).join(' · ')}</p>`:''}
      <p class="cima-seo-lead">${escape(approvedDescription||(isHut&&place.description)||description)}</p>
      ${photo?`<figure class="cima-seo-photo"><img src="${escape(photo.url)}" alt="${escape(place.name)}" loading="lazy"></figure>`:''}
      ${isHut&&additionalPhotos.length?`<section aria-label="Archivio fotografico della struttura"><h2>Fotografie del luogo</h2>
        <div class="cima-seo-photo-grid">${additionalPhotos.slice(0,12).map(m=>`<figure><img src="${escape(m.url)}" alt="${escape((m.kind==='historical_photo'?'Fotografia storica di ':'Fotografia di ')+place.name+(m.caption?' – '+m.caption:''))}" loading="lazy">
          <figcaption>${escape(m.caption||place.name)}</figcaption></figure>`).join('')}</div>
      </section>`:''}
      ${isVerifiedSettlement && typeof place.facts?.popolazione?.value==='number'?
        '<p class="sub">Popolazione della località al 31 dicembre 2021, secondo il censimento ISTAT; non è la popolazione del Comune.</p>':''}
      <ul class="facts cima-seo-facts ${isHut?'cima-seo-refuge-facts':''}">
        ${isVerifiedSettlement && typeof place.facts?.popolazione?.value==='number'?
          `<li><strong>${escape(place.facts.popolazione.value.toLocaleString('it-IT'))}</strong>Residenti, censimento 2021</li>`:''}
        ${isVerifiedSettlement && typeof place.facts?.famiglie?.value==='number'?
          `<li><strong>${escape(place.facts.famiglie.value.toLocaleString('it-IT'))}</strong>Famiglie, censimento 2021</li>`:''}
        ${place.elevationM!=null?`<li><strong>${metres(place.elevationM)}</strong>${place.elevationSource==='dem'?'quota stimata':'quota'}</li>`:''}
        <li><strong>${escape(place.lat.toFixed(4)+', '+place.lng.toFixed(4))}</strong>coordinate</li>
        <li><strong>${related.length}</strong>sentieri collegati</li>
        ${hasDocumentedStay?`<li><strong>${refugeBeds}</strong>posti indicati</li>`:''}
        
      </ul>
      ${territory.length?`<section class="cima-seo-territory">
        <h2>Il rifugio e il suo territorio</h2>
        <p>${territory.map(item=>`${escape(item.label)}: ${item.href?`<a href="${SITE+item.href}">${escape(item.name)}</a>`:`<strong>${escape(item.name)}</strong>`}`).join(' · ')}</p>

      </section>`:''}
      <div class="cima-seo-actions">
        <a class="cta" href="${escape(place.osmUrl)}" target="_blank" rel="noopener noreferrer">POSIZIONE SULLA MAPPA ${SEO_ARROW}</a>
        ${place.phone?`<a class="cima-seo-secondary" href="tel:${escape(place.phone.replace(/[^+\d]/g,''))}">Chiama la struttura</a>`:''}
        ${place.email?`<a class="cima-seo-secondary" href="mailto:${escape(place.email)}">Scrivi alla struttura</a>`:''}
      </div>
      ${place.operator||place.phone||place.email||place.openingHours||place.address||place.access||place.capacity? `<h2>Informazioni sulla località</h2><dl class="cima-seo-details">
        ${place.operator?`<div><dt>Gestore</dt><dd>${escape(place.operator)}</dd></div>`:''}
        ${place.phone?`<div><dt>Telefono</dt><dd>${escape(place.phone)}</dd></div>`:''}
        ${place.email?`<div><dt>Email</dt><dd>${escape(place.email)}</dd></div>`:''}
        ${place.capacity?`<div><dt>Capienza indicata</dt><dd>${escape(place.capacity)}</dd></div>`:''}
        ${place.access?`<div><dt>Accesso OSM</dt><dd>${escape(place.access)}</dd></div>`:''}
        ${place.openingHours?`<div><dt>Orari segnalati</dt><dd>${escape(place.openingHours)}</dd></div>`:''}
        ${place.address?`<div><dt>Indirizzo</dt><dd>${escape(place.address)}</dd></div>`:''}
        ${place.website?`<div><dt>Sito</dt><dd><a href="${escape(place.website)}" rel="noopener noreferrer">Sito della struttura</a></dd></div>`:''}
      </dl>`:''}
      ${isHut&&publishedDetails.length?`<h2>${place.kind==='bivacco'?'Regole, utilizzo e caratteristiche':'Ospitalità, gestione e storia del rifugio'}</h2><dl class="cima-seo-details cima-seo-refuge-details">${publishedDetails.map(({label,value,fact})=>`<div><dt>${escape(label)}</dt><dd>${escape(typeof value==='boolean'?(value?'Sì':'No'):value)}
        ${fact?.unit?' '+escape(fact.unit):''}</dd></div>`).join('')}</dl>`:''}
      ${isHut&&refugeServices.length?`<section><h2>Servizi e dotazioni</h2>
        <ul class="cima-seo-amenities">${refugeServices.map(item=>`<li class="${item.value?'is-available':'is-unavailable'}">${escape(item.label)}${item.value?'':'<small>Non disponibile</small>'}</li>`).join('')}</ul>
      </section>`:''}

      ${nearbyEntities.length?`<section><h2>Altri luoghi da esplorare</h2>
        <p>Rifugi, bivacchi e località geograficamente vicini; la distanza in linea d'aria non descrive un percorso percorribile.</p>
        <div class="cima-seo-related">${nearbyEntities.map(({place:p,distanceKm})=>`<a href="${SITE+atlasCanonicalPath(p)}">
        <small>${p.kind==='rifugio'?'RIFUGIO':p.kind==='bivacco'?'BIVACCO':'LOCALITÀ'} · ${distanceKm.toFixed(1)} km in linea d'aria</small>
        <strong>${escape(p.name)}</strong></a>`).join('')}</div></section>`:''}
      ${related.length?`<h2>Sentieri e itinerari collegati</h2><ul class="list">${related.map(route=>`<li><a href="${SITE}/route/${route.slug}/">${escape(trailName(route))}</a> · ${km(route.distanceM)}</li>`).join('')}</ul>`:''}
      ${nearbyWater.length?`<h2>Acqua sulla cartografia del luogo</h2><p>${nearbyWater.length} fonti censite: posizione e indicazioni di potabilità sono visibili sulla mappa interattiva, non costituiscono una garanzia di sicurezza.</p><p><a class="cta" href="${escape(place.osmUrl)}" target="_blank" rel="noopener noreferrer">Posizione sulla cartografia</a></p>`:''}
      <h2>Previsioni meteo e condizioni in quota</h2><p>La scheda interattiva presenta previsioni e informazioni meteorologiche disponibili per le coordinate del luogo. Le condizioni possono cambiare rapidamente.</p>
      <p class="cima-seo-warning">Il dato geografico non prova accessibilità, stato della struttura, potabilità o percorribilità del sentiero. Verifica prima di partire.</p>
      <p class="sub">Dati e immagini con provenienza conservata nel <a href="${SITE}/fonti-e-crediti/">registro centralizzato delle fonti e dei crediti</a>.</p>`,
  });
  if(isHut)writePlaceAlias(place);
  // A documented casera was previously published as an alpine hut on OSM.
  // Preserve BOTH old /rifugi/ URLs as noindex, canonical redirect aliases.
  if(place.kind==='bivacco' && (place.seoLegacyRefugeAlias||place.classificationEvidence?.previousKind==='rifugio')) {
    const target=SITE+canonicalPath;
    const former={...place,kind:'rifugio'};
    const oldPaths=new Set([atlasLegacyPath(former),atlasCanonicalPath(former)]);
    for(const oldPath of oldPaths) {
      const file=join(DIST,oldPath.slice(1),'index.html');
      mkdirSync(dirname(file),{recursive:true});
      writeFileSync(file,'<!doctype html><html lang="it"><head><meta charset="utf-8">'+
        '<link rel="canonical" href="'+escape(target)+'">'+
        '<meta name="robots" content="noindex,follow">'+
        '<meta http-equiv="refresh" content="0;url='+escape(target)+'"></head>'+
        '<body><a href="'+escape(target)+'">'+escape(place.name)+'</a></body></html>');
    }
  }
  if(isVerifiedSettlement) {
    for(const alias of place.slugAliases||[]) {
      if(!/^osm-[nwr]-[1-9][0-9]*$/.test(alias) || alias===place.slug)continue;
      const oldPath='borghi/'+encodeURIComponent(alias)+'/';
      const oldUrl=SITE+'/'+oldPath;
      const oldIndex=pages.indexOf(oldUrl);
      if(oldIndex>=0)pages.splice(oldIndex,1);
      const file=join(DIST,oldPath,'index.html');
      const target=SITE+canonicalPath;
      mkdirSync(dirname(file),{recursive:true});
      writeFileSync(file,'<!doctype html><html lang="it"><head><meta charset="utf-8">'+
        '<link rel="canonical" href="'+escape(target)+'">'+
        '<meta name="robots" content="noindex,follow">'+
        '<meta http-equiv="refresh" content="0;url='+escape(target)+'"></head>'+
        '<body><a href="'+escape(target)+'">'+escape(place.name)+'</a></body></html>');
    }
  }
}

// Categoria SEO vera: un ingresso indicizzabile agli itinerari locali,
// senza 2.000 link a pagine vuote. La mappa dinamica mostra l'archivio intero.
for (const [kind,segment,label,title,blurb] of [
  ['rifugio','rifugi','Rifugi italiani e alpini','RIFUGI. POI SI VEDE.',
    'Consulta rifugi in Italia e sulle Alpi con dati OpenStreetMap e CAI, servizi dichiarati, meteo e itinerari nelle vicinanze.'],
  ['bivacco','bivacchi','Bivacchi e ricoveri alpini italiani','BIVACCHI. POCHE SCUSE.',
    'Bivacchi fissi, capanne sociali e punti di appoggio in Italia, con quote e dotazioni dichiarate CAI/OSM. Accesso e condizioni da verificare.'],
  ['borgo','borghi','Paesi e località montane','PAESI PICCOLI. GITE GROSSE.',
    'Esplora paesi alpini e punti di partenza con sentieri mappati, meteo e informazioni topografiche.'],
]) {
  const list=alpinePlaces
    .filter(p=>p.kind===kind && (kind==='rifugio'||kind==='bivacco'||(byStop.get(p.slug)||[]).length||p.website||p.photo||p.description))
    .sort((a,b)=>{
      const n=(byStop.get(b.slug)||[]).length-(byStop.get(a.slug)||[]).length;
      return n || a.name.localeCompare(b.name,'it');
    });
  page({
    path:`${segment}/`,
    title:`${label} · Meteo, dislivello, sentieri | Cima Becco`,
    description:blurb,
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'CollectionPage',name:label,url:`${SITE}/${segment}/`,description:blurb,
        mainEntity:{'@type':'ItemList',itemListElement:list.slice(0,120).map((item,i)=>({
          '@type':'ListItem',position:i+1,name:item.name,url:SITE+atlasCanonicalPath(item)
        }))}},
      breadcrumbLd([[label,null]])]},
    body:`${crumbs([[label]])}
      <div class="cima-seo-eyebrow">CIMA BECCO · ATLANTE DOLOMITI</div>
      <h1>${title}</h1>
      <p class="cima-seo-lead">${escape(blurb)}</p>
      <div class="cima-seo-actions"><a class="cta" href="${appLink(`#${segment==='borghi'?'paesi':segment}`)}">ESPLORA LA MAPPA COMPLETA ${SEO_ARROW}</a></div>
      <p class="sub">${list.length} luoghi con scheda · censiti in OpenStreetMap e/o nel catalogo Unico Rifugi CAI.</p>
      <ul class="list">${list.slice(0,120).map(place=>`<li><a href="${SITE+atlasCanonicalPath(place)}">${escape(place.name)}</a>${place.elevationM ? ' · '+metres(place.elevationM) : ''}${(byStop.get(place.slug)||[]).length?' · '+(byStop.get(place.slug)||[]).length+' sentieri':''}</li>`).join('')}</ul>
      <p class="sub">Per trovare anche i luoghi non ancora arricchiti usa la mappa interattiva. I dati OSM e le tracce non certificano condizioni, accessibilità o servizi.</p>`,
  });
}

// Comuni: reuse existing prerender SEO shell and the shared AlpineAtlasMap in SPA.
const peopleByTown=new Map();
for(const person of mountaineerRows(people,municipalities)){
 for(const r of person.relations){
  const list=peopleByTown.get(r.target.id)||[];
  list.push({personId:'person:'+person.id,qid:person.id,name:person.name,role:person.roles.join(' · '),relationType:{born_in:'birthplace_of',resided_in:'historical_residence_of',worked_in:'workplace_of'}[r.type],description:person.description,verified:true,quality:'G1'});
  peopleByTown.set(r.target.id,list);
 }
}
for(const e of municipalities) {
  const p=e.geo?.point;
  if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lng))continue;
  const media=(e.media||[]).filter(m=>m.reuseAllowed&&m.subjectVerified&&m.sourceUrl&&m.licence&&m.author);
  const photo=media.find(m=>m.kind==='photo');
  const logo=media.find(m=>m.kind==='logo'&&m.symbolType==='coat_of_arms')||media.find(m=>m.kind==='logo');
  const historicalPhotos=media.filter(m=>m.kind==='historical_photo'&&m.capturedAt&&
    m.author&&m.licence&&m.subjectVerified).slice(0,8);
  const wiki=(e.textSources||[]).find(t=>t.text&&t.licence==='CC BY-SA 4.0'&&t.sourceUrl);
  if(!photo||!wiki)continue;
  const id=e.sourceIds?.istat;
  const region=e.administrativeHierarchy?.region||'';
  const province=e.administrativeHierarchy?.province||'';
  const slug=e.slug;
  const url=SITE+'/comuni/'+encodeURIComponent(slug)+'/';
  const linked=(e.relations||[]).filter(r=>r.type==='near'&&r.target?.slug&&r.straightLineKm!=null&&
    ['refuge','bivouac','shelter'].includes(r.target.kind)).slice(0,8);
  const fields=[['Regione',region],['Provincia',province],
    ['Altitudine (quota riportata)',e.facts?.quotaCentroM?.value??e.facts?.elevationReportedM?.value],
    ['Quota minima territorio (m)',e.facts?.altitudineTerritorioMinM?.value],
    ['Quota media territorio (m)',e.facts?.altitudineTerritorioMediaM?.value],
    ['Quota massima territorio (m)',e.facts?.altitudineTerritorioMaxM?.value],
    ['Superficie comunale (km²)',e.facts?.superficieKm2?.value],
    ['Sindaco riportato dal DAIT',e.facts?.sindacoNome?.value],
    ['In carica dal (DAIT)',e.facts?.mandatoInizio?.value],
    ['Sito istituzionale indicato',e.facts?.sitoUfficiale?.value]].filter(([,v])=>v!=null&&v!=='');
  const lead=e.name+', comune '+(province?'della provincia di '+province:'italiano')+
    (region?' in '+region:'')+'.';
  const editorialDescription=atlasReleaseDelta?.editorialDescription('municipality',e.id);
  const wikiText=editorialDescription||String(wiki.text||'').slice(0,1000);
  const metrics='<ul class="facts cima-seo-facts">'+
    [['Provincia',province],['Regione',region],['Coordinate',p.lat.toFixed(4)+', '+p.lng.toFixed(4)],
     ['Rifugi e bivacchi vicini',String(linked.length)]].map(([label,value])=>
      '<li><strong>'+escape(value)+'</strong>'+escape(label)+'</li>').join('')+'</ul>';
  const heritageHtml=historicalPhotos.length?'<section class="cima-seo-related"><h2>'+escape(e.name)+' ieri e oggi</h2>'+
     '<p>Immagini d’archivio datate, con autore, licenza e identità del territorio verificata.</p>'+
     historicalPhotos.map(m=>'<figure><img src="'+escape(m.url)+'" alt="'+escape(m.caption||('Fotografia storica di '+e.name))+
       '" loading="lazy"><figcaption>'+escape(m.caption||('Archivio '+e.name))+
       (m.capturedAt?' · '+escape(m.capturedAt):'')+'</figcaption></figure>').join('')+'</section>':'';
  const people=[...new Map([...(e.connectedPeople||[]).filter(p=>p.verified&&p.quality==='G1'&&p.personId&&p.name),...(peopleByTown.get(e.id)||[])].map(p=>[p.personId+'|'+p.relationType,p])).values()];
  const peopleHtml=people.length?'<section class="cima-seo-related"><h2>Personaggi nati o legati al territorio</h2>'+
     '<p>Il luogo di nascita, la residenza storica e l’attività documentata sono relazioni diverse; nessuna connessione è ricavata dalla sola provincia.</p>'+
     people.map(person=>'<article>'+
       (person.portrait?.url&&person.portrait.portraitCandidate&&person.portrait.subjectVerified&&person.portrait.reuseAllowed?
         '<img src="'+escape(person.portrait.url)+'" width="140" loading="lazy" alt="'+escape('Immagine di '+person.name)+'">':'')+
       '<strong>'+(person.qid&&publishedMountaineersByQid.get(person.qid)===person.name?
         '<a href="'+SITE+personPermalink(person.name,person.qid)+'">'+escape(person.name)+'</a>':escape(person.name))+'</strong> · '+
       escape(person.role||'')+' · '+escape(person.relationType==='birthplace_of'?'Nata/o qui':
       person.relationType==='historical_residence_of'?'Residenza storica':'Luogo di attività')+
       (person.birthDate?' · '+escape(person.birthDate):'')+
       (person.description?'<p>'+escape(person.description)+'</p>':'')+
       '</article>').join('')+'</section>':'';
  const linkedHtml=linked.length?'<section class="cima-seo-related"><h2>Rifugi e bivacchi nei dintorni</h2>'+
    linked.map(r=>'<a href="'+SITE+'/'+(r.target.kind==='refuge'?'rifugi':'bivacchi')+'/'+
       encodeURIComponent(r.target.slug)+'/"><strong>'+escape(r.target.name)+'</strong><small>'+
       escape(String(r.straightLineKm))+' km in linea d’aria · non un accesso verificato</small></a>').join('')+
    '</section>':'';
  page({
    atlas:{kind:'municipality',id:e.id,name:e.name,aliases:sourceIdentityAliases(e.sourceIds),territory:catalogTerritory(province,region)},
    path:'comuni/'+slug+'/',
    title:e.name+' ('+province+') · Storia, foto e luoghi nei dintorni | Cima Becco',
    description:(editorialDescription||lead+' '+wikiText).slice(0,275),
    seo:{kind:'municipality',name:e.name,province,region,elevation:e.facts?.quotaCentroM?.value,approvedDescription:editorialDescription,specificDescription:wikiText,nearbyCount:linked.length,website:e.facts?.sitoUfficiale?.value,mayor:e.facts?.sindacoNome?.value?{name:e.facts.sindacoNome.value,source:e.facts.sindacoNome.sourceUrl,start:e.facts?.mandatoInizio?.value}:undefined,point:p},
    image:photo.url,
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'WebPage','@id':url+'#webpage',url,name:e.name+' | Cima Becco',
        inLanguage:'it',mainEntity:{'@id':url+'#comune'}},
      {'@type':'AdministrativeArea','@id':url+'#comune',name:e.name,url,description:editorialDescription||lead,
       mainEntityOfPage:{'@id':url+'#webpage'},
       ...(province?{containedInPlace:{'@type':'AdministrativeArea',name:province}}:{}),
       ...(e.aliases?.length?{alternateName:[...new Set(e.aliases.map(a=>a.name||a.value).filter(Boolean))]}:{}),
       additionalProperty:[
         ['Quota riportata',e.facts?.elevationReportedM?.value,'m'],
         ['Quota minima del territorio (DEM 2021)',e.facts?.altitudineTerritorioMinM?.value,'m'],
         ['Quota massima del territorio (DEM 2021)',e.facts?.altitudineTerritorioMaxM?.value,'m'],
         ['Superficie comunale',e.facts?.superficieKm2?.value,'km²']
       ].filter(([,value])=>typeof value==='number'&&Number.isFinite(value))
        .map(([name,value,unitText])=>({'@type':'PropertyValue',name,value,unitText})),
       identifier:{'@type':'PropertyValue',propertyID:'ISTAT',value:id},
       geo:{'@type':'GeoCoordinates',latitude:p.lat,longitude:p.lng,
         ...(typeof e.facts?.quotaCentroM?.value==='number'?{
           elevation:e.facts.quotaCentroM.value+' m'
         }: {})},
       image:[photo.url,...historicalPhotos.map(m=>({
         '@type':'ImageObject',contentUrl:m.url,dateCreated:m.capturedAt,
         license:m.licenceUrl||m.sourceUrl,creditText:m.author,
         description:m.caption||'Fotografia storica del Comune di '+e.name
       }))],
       ...(e.facts?.sitoUfficiale?.value?{sameAs:e.facts.sitoUfficiale.value}:{})},
      breadcrumbLd([['Comuni',SITE+'/comuni/'],[e.name,null]])
    ]},
    body:crumbs([['Comuni',SITE+'/comuni/'],[e.name]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · COMUNE · '+escape(region)+'</div>'+
      '<h1>'+escape(e.name)+'</h1><p class="cima-seo-lead">'+escape(lead)+'</p>'+
      '<figure class="cima-seo-photo"><img src="'+escape(photo.url)+'" alt="'+escape('Fotografia di '+e.name)+'" loading="lazy"></figure>'+
      metrics+
      '<section class="cima-seo-body"><h2>Il territorio</h2><p>'+escape(wikiText)+'</p>'+
      '<h2>Amministrazione e informazioni</h2><dl class="cima-seo-details">'+
      fields.map(([label,v])=>'<div><dt>'+escape(label)+'</dt><dd>'+escape(v)+'</dd></div>').join('')+
      '</dl></section>'+
      (logo?'<figure><img src="'+escape(logo.url)+'" alt="'+escape((logo.symbolType==='coat_of_arms'?'Stemma di ':'Logo istituzionale di ')+e.name)+'" loading="lazy" width="110"></figure>':'')+
      heritageHtml+peopleHtml+linkedHtml+
      '<p class="sub">La distanza dai rifugi è in linea d’aria; non attesta sentieri o accessibilità.</p>',
  });
  // Explicit migration for an OSM municipality identity that was once a "borgo".
  const osm=e.sourceIds?.osm;
  if(typeof osm==='string' && /^(node|way|relation)\/[1-9][0-9]*$/.test(osm)) {
    const [type,idNumber]=osm.split('/');
    const oldPath='borghi/osm-'+type[0]+'-'+idNumber+'/';
    // Old OSM aliases redirect and must not remain in the XML sitemap.
    const oldIndex=pages.indexOf(SITE+'/'+oldPath);
    if(oldIndex>=0)pages.splice(oldIndex,1);
    const oldFile=join(DIST,oldPath,'index.html');
    mkdirSync(dirname(oldFile),{recursive:true});
    writeFileSync(oldFile,'<!doctype html><html lang="it"><head><meta charset="utf-8">'+
      '<link rel="canonical" href="'+escape(url)+'"><meta name="robots" content="noindex,follow">'+
      '<meta http-equiv="refresh" content="0;url='+escape(url)+'"></head>'+
      '<body><p><a href="'+escape(url)+'">'+escape(e.name)+'</a></p></body></html>');
  }
}
if(municipalities.length){
  page({path:'comuni/',title:'Comuni alpini: storia e fotografie | Cima Becco',
    description:'Comuni alpini con anagrafe ISTAT, fotografie Commons e testi di fonte identificata.',
    jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Comuni',url:SITE+'/comuni/'},
    body:crumbs([['Comuni']])+'<h1>COMUNI DI MONTAGNA.</h1>'+
      '<p class="cima-seo-lead">Entità con identità ISTAT verificata, foto attribuite e approfondimenti documentati.</p>'+
      '<ul class="list">'+municipalities.map(e=>'<li><a href="'+SITE+'/comuni/'+
      encodeURIComponent(e.slug)+'/">'+escape(e.name)+'</a> · '+
      escape(e.administrativeHierarchy?.province||'')+'</li>').join('')+'</ul>'});
}

// Itinerari documentati: pagine madri e tappe SAT autonome. Le sole
// corrispondenze di nome delle relation OSM non costituiscono tappe certificate.
function trekStageMinutes(minutes) {
  return typeof minutes==='number'
    ? Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0')+' min' : null;
}
const trekStagePath=(trek,stage)=>
  'trekking/'+trek.slug+'/'+stage.slug+'/';
const trekStageUrl=(trek,stage)=>
  SITE+'/'+trekStagePath(trek,stage);
const trekStageList=(trek,rows,title)=>
  !rows.length?'':'<h2>'+escape(title)+'</h2><ol class="list">'+
  rows.map(stage=>'<li><a href="'+escape(trekStageUrl(trek,stage))+'">'+
    escape(stage.title)+'</a> · '+escape(stage.sourceStageId)+
    (stage.from&&stage.to?' · '+'da '+escape(stage.from)+' a '+escape(stage.to):'')+
    (typeof stage.reportedDurationMinutes==='number'?' · '+escape(trekStageMinutes(stage.reportedDurationMinutes)):'')+
    '</li>').join('')+'</ol>';
const trekLodgingHtml=(items, empty=false)=>{
  const unique=[...new Map((items||[]).map(a=>[a.name+'|'+a.role,a])).values()];
  if(!unique.length) return empty
    ?'<p class="sub">Il piano ufficiale dei pernottamenti non è ancora strutturato per questo trekking. Non consigliamo strutture soltanto perché vicine ai sentieri.</p>':'';
  return '<ul class="list">'+unique.map(a=>
    '<li><strong>'+escape(a.name)+'</strong> · '+
    escape(a.kind==='rifugio'?'Rifugio':
      a.kind==='bivacco'?'Bivacco non gestito':
      a.kind==='localita_ricettiva'?'Località in cui cercare un alloggio':
      'Struttura citata dalla fonte')+
    (a.role==='stage_end'?' · Fine tappa':a.role==='stage_start'?' · Partenza':
     a.role==='route_side_alternative'?' · Deviazione dal percorso principale':
     a.role==='emergency_shelter_only'?' · Solo emergenza':'')+
    (a.sourceIndicatedClosed?' · Attenzione: fonte segnala la chiusura':'')+
    (a.sourceIndicatedTemporaryClosureReview?' · Apertura da verificare':'')+
    (a.notPlannedOvernight?' · Non programmare il pernottamento':'')+
    ' · <a href="'+escape(a.verifiedAtlasPlaceLink?
        SITE+a.verifiedAtlasPlaceLink:a.sourceUrl)+'">'+
    (a.verifiedAtlasPlaceLink?'Apri la scheda del rifugio':'Consulta la fonte')+'</a></li>'
  ).join('')+'</ul>';
};

for (const trek of trekProjects) {
  // JSON static and source-code deploys can race. Never create /undefined/
  // SEO pages until the versioned trekking dataset has stage prose and IDs.
  const validStage=stage=>/^(?:tappa|variante)-[a-z0-9-]+$/.test(stage?.slug||'')
    && typeof stage?.editorial?.description==='string'
    && stage.editorial.description.length>=280;
  const main=(trek.documentedStages||[]).filter(validStage);
  const variants=(trek.documentedVariants||[]).filter(validStage);
  const matched=(trek.routeSlugs||[]).map(slug=>routeIndex.get(slug)).filter(Boolean);
  const parentUrl=SITE+'/trekking/'+trek.slug+'/';
  const parentEditor=trek.editorial||{};
  const approvedDescription=atlasReleaseDelta?.editorialDescription('trekking','trekking:'+trek.slug);
  const source=trek.source||{};
  const list=main.length?main.map((stage,i)=>({
    '@type':'ListItem',position:i+1,url:trekStageUrl(trek,stage),name:stage.title
  })):matched.map((r,i)=>({
    '@type':'ListItem',position:i+1,url:SITE+'/route/'+r.slug+'/',name:trailName(r)
  }));
  const uniqueStays=[
    ...(trek.accommodations||[]),
    ...main.flatMap(stage=>stage.accommodations||[])
  ];
  const officialStageHtml=trekStageList(trek,main,'Le tappe del trekking');
  const officialVariantsHtml=trekStageList(trek,variants,'Varianti documentate');
  page({
    atlas:{kind:'trekking',id:'trekking:'+trek.slug,name:trek.title,territory:trek.region},
    path:'trekking/'+trek.slug+'/',
    title:trek.title+' · Tappe, rifugi e guida al trekking | Cima Becco',
    description:(trek.description+' '+(parentEditor.planning||'')).slice(0,275),seo:{approvedDescription},
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'CollectionPage',name:trek.title,url:parentUrl,
       description:approvedDescription||trek.description,inLanguage:'it',
       ...(approvedDescription?{abstract:approvedDescription}:{}),
       mainEntity:{'@type':'ItemList',name:'Tappe documentate',
         numberOfItems:list.length,itemListElement:list}},
      breadcrumbLd([['Trekking',appLink('#atlante/trekking')],[trek.title,null]])]},
    body:crumbs([['Trekking',appLink('#atlante/trekking')],[trek.title]])+
      '<div class="cima-seo-eyebrow">CIMA BECCO · ALTE VIE E TREKKING · '+escape(trek.region||'ALPI')+'</div>'+
      '<h1>'+escape(trek.title)+'</h1>'+
      (approvedDescription||trek.description).split(/\n\s*\n/).map(x=>'<p class="cima-seo-lead">'+escape(x)+'</p>').join('')+
      '<section class="cima-seo-body"><h2>Come organizzare il trekking</h2>'+
      '<p>'+escape(parentEditor.planning||'Consulta le fonti del trekking per il piano delle tappe.')+'</p></section>'+
      (trek.metrics?.publishedStages?'<p><strong>Tappe nella fonte:</strong> '+trek.metrics.publishedStages+'</p>':'')+
      (trek.metrics?.publishedDistanceKmApprox?'<p><strong>Distanza indicativa:</strong> circa '+trek.metrics.publishedDistanceKmApprox+' km, secondo la fonte.</p>':'')+
      (trek.metrics?.publishedStart&&trek.metrics.publishedEnd?
        '<p><strong>Da:</strong> '+escape(trek.metrics.publishedStart)+
        ' · <strong>A:</strong> '+escape(trek.metrics.publishedEnd)+'</p>':'')+
      (trek.stageScope?'<p class="sub">Ambito delle tappe censite: '+escape(trek.stageScope)+'</p>':'')+
      '<p><a class="cta" href="'+escape(appLink('#atlante/trekking/'+trek.slug))+'">APRI L’ATLANTE INTERATTIVO '+SEO_ARROW+'</a></p>'+
      officialStageHtml+officialVariantsHtml+
      '<section class="cima-seo-body"><h2>Dove dormire: rifugi, bivacchi e località</h2>'+
      '<p>I punti elencati sono citati dalla fonte del trekking. La presenza in elenco non certifica apertura, disponibilità di posti letto o prenotazione: verifica sempre direttamente con il gestore.</p>'+
      trekLodgingHtml(uniqueStays,true)+'</section>'+
      (matched.length?'<h2>Tracce OpenStreetMap candidate</h2><p class="sub">Queste relazioni OSM coincidono per nome e area ma non sono attribuite automaticamente a una tappa ufficiale.</p>'+
        '<ul class="list">'+matched.slice(0,50).map(r=>'<li><a href="'+SITE+'/route/'+escape(r.slug)+'/">'+
        escape(trailName(r))+'</a></li>').join('')+'</ul>':'')+
      (source.url?'<p>Fonte del progetto: <a href="'+escape(source.url)+'">'+escape(source.provider||'Sito ufficiale')+'</a></p>':'')+
      '<p class="cima-seo-warning">Il trekking non implica una traccia continua verificata. Tempi, segnaletica, strutture e condizioni meteorologiche possono cambiare; consultare le fonti prima della partenza.</p>',
  });
  for(const stage of [...main,...variants]){
    const editorial=stage.editorial||{};
    const stageDescription=atlasReleaseDelta?.editorialDescription('trekking','trekking:'+trek.slug+':'+stage.slug);
    const currentPath=trekStagePath(trek,stage), stageUrl=SITE+'/'+currentPath;
    const prev=main.find(v=>v.slug===stage.previousStageSlug);
    const next=main.find(v=>v.slug===stage.nextStageSlug);
    const parent=main.find(v=>v.slug===stage.mainStageSlug);
    const relatedVariants=stage.type!=='documented_variant'
      ?variants.filter(v=>v.number===stage.number):[];
    const nav=[
      ...(prev?[['Tappa precedente: '+prev.title,trekStageUrl(trek,prev)]]:[]),
      ...(parent?[['Tappa principale: '+parent.title,trekStageUrl(trek,parent)]]:[]),
      ...relatedVariants.map(v=>['Variante: '+v.variantLabel,trekStageUrl(trek,v)]),
      ...(next?[['Tappa successiva: '+next.title,trekStageUrl(trek,next)]]:[]),
    ];
    const kms=typeof stage.reportedDistanceKm==='number'
      ?'<div><dt>Distanza (fonte)</dt><dd>'+stage.reportedDistanceKm+' km</dd></div>':'';
    const metrics=
      (trekStageMinutes(stage.reportedDurationMinutes)?'<div><dt>Tempo della fonte</dt><dd>'+escape(trekStageMinutes(stage.reportedDurationMinutes))+'</dd></div>':'')+
      (typeof stage.reportedGainM==='number'?'<div><dt>Dislivello positivo della fonte</dt><dd>+'+stage.reportedGainM+' m</dd></div>':'')+
      (typeof stage.reportedLossM==='number'?'<div><dt>Dislivello negativo della fonte</dt><dd>−'+stage.reportedLossM+' m</dd></div>':'')+
      (stage.reportedDifficulty?'<div><dt>Difficoltà della fonte</dt><dd>'+escape(stage.reportedDifficulty)+'</dd></div>':'')+
      (typeof stage.distanceKmDerived==='number'?'<div><dt>Lunghezza dalla traccia</dt><dd>'+stage.distanceKmDerived+' km</dd></div>':'')+
      (typeof stage.gainMDerived==='number'?'<div><dt>Salita dalla traccia</dt><dd>+'+stage.gainMDerived+' m</dd></div>':'')+
      kms;
    const sourceUrl=stage.sourceUrl||source.url||parentUrl;
    page({
      atlas:{kind:'trekking',id:'trekking:'+trek.slug+':'+stage.slug,name:stage.title,territory:trek.region,geometryPath:stage.geometryPath},
      path:currentPath,
      title:stage.title+' · '+trek.title+' | Cima Becco',
      description:(editorial.description||'').slice(0,275),seo:{approvedDescription:stageDescription},
      jsonLd:{'@context':'https://schema.org','@graph':[
        {'@type':'WebPage',url:stageUrl,name:stage.title,
         inLanguage:'it',isPartOf:{'@type':'CollectionPage',url:parentUrl,name:trek.title},
         mainEntity:{'@type':'Article',headline:stage.title,
           description:stageDescription||editorial.description,
           about:{'@type':'TouristTrip',name:trek.title},
           inLanguage:'it',isBasedOn:sourceUrl,mainEntityOfPage:stageUrl}},
        breadcrumbLd([['Trekking',appLink('#atlante/trekking')],
          [trek.title,parentUrl],[stage.title,null]])]},
      body:crumbs([['Trekking',appLink('#atlante/trekking')],
        [trek.title,parentUrl],[stage.title]])+
        '<div class="cima-seo-eyebrow">CIMA BECCO · '+(stage.type==='documented_variant'?'VARIANTE':'TAPPA')+
        ' '+stage.number+' · '+escape(stage.sourceStageId)+'</div>'+
        '<h1>'+escape(stage.title)+'</h1>'+
        (stage.from&&stage.to?'<p class="cima-seo-lead">'+'da '+escape(stage.from)+' a '+escape(stage.to)+'</p>':'')+
        (stageDescription||editorial.description||'').split(/\n\s*\n/).map(x=>'<p class="cima-seo-lead">'+escape(x)+'</p>').join('')+
        (metrics?'<dl class="cima-seo-details">'+metrics+'</dl>':'')+
        '<section class="cima-seo-body"><h2>Luoghi attraversati</h2>'+
        '<p>Passaggi riportati dalla fonte. Una geometria disponibile proviene dal GPX specifico della tappa, senza attestare la percorribilità attuale.</p>'+
        '<ol class="list">'+(editorial.passages||[]).map(name=>'<li>'+escape(name)+'</li>').join('')+'</ol>'+
        '<h2>Come preparare questa tappa</h2><p>'+escape(editorial.planning||'')+'</p>'+
        (editorial.sourceDiscrepancy?'<p class="cima-seo-warning">Nota della fonte: '+
          escape(editorial.sourceDiscrepancy)+'</p>':'')+
        '</section>'+
        '<section class="cima-seo-body"><h2>Dove dormire e punti di appoggio</h2>'+
        '<p>Rifugi e bivacchi indicati dalla fonte non sono automaticamente aperti o prenotabili. I bivacchi sono ripari non gestiti e non equivalgono a posti letto garantiti.</p>'+
        trekLodgingHtml(stage.accommodations||[],true)+'</section>'+
        '<section class="cima-seo-body"><h2>Tappe precedente, successiva e varianti</h2>'+
        '<p><a href="'+escape(parentUrl)+'">Panoramica di '+escape(trek.title)+'</a></p>'+
        '<ul class="list">'+nav.map(([label,url])=>
          '<li><a href="'+escape(url)+'">'+escape(label)+'</a></li>').join('')+'</ul></section>'+
        '<p><a href="'+escape(sourceUrl)+'">Fonte originale: '+escape(stage.sourceStageId)+'</a>'+
        (stage.gpxUrl?' · <a href="'+escape(stage.gpxUrl)+'">GPX originale della fonte</a>':'')+
        (stage.geometryPath?' · <a href="'+escape(SITE+stage.geometryPath)+'">Dati geometrici della tappa</a>':'')+'</p>'+
        '<p class="cima-seo-warning">La sequenza editoriale non certifica la giunzione geometrica tra le tappe né lo stato di percorribilità attuale. Verificare presso la fonte prima di partire.</p>',
    });
  }
}

// G0 Cortina are source-document URLs only. Always noindex, NEVER sitemap,
 // and never mixed into the canonical ferrata G2 release.
 const cortinaIdentityPath=join(ROOT,'data','snapshots','ferrata-cortina-official-article-identities-2026-11-29-g0.json');
 const cortinaFactsPath=join(ROOT,'data','snapshots','ferrata-cortina-official-tour-facts-2026-11-29-g0.json');
 if(existsSync(cortinaIdentityPath)&&existsSync(cortinaFactsPath)){
   const documents=renderCortinaSourceSeo({
     identities:readJson(cortinaIdentityPath),facts:readJson(cortinaFactsPath),
     page,escape,crumbs,breadcrumbLd,site:SITE,
   });
   console.log('Ferrata Cortina: source-only G0 noindex pages:', documents.count);
 }
 
 // Solo dossier ufficiali G2 con ID fonte verificati entrano nella sitemap.
const ferrataDossiersFile = join(DATA, 'atlas', 'ferrata-dossiers-v1.json');
if (existsSync(ferrataDossiersFile)) {
  const ferrataSeo = renderFerrataSeo({
    release:readJson(ferrataDossiersFile),page,escape,crumbs,breadcrumbLd,site:SITE,
    editorialDescription:id=>atlasReleaseDelta?.editorialDescription('ferrata',id),
  });
  console.log('Ferrata G2 SEO:', ferrataSeo.count, 'schede informative verificate');
}

// Publish only source-corroborated VieFerrate G2 dossiers, never G0 review records.
const reviewedVieFerrateFile = join(DATA,'atlas','ferrata-vieferrate-reviewed-v1.json');
if (existsSync(reviewedVieFerrateFile)) {
  const official=existsSync(ferrataDossiersFile)?readJson(ferrataDossiersFile):{entities:[]};
  const knownSlugs=new Set(official.entities.map(e=>e.slug));
  const reviewedSeo=renderReviewedVieFerrateSeo({
    release:readJson(reviewedVieFerrateFile),knownSlugs,
    page,escape,crumbs,breadcrumbLd,site:SITE,
    editorialDescription:id=>atlasReleaseDelta?.editorialDescription('ferrata',id),
  });
  console.log('VieFerrate reviewed G2 SEO:',reviewedSeo.count,'additional dossiers');
}

// Static, noindex G1 climbing dossiers: every link must have an actual
// HTML shell for deep loads on static hosting. No speculative G2 SEO promotion.
const climbingCuratedPath=join(DATA,'atlas','climbing-curated-public-v1.json');
if(existsSync(climbingCuratedPath)){
  const climbingRelease=readJson(climbingCuratedPath);
  if(climbingRelease.schema!=='cimabecco.climbing-curated-public.v1'||
     climbingRelease.qualityGate!=='G1'||climbingRelease.publicationEnabled!==true||
     climbingRelease.seoIndexable!==false||!Array.isArray(climbingRelease.records)||
     !climbingRelease.counts?.site)
    throw Error('Climbing G1 permalink build: invalid published catalogue');
  const linkRegistry=buildClimbingPermalinks(climbingRelease.records);
  const dossierById=new Map(climbingRelease.records.map(r=>[r.id,r]));
  climbingSeoSites=climbingSearchSites(climbingRelease.records,linkRegistry);
  const childrenBySite=new Map(),gradedBySite=new Map(),lengthBySite=new Map();
  for(const child of linkRegistry.rows){if(child.kind==='site')continue;const list=childrenBySite.get(child.siteId)||[];list.push(child);childrenBySite.set(child.siteId,list);const rec=dossierById.get(child.id);if(child.kind==='route'&&rec.gradeReported)gradedBySite.set(child.siteId,(gradedBySite.get(child.siteId)||0)+1);if(child.kind==='route'&&Number.isFinite(rec.lengthReportedM))lengthBySite.set(child.siteId,(lengthBySite.get(child.siteId)||0)+1);}
  const routeDescendantCounts=new Map(),sectorDescendantCounts=new Map();
  for(const record of climbingRelease.records){
    if(record.kind!=='route'&&record.kind!=='sector'&&record.kind!=='subsector')continue;
    const visited=new Set();let parentId=record.parentId;
    while(parentId&&!visited.has(parentId)){
      visited.add(parentId);
      const counts=record.kind==='route'?routeDescendantCounts:sectorDescendantCounts;
      counts.set(parentId,(counts.get(parentId)||0)+1);
      parentId=dossierById.get(parentId)?.parentId;
    }
  }
  if(linkRegistry.rows.length!==climbingRelease.records.length)
    throw Error('Climbing G1 orphan record found during permalink build');
  page({
    path:'falesie/',
    title:'Falesie, settori e vie · Cima Becco',
    description:'Catalogo delle falesie di arrampicata censite e delle singole vie con grado di fonte.',
    noindex:true,
    jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',
      name:'Falesie di Cima Becco',url:SITE+'/falesie/',mainEntity:{'@type':'ItemList',numberOfItems:linkRegistry.rows.filter(r=>r.kind==='site').length,itemListElement:linkRegistry.rows.filter(r=>r.kind==='site').map((r,i)=>({'@type':'ListItem',position:i+1,name:r.name,url:SITE+r.path}))}},
    body:'<h1>Falesie e vie di arrampicata</h1><p class="cima-seo-lead">Esplora falesie, settori, vie e schede tecniche del catalogo verificato.</p><ul class="list">'+linkRegistry.rows.filter(r=>r.kind==='site').map(r=>'<li><a href="'+SITE+r.path+'">'+escape(r.name)+'</a></li>').join('')+'</ul>',
  });
  for(const entry of linkRegistry.rows){
    const record=dossierById.get(entry.id);
    if(!record)throw Error('Missing climbing record '+entry.id);
    const siteEntry=linkRegistry.byRecord.get(entry.siteId);
    const site=siteEntry?dossierById.get(siteEntry.id):null;
    const lead=record.kind==='route'?'Via di arrampicata':record.kind==='site'?'Falesia di arrampicata':'Settore di arrampicata';
    const parentRecord=record.parentId?dossierById.get(record.parentId):null;
    const narrative=climbingNarrative({
      id:record.id,name:record.name,kind:record.kind,
      siteName:site?.name,
      sectorName:parentRecord&&parentRecord.kind!=='site'?parentRecord.name:undefined,
      gradeReported:record.gradeReported,gradeSystemReported:record.gradeSystemReported,
      lengthReportedM:record.lengthReportedM,boltsCountReported:record.boltsCountReported,
      pitchesReported:record.pitchesReported,rockTypeReported:record.rockTypeReported,
      boltingTypeReported:record.boltingTypeReported,siteRock:site?.rockTypeReported,
      routeCount:routeDescendantCounts.get(record.id)||0,
      sectorCount:sectorDescendantCounts.get(record.id)||0,
    });
    const editorialDescription=record.kind==='site'?atlasReleaseDelta?.editorialDescription('climbing_crag',record.id):null;
    const publicNarrative=editorialDescription||narrative;
    const summary=mountainSeoDescription(publicNarrative);
    const parent=record.parentId?linkRegistry.byRecord.get(record.parentId):null;
    const back=parent?.path||'/falesie/';
    page({
      atlas:{kind:record.kind==='site'?'climbing_crag':record.kind==='route'?'climbing_route':'climbing_sector',id:record.id,name:record.name,territory:site?.name},
      path:entry.path.replace(/^\//,''),
      title:record.name+' · '+lead+' | Cima Becco',
      description:summary,
      seo:{kind:'climbing',name:record.name,recordKind:record.kind,site:site?.name,approvedDescription:editorialDescription,specificDescription:editorialDescription,
        parent:parentRecord&&parentRecord.kind!=='site'?parentRecord.name:undefined,parentPath:parent?.path,
        point:record.kind==='site'&&record.point?{lat:record.point.lat,lng:record.point.lon}:undefined,
        routeCount:routeDescendantCounts.get(record.id)||0,sectorCount:sectorDescendantCounts.get(record.id)||0,
        gradedCount:gradedBySite.get(record.id)||0,lengthCount:lengthBySite.get(record.id)||0,
        grade:record.gradeReported,gradeSystem:record.gradeSystemReported,length:record.lengthReportedM,
        bolts:record.boltsCountReported,rock:record.rockTypeReported},
      noindex:true,
      jsonLd:{'@context':'https://schema.org','@type':'WebPage',name:record.name,
        url:SITE+entry.path,isAccessibleForFree:true},
      body:'<p><a href="'+SITE+back+'">Torna alla falesia</a></p>'+
        '<h1>'+escape(record.name)+'</h1>'+
        '<p class="cima-seo-lead">'+escape(publicNarrative)+'</p>'+
        (record.kind==='site'?'<h2>Settori e vie documentate</h2><ul class="list">'+
          (childrenBySite.get(record.id)||[]).map(child=>{const r=dossierById.get(child.id);return '<li><a href="'+SITE+child.path+'">'+escape(r.name)+'</a>'+
            (r.gradeReported?' · '+escape(r.gradeReported):'')+(Number.isFinite(r.lengthReportedM)?' · '+escape(String(r.lengthReportedM))+' m':'')+'</li>';}).join('')+'</ul>':'')+
        '<p>La scheda interattiva mostra gradi, settori, dati tecnici documentati e cartografia: non è una relazione di sicurezza.</p>',
    });
  }
  console.log('Climbing G1: '+linkRegistry.rows.length+' real, noindex dossier permalinks generated');
}

// Dynamic organization indices have real paths for direct entry and refresh.
for (const [path,title,description] of [
  ['corsi','Corsi','Corsi pubblicati da sezioni CAI e palestre.'],
  ['news','News','Notizie pubblicate da sezioni CAI e palestre.'],
]) page({path,title:title+' | Cima Becco',description,
  jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:title+' · Cima Becco',url:SITE+'/'+path+'/'},
  body:`<h1>${title}</h1><p>${description}</p><p>Apri la versione interattiva per consultare i contenuti disponibili.</p>`});

// Dedicated, canonical credits page: reusable site shell + searchable
// image-attribution index in dist/data/atlas/credits-v1.json.
page({
  path:'fonti-e-crediti',
  title:'Fonti, crediti fotografici e dati dell’Atlante | Cima Becco',
  description:'Provenienza di dati, testi e fotografie di comuni, rifugi, bivacchi, sentieri, cime, passi e laghi. Ricerca autore, foto e licenze.',
  jsonLd:{'@context':'https://schema.org','@type':'AboutPage',
    name:'Fonti e crediti · Cima Becco',url:SITE+'/fonti-e-crediti/'},
  body:`${crumbs([['Fonti e crediti']])}
    <h1>Fonti e crediti</h1>
    <p class="cima-seo-lead">L’atlante conserva autore, licenza e fonte per ogni fatto o media documentato. Consulta qui le attribuzioni dei dati ISTAT, DAIT, CAI, OSM, Wikipedia, Commons, GeoNames e SAT.</p>
    ${caiPublic?'<p>Repertorio Sentieri: <a href="https://infomont.cai.it/">© Club Alpino Italiano / INFOMONT</a> e <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>, <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>. <a href="'+SITE+'/data/cai-trail-scope-v1.json">Elenco delle identità confrontate</a>.</p>':''}
    ${externalExcursionCount?'<p>Escursioni da fonti aperte: <a href="https://memo.anpi.it/documentazione/opendata/">MEMO – ANPI</a> e <a href="https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon:5202db04-0c5f-4417-b9af-de3949066860">Regione Piemonte · RPE</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Dati e geometrie adattati da Cima Becco.</p>':''}
    <h2>Ferrate e sentieri attrezzati</h2>
    <p>Le relazioni informative sono rielaborazioni di fatti documentati da <a href="https://www.vieferrate.it/">VieFerrate.it</a>, <a href="https://www.valgardena.it/">Val Gardena</a> e <a href="https://www.visittrentino.info/">VisitTrentino</a>. Le tracce cartografiche documentate provengono dalla <a href="https://geodati.gov.it/geoportale/visualizzazione-metadati/scheda-metadati?metadataid=p_TN%3Af3547bc8-bf1e-4731-85d2-2084d1f4ba07">Provincia autonoma di Trento · Tracciati alpini</a>, <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>. Non attestano l’apertura o la percorribilità attuale.</p>
    <h2>Fotografie, testi e archivio</h2>
    <p><span data-editorial-credit-total>${centralCredits.counts.total.toLocaleString('it-IT')}</span> attribuzioni fotografiche e ${centralCredits.counts.textTotal.toLocaleString('it-IT')} attribuzioni testuali registrate; la versione interattiva permette di cercare per luogo, autore e licenza.</p>
    <!-- cb-editorial-photo-credits -->
    <p><a class="cta" href="${SITE}/fonti-e-crediti/">ESPLORA I CREDITI</a></p>`,
});
// The address list for search engines, the rules for crawlers, and a plain
// summary for AI assistants.
const territorialEntries=[
  ...municipalities.map(e=>({url:SITE+'/comuni/'+encodeURIComponent(e.slug)+'/',
    region:e.administrativeHierarchy?.region,province:e.administrativeHierarchy?.province})),
  ...(settlementRelease?.isPublished===true&&Array.isArray(settlementRelease.entities)?settlementRelease.entities:[])
    .filter(e=>e.kind==='settlement'&&e.quality?.gate==='G2'&&e.quality?.seoIndexable===true)
    .map(e=>({url:SITE+'/borghi/'+encodeURIComponent(e.slug)+'/',
      region:e.administrativeHierarchy?.region,province:e.administrativeHierarchy?.province})),
];
// Everyone may read everything; the AI search crawlers are named so it is
// unmistakable that they are welcome.
const AI_CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'Bingbot'];
writeFileSync(
  join(DIST, 'robots.txt'),
  `User-agent: *\nAllow: /\n\n${AI_CRAWLERS.map((bot) => `User-agent: ${bot}\nAllow: /`).join('\n\n')}\n\nSitemap: ${SITE}/sitemap-index.xml\n`,
);
const topCountries = Object.entries(index.byCountry).sort((a, b) => b[1][0] - a[1][0]).slice(0, 12);
writeFileSync(
  join(DIST, 'llms.txt'),
  `# Cima Becco

> Atlante delle montagne italiane, con cime GeoNames, percorsi GPX e strumenti di pianificazione. Le tracce devono essere verificate sul terreno.

- Home and map: ${SITE}/
- Routes: ${SITE}/#routes
- Every place has a page at ${SITE}/place/<slug>/ and every country at ${SITE}/country/<iso-code>/
- Sitemap: ${SITE}/sitemap-index.xml
- Catalogo HTML: ${SITE}/catalogo/
- Credits and image source references: ${SITE}/fonti-e-crediti/

## Countries with the most mapped summits
${topCountries.map(([code, [count]]) => `- [${countryName(code)}](${SITE}/country/${code.toLowerCase()}/): ${count.toLocaleString('en')} summits`).join('\n')}

## GPX routes
${routes.map((route) => `- [${route.name}](${SITE}/route/${route.slug}/): ${km(route.distanceM)}, ${metres(route.gainM)} EG`).join('\n')}
`,
);

// A real "not found" page: without one, Cloudflare Pages answers every
// unknown address with the app and a 200, which search engines count as
// duplicate pages.
writeFileSync(
  join(DIST, '404.html'),
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pagina non trovata · Cima Becco</title><meta name="description" content="Questa pagina non è disponibile. Torna a Cima Becco per esplorare l’atlante della montagna."><meta name="robots" content="noindex">${SEO_STATIC_CSS_LINK}</head><body><header><a class="brand" href="${SITE}/">${MARK}Cima Becco</a></header><main><h1>Pagina non trovata</h1><p class="sub">L’indirizzo potrebbe essere cambiato o non essere corretto.</p><p><a class="cta" href="${SITE}/">Torna a Cima Becco</a></p></main></body></html>\n`,
);

// New typed dossiers do not displace any existing legacy path in the file-budget calculation.
console.log('Verified C2C route dossiers:',renderC2cRoutePages({catalog:c2cRouteCatalog,dist:DIST,site:SITE,page,crumbs,legacy:routes,editorialDescription:(kind,id)=>atlasReleaseDelta?.editorialDescription(kind,id)}));
console.log('OSM ferrata source routes:',writeOsmFerrataProjection(routes,DIST));
const mountaineerCount=renderMountaineerDirectory({people,municipalities,site:SITE,page,crumbs,dist:DIST,editorialDescription:id=>atlasReleaseDelta?.editorialDescription('person',id)});
console.log('Published legacy mountaineer directory:',mountaineerCount);
// These projections are generated from the same public source catalog and
// deduplicated route identities; use them for search, never alter their data.
const directoryRows=['itinerari','sci-alpinismo','vie-alpinistiche'].flatMap(kind=>
  readJson(join(DIST,'data','atlas','activity-'+kind+'-v1.json')).rows);
const searchPolicy=atlasSearchPolicy({gyms:gymsForCredits,cai:caiOrganizations,
  summits:c2cSummits,c2cRoutes,directoryRows,mountaineers:mountaineerCount,climbingSites:climbingSeoSites,people:readJson(join(DIST,'data','atlas','activity-alpinisti-v1.json')).rows});
const sitemapReport=buildAtlasSitemaps({dist:DIST,site:SITE,candidates:pages,territorialEntries,searchPolicy});
// The same finalized indexable inventory defines geographic context. Store a
// transient build artifact (not another public data graph); the existing
// relation publisher merges these pairs into its 32-shard read model.
const publicSitemapShards=[...readFileSync(join(DIST,'sitemap-index.xml'),'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
const indexedPaths=new Set(publicSitemapShards.flatMap(u=>[...readFileSync(join(DIST,new URL(u).pathname.split('/').at(-1)),'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>'/'+new URL(m[1]).pathname.slice(new URL(SITE+'/').pathname.length))));
const geoContext=geographicContext(geographicFacts.values(),indexedPaths);
mkdirSync(join(ROOT,'build'),{recursive:true});
writeFileSync(join(ROOT,'build','seo-geographic-context-v1.json'),JSON.stringify(geoContext));
console.log('SEO geographic context:',geoContext.pairs.length,'reciprocal pairs of indexed public dossiers');
if(editorialCatalogEnabled){
  // Read-only inventory of actual generated public dossiers, not a second dataset.
  // Includes noindex dossiers, but not navigation pages, aliases or raw unrendered records.
  const catalog=finalizeEditorialCatalog([...editorialCatalog.values()].sort((a,b)=>a.name.localeCompare(b.name,'it')||a.path.localeCompare(b.path)));
  writeFileSync(join(DIST,'data','atlas','editorial-catalog-v1.json'),JSON.stringify(catalog));
  console.log('Canonical editorial identity coverage:',JSON.stringify(catalog.identityAudit.counts),'collisions:',catalog.identityAudit.collisions.length);
}
if(editorialAdminEnabled){
  if(!APP_ASSETS.includes('type="module"')) throw new Error('Missing built editorial app entry');
  mkdirSync(adminDir,{recursive:true});
  writeFileSync(join(adminDir,'index.html'),'<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Amministrazione editoriale · Cima Becco</title>'+APP_ASSETS+'</head><body><div id="root"></div></body></html>\n');
}


// Write after the existing SEO file-budget calculation: the shared asset must
// not displace any public place or change the sitemap/permalink set.
mkdirSync(join(DIST,'assets'),{recursive:true});
writeFileSync(join(DIST,'assets',SEO_STATIC_CSS_NAME),STYLE);

if(dossierManagementEnabled){
  if(!APP_ASSETS.includes('type="module"')) throw new Error('Missing built dossier workspace entry');
  mkdirSync(manageDir,{recursive:true});
  writeFileSync(join(manageDir,'index.html'),'<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Gestisci scheda · Cima Becco</title>'+APP_ASSETS+'</head><body><div id="root"></div></body></html>\n');
}

console.log(`SEO: ${pages.length.toLocaleString('en')} pages, sitemap with ${sitemapReport.totalUrls.toLocaleString('en')} URLs, robots.txt, llms.txt for ${SITE}`);

