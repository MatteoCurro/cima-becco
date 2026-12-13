import { effortPreviewEnabled, RoutePhysicalEffortNote } from './RoutePhysicalEffortNote';
import { previewStageTitle } from '../lib/trailStageTitlePilot';
import { AtlasIcon } from './AtlasIcon';
import { DossierHero } from '../cimabecco-v1/DossierTemplate';
import { useEffect, useMemo, useState } from 'react';
import type { Route } from '../types';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { ExploreNavigation } from './ExploreNavigation';
import { homeHref } from '../lib/navigation';
import { loadAlpinePlaces, alpinePlaceLink, atlasCategory, placeBounds, type AlpinePlace, type AlpinePlacesDataset } from '../lib/alpinePlaces';
import { loadRouteBySlug, loadRoutesInBounds } from '../lib/routeTiles';
import { loadTrekkingStageTrack } from '../lib/trekkingStageGeometry';
import { routesNear } from '../lib/routes';
import { AtlasRouteGroup as RouteGroup } from './AtlasRouteGroup';
import { MunicipalityProfile } from './MunicipalityProfile';
import { usePageTitle } from '../lib/pageTitle';
import { AlpinePlaceIcon } from './AlpinePlaceIcon';
import { AlpinePlaceVisual } from './AlpinePlaceVisual';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import { TrekkingIndexV1 } from './TrekkingIndexV1';
import { ElevationProfile } from './ElevationProfile';
import { MapContextLabel } from './MapContextLabel';
import { AlpineWeatherPanel } from './AlpineWeatherPanel';
import { RefugeProfile } from './RefugeProfile';
import { DetailFacts, DetailMetrics, DetailSectionHeading } from './DetailPrimitives';
import { ThemedDetailLayout } from '../cimabecco-v1/ThemedDetailLayout';
import { AtlasDossierBlocks } from './AtlasDossierBlocks';
import { DetailJumpNav } from './DetailJumpNav';
import { FaIcon } from './FaIcon';
import { scrollToDetailSection } from '../lib/detailNavigation';
import { NearbyAtlasPlaces } from './NearbyAtlasPlaces';
import { canonicalAtlasSlug } from '../lib/placePermalinks';
import { nearbyAtlasPlaces } from '../lib/nearbyAtlas';
import type { AtlasEntityMetadata } from '../lib/atlasDossier';
import { loadAlpineWater, alpineWaterNear, type AlpineWaterPoint } from '../lib/alpineWater';
import { WaterNearbyList } from './WaterNearbyList';
import { track } from '../lib/analytics';
import '../alpineAtlas.css';
import '../locationProfile.css';
import '../alpineExplore.css';

/** A genuine 3D dossier is opt-in. The existing public index stays 2D. */
function dossierPresentation(): 'index' | 'detail' {
  return typeof document !== 'undefined' &&
    document.documentElement.classList.contains('cb-cimabecco-v1') ? 'detail' : 'index';
}


interface TrekAccommodation {
  name:string;
  kind:'rifugio'|'bivacco'|'localita_ricettiva'|'struttura_ricettiva';
  role:'stage_start'|'stage_end'|'stage_end_area'|'route_side_alternative'|'source_named_accommodation'|'emergency_shelter_only';
  sourceUrl:string;
  verifiedAtlasPlaceLink?:string|null;
  isLiveAvailabilityConfirmed:boolean;
  overnightSuitabilityVerified:boolean;
  sourceIndicatedClosed?:boolean;
  sourceIndicatedTemporaryClosureReview?:boolean;
  notPlannedOvernight?:boolean;
  specificLodgingVerified?:boolean;
}

function TrekAccommodationItem({item}:{item:TrekAccommodation}){
  const label = item.role==='stage_end'?'Fine tappa':item.role==='stage_start'?'Partenza tappa'
    :item.role==='stage_end_area'?'Località di fine tappa':item.role==='route_side_alternative'?'Deviazione laterale'
    :item.role==='emergency_shelter_only'?'Solo emergenza':'Punto d’appoggio nominato dalla fonte';
  return <div className="cb-trek-stage-entry">
    <strong>{item.name}</strong>
    <span className="cb-location-muted-note">{label} · {
      item.kind==='bivacco'?'Bivacco non custodito':
      item.kind==='rifugio'?'Rifugio':
      item.kind==='localita_ricettiva'?'Località con alloggi da individuare':'Struttura citata dalla fonte'
    }</span>
    {item.sourceIndicatedClosed&&<p className="cb-location-alert">La fonte segnala la struttura come chiusa: non programmare il pernottamento senza un aggiornamento diretto.</p>}
    {item.sourceIndicatedTemporaryClosureReview&&<p className="cb-location-alert">L’apertura è segnalata come incerta dalla fonte; verifica prima di partire.</p>}
    {item.notPlannedOvernight&&<p className="cb-location-alert">Ricovero d’emergenza: non pianificare qui una notte ordinaria.</p>}
    {item.kind==='localita_ricettiva'&&<p className="cb-location-muted-note">La fonte indica la località, non una struttura prenotabile specifica.</p>}
    <p>{item.verifiedAtlasPlaceLink?
      <a href={item.verifiedAtlasPlaceLink}>Scheda del rifugio su Cima Becco <AtlasIcon name="arrow-up-right" size={14}/></a>:
      <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Informazioni e riferimenti della fonte <AtlasIcon name="arrow-up-right" size={14}/></a>}
    </p>
  </div>;
}

export interface TrekSourceStage {
  sourceStageId: string;
  number: number;
  type: 'source_published_stage'|'documented_variant';
  slug: string;
  trekSlug: string;
  title: string;
  from?: string;
  to?: string;
  variantLabel?: string;
  reportedDistanceKm?:number|null;
  distanceKmDerived?:number|null;
  gainMDerived?:number|null;
  lossMDerived?:number|null;
  originalPointCount?:number;
  geometryPath?:string;
  sourceGeometryFormat?:string;
  elevationAvailable?:boolean;
  reportedGainM?: number|null;
  reportedLossM?: number|null;
  reportedDurationMinutes?: number|null;
  reportedDifficulty?: string;
  gpxUrl?: string;
  sourceUrl: string;
  sourceProvider?: string;
  accommodations?: TrekAccommodation[];
  previousStageSlug?: string|null;
  nextStageSlug?: string|null;
  mainStageSlug?: string|null;
  hasSourceNameContinuityReview?: boolean;
  editorial?: {
    description:string;
    planning:string;
    passages:string[];
    sourceDiscrepancy?:string|null;
    authoredLanguage:string;
  };
  quality?: {
    stageIdentitySourceDocumented:boolean;
    sourceStageGraphJoinVerified:boolean;
    openingAndSafetyCurrent:boolean;
  };
}
export interface TrekProject {
  slug: string;
  title: string;
  slogan: string;
  description: string;
  region?: string;
  source?: {url:string;provider:string;license:string;checkedOn?:string};
  editorial?: {overview:string;planning:string;authoredLanguage:string;sourceBasis:string;notLiveConditions:boolean};
  metrics?: {publishedStages?:number;publishedVariants?:number;
    publishedDistanceKmApprox?:number;publishedDistanceKmLowerBound?:number;
    publishedStart?:string;publishedEnd?:string;publishedSections?:number};
  routeSlugs: string[];
  stages: { number: number; routeSlugs: string[]; method?:string;officialStageIdentityVerified?:boolean }[];
  documentedStages?: TrekSourceStage[];
  documentedVariants?: TrekSourceStage[];
  stageScope?: string|null;
  sourceContext?: string;
  accommodations?: TrekAccommodation[];
  accommodationInventoryComplete?:boolean;
  quality?: {sourceStagesSameAsOSMRoutesVerified?:boolean};
  /** Schema editoriale opzionale; le tappe legacy rimangono distinte. */
  atlas?: AtlasEntityMetadata;
}
type TreksDataset = { generatedAt: string | null; projects: TrekProject[] };
const EMPTY: AlpinePlacesDataset = { generatedAt: null, source: 'OpenStreetMap · ODbL 1.0', coverage: 'Dolomiti', places: [] };
const EMPTY_TREKS: TreksDataset = { generatedAt: null, projects: [] };
const EMPTY_PLACES: AlpinePlace[] = [];
type Section = 'rifugi' | 'bivacchi' | 'borghi' | 'trekking';

function parseAtlas(hash: string): { section: Section; slug: string | null; stageSlug: string|null } {
  // I permalink /trekking/:trek/:tappa hanno HTML autonomo in build SEO.
  if(!hash){
    const base=import.meta.env.BASE_URL;
    if(window.location.pathname.startsWith(base)){
      const parts=window.location.pathname.slice(base.length).split('/').filter(Boolean);
      if(parts[0]==='trekking'&&parts[1])return {
        section:'trekking',slug:parts[1],stageSlug:parts[2]??null};
      if(parts[0]==='comuni')return {section:'borghi',slug:parts[1]??null,stageSlug:null};
    }
  }
  const path = hash.replace(/^#atlante\/?/, '').split('/').filter(Boolean);
  const section = path[0] === 'borghi' || path[0] === 'bivacchi' || path[0] === 'trekking' ? path[0] : 'rifugi';
  return {section,slug:path[1]??null,stageSlug:path[2]??null};
}

const sectionLabels: Record<Section,string> = { rifugi:'RIFUGI',bivacchi:'BIVACCHI',borghi:'PAESI',trekking:'TREKKING A TAPPE' };

function PlaceBadge({ place }: { place: AlpinePlace }) {
  return <span className={`cb-atlas-kind cb-atlas-kind--${place.kind}`}>
    <AlpinePlaceIcon kind={place.kind} size={19}/>
    {place.kind === 'rifugio' ? 'RIFUGIO' : place.kind === 'bivacco' ? (place.shelterTypeLabel || 'BIVACCO').toLocaleUpperCase('it-IT') : place.subtype==='italian_municipality'?'COMUNE':place.subtype==='centro_abitato'?'CENTRO ABITATO':place.subtype==='nucleo_abitato'?'NUCLEO ABITATO':'PAESE'}{place.elevationM ? ` · ${place.elevationM.toLocaleString('it-IT')} m` : ''}
  </span>;
}

export function PlaceDetail({ place, onBack }: { place: AlpinePlace; onBack: string }) {
  const [nearby,setNearby]=useState<Route[]>([]);
  const [loading,setLoading]=useState(true);
  const [water,setWater]=useState<AlpineWaterPoint[]>([]);
  const [selectedWaterSlug,setSelectedWaterSlug]=useState<string|null>(null);
  const [localAtlas,setLocalAtlas]=useState<AlpinePlace[]>([]);
  const mapPlaces=useMemo(()=>[place],[place]);
  const nearbyPlaces=useMemo(()=>{
    const linked=(place.relations??[]).map(relation=>relation.target);
    return nearbyAtlasPlaces(place,localAtlas,{maxKm:8,limit:8}).filter(({place:other})=>{
      const pathname=alpinePlaceLink(other);
      return !linked.some(target=>target.id===other.slug ||
        target.href===pathname || target.href?.replace(/^https?:\/\/[^/]+/,'')===pathname);
    });
  },[place,localAtlas]);
  const mapNearbyPoints=useMemo(()=>nearbyPlaces.map(({place:other})=>({
    slug:other.slug,name:other.name,lat:other.lat,lng:other.lng,
    subtype:other.kind==='borgo'?'village':'refuge',
  })),[nearbyPlaces]);
  useEffect(()=>{
    let alive=true;
    void loadAlpinePlaces().then(dataset=>{if(alive)setLocalAtlas(dataset.places);});
    return ()=>{alive=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    setLoading(true);setNearby([]);
    void loadRoutesInBounds(placeBounds(place,4))
      .then(routes=>{if(active)setNearby(routesNear(routes,place.lng,place.lat,place.kind==='borgo'?1600:1100,22));})
      .catch(()=>{if(active)setNearby([]);})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[place]);
  useEffect(()=>{
    let active=true;setWater([]);setSelectedWaterSlug(null);
    void loadAlpineWater().then(data=>{if(active)setWater(alpineWaterNear(data.sources,place.lng,place.lat,1800,14));});
    return ()=>{active=false;};
  },[place]);
  useEffect(()=>{track('atlas_place_view',place.slug);},[place.slug]);

  const tagged=nearby.filter(route=>(route.stops??[]).some(stop=>stop.slug===place.slug));
  const departures=tagged.filter(route=>(route.stops??[]).some(stop=>stop.slug===place.slug&&stop.relation==='partenza'));
  const arrivals=tagged.filter(route=>!departures.includes(route)&&(route.stops??[]).some(stop=>stop.slug===place.slug&&stop.relation==='arrivo'));
  const passes=tagged.filter(route=>!departures.includes(route)&&!arrivals.includes(route));
  const around=nearby.filter(route=>!tagged.includes(route));
  const kindLabel=place.kind==='rifugio'?'rifugio alpino':place.kind==='bivacco'?(place.shelterTypeLabel?.toLowerCase()||'bivacco'):place.subtype==='italian_municipality'?'comune italiano':'località montana';
  const isCensusSettlement=place.kind==='borgo' &&
    (place.subtype==='centro_abitato'||place.subtype==='nucleo_abitato');
  const verifiedParent=place.relations?.find(r=>r.type==='part_of'&&r.verified&&r.target?.kind==='municipality');
  const hasContactInfo=Boolean(place.operator||place.openingHours||place.phone||place.email||place.website);
  const population2021=isCensusSettlement&&typeof place.facts?.popolazione?.value==='number'
    ?place.facts.popolazione.value:null;
  const families2021=isCensusSettlement&&typeof place.facts?.famiglie?.value==='number'
    ?place.facts.famiglie.value:null;
  const placeLine=place.subtype==='italian_municipality'
    ? `${place.name} è un comune della ${place.administrativeHierarchy?.region||"regione di riferimento"}.`
    : isCensusSettlement
    ? `${place.name} è ${place.subtype==='centro_abitato'?'un centro abitato':'un nucleo abitato'} censito da ISTAT nel 2021${verifiedParent?' nel Comune di '+verifiedParent.target.name:''}.`
    : place.kind==='borgo'
    ? `${place.name} è una località censita nell'Atlante Cima Becco.`
    : `${place.name} è un ${kindLabel} censito nell'Atlante Cima Becco.`;
  const municipality=place.subtype==='italian_municipality';
  const detailRows: { label:string; value:string }[]=[
    ...(municipality?[{label:'Regione',value:place.administrativeHierarchy?.region||'Non indicata'},
      {label:'Provincia',value:place.administrativeHierarchy?.province||'Non indicata'},
      ...(typeof place.facts?.superficieKm2?.value==='number'?[{label:'Superficie comunale',value:place.facts.superficieKm2.value.toLocaleString('it-IT',{maximumFractionDigits:2})+' km²'}]:[]),
      ...(typeof place.facts?.altitudineTerritorioMinM?.value==='number'?[{label:'Quota minima territorio (ISTAT DEM 2021)',value:place.facts.altitudineTerritorioMinM.value.toLocaleString('it-IT')+' m'}]:[]),
      ...(typeof place.facts?.altitudineTerritorioMaxM?.value==='number'?[{label:'Quota massima territorio (ISTAT DEM 2021)',value:place.facts.altitudineTerritorioMaxM.value.toLocaleString('it-IT')+' m'}]:[]),
      ...(typeof place.facts?.altitudineTerritorioMediaM?.value==='number'?[{label:'Quota media territorio (ISTAT DEM 2021)',value:place.facts.altitudineTerritorioMediaM.value.toLocaleString('it-IT')+' m'}]:[]),
      ...(typeof place.facts?.sindacoNome?.value==='string'?[{label:'Sindaco rilevato dal DAIT',value:place.facts.sindacoNome.value}]:[]),
      ...(typeof place.facts?.mandatoInizio?.value==='string'?[{label:'In carica dal (DAIT)',value:place.facts.mandatoInizio.value}]:[]),
    ]:[]),

    ...(isCensusSettlement&&verifiedParent?[{label:'Comune di appartenenza (dato 2021)',value:verifiedParent.target.name}]:[]),
    ...(population2021!==null?[{label:'Residenti censiti (2021)',value:population2021.toLocaleString('it-IT')}]:[]),
    ...(families2021!==null?[{label:'Famiglie censite (2021)',value:families2021.toLocaleString('it-IT')}]:[]),
    ...(isCensusSettlement&&typeof place.facts?.abitazioni?.value==='number'?[{label:'Abitazioni (2021)',value:place.facts.abitazioni.value.toLocaleString('it-IT')}]:[]),
    ...(place.seasonal?[{label:'Stagionalità',value:place.seasonal}]:[]),
    ...(place.access?[{label:'Accesso dichiarato in OSM',value:place.access}]:[]),

    ...(place.winterRoom?[{label:'Locale invernale',value:place.winterRoom}]:[]),
    ...(place.address?[{label:'Indirizzo',value:place.address}]:[]),
    {label:'Coordinate WGS84',value:`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`},
    ...(place.elevationSource?[{label:'Fonte della quota',value:place.elevationSource==='dem'?'Stima del modello altimetrico DEM':'Quota registrata in OpenStreetMap'}]:[]),
  ];
  return <ThemedDetailLayout category={place.kind==='rifugio'?'rifugi':place.kind==='bivacco'?'bivacchi':'paesi'}
    backHref={onBack}
    backLabel={`Esplora ${place.kind==='rifugio'?'i rifugi':place.kind==='bivacco'?'i bivacchi':'i paesi'}`}
    sidebarLabel="Posizione e contatti"
    sidebar={<section id="cb-place-map" tabIndex={-1} className="cb-location-side-map">
      <MapContextLabel kicker="CARTOGRAFIA DEL LUOGO" title={place.name}/>
      <AlpineAtlasMap places={mapPlaces} kind={place.kind} presentation={dossierPresentation()} selected={place} routes={nearby}
        contextualPoints={mapNearbyPoints}
        onNaturalSelect={point=>{
          const neighbor=nearbyPlaces.find(item=>item.place.slug===point.slug);
          if(neighbor)window.location.assign(alpinePlaceLink(neighbor.place));
        }}
        water={water} selectedWaterSlug={selectedWaterSlug} onWaterSelect={setSelectedWaterSlug}
        height="100%" caption={place.name}/>
    </section>}
  >
    {(place.kind==='rifugio'||place.kind==='bivacco') ? <RefugeProfile place={place} routes={nearby} loadingRoutes={loading} nearbyPlaces={nearbyPlaces} allPlaces={localAtlas} water={water} onWaterSelect={slug=>{
        setSelectedWaterSlug(slug);scrollToDetailSection('cb-place-map');
      }}/> : municipality ? <MunicipalityProfile
        place={place} routeGroups={{departures,arrivals,passes,around}}
        loadingRoutes={loading} nearbyPlaces={nearbyPlaces} water={water}
        selectedWaterSlug={selectedWaterSlug}
        onWaterSelect={slug=>{setSelectedWaterSlug(slug);scrollToDetailSection('cb-place-map');}}/> : <>
    <DossierHero eyebrow={<><PlaceBadge place={place}/></>} title={place.name}
        media={<><figure className="cb-location-hero-media">
        <AlpinePlaceVisual key={place.slug} place={place}/>
        <div className="cb-location-avatar">{place.logo?<img src={place.logo.url} alt={'Logo ufficiale di '+place.name}/>:<AlpinePlaceIcon kind={place.kind} size={39}/>}</div>
        <figcaption>{place.photo?'Fotografia del luogo':'Rappresentazione topografica: fotografia del luogo non disponibile'}</figcaption>
      </figure></>}>
        {municipality&&Boolean(place.aliases?.length)&&<p className="cb-location-muted-note">Noto anche come {(place.aliases||[]).map(a=>a.value).join(' · ')}</p>}
        <p className="cbv1-dossier__lead">{place.shortSummary || placeLine}</p>
        {place.kind==='borgo'&&place.description&&<p className="cb-location-story">{place.description}</p>}
        {isCensusSettlement&&verifiedParent&&<p className="cb-location-muted-note">Località del <a href={`${import.meta.env.BASE_URL}comuni/${encodeURIComponent(verifiedParent.target.slug||'')}/`}>Comune di {verifiedParent.target.name}</a> · classificazione ISTAT 2021</p>}

        <AtlasDossierBlocks record={place} placement="alerts"/>
        <DetailMetrics label="Informazioni principali" items={[
          { label: municipality ? (place.facts?.quotaCentroM ? 'Quota del centro ISTAT' :
              place.facts?.elevationReportedM ? 'Quota riportata Wikidata' :
              place.facts?.altitudineTerritorioMinM&&place.facts?.altitudineTerritorioMaxM?'Quota territorio (min–max DEM)':'Quota non disponibile')
              : 'Altitudine' + (place.elevationSource === 'dem' ? ' stimata' : ''),
            value: place.elevationM != null ? place.elevationM.toLocaleString('it-IT') + ' m' :
              municipality && typeof place.facts?.altitudineTerritorioMinM?.value==='number' &&
              typeof place.facts?.altitudineTerritorioMaxM?.value==='number'?
              place.facts.altitudineTerritorioMinM.value.toLocaleString('it-IT')+'–'+
              place.facts.altitudineTerritorioMaxM.value.toLocaleString('it-IT')+' m':'n.d.' },
          ...(municipality&&typeof place.facts?.superficieKm2?.value==='number'?[{label:'Superficie',value:place.facts.superficieKm2.value.toLocaleString('it-IT',{maximumFractionDigits:1})+' km²'}]:[]),
          ...(municipality&&typeof place.facts?.altitudineTerritorioMaxM?.value==='number'?[{label:'Quota massima (territorio DEM)',value:place.facts.altitudineTerritorioMaxM.value.toLocaleString('it-IT')+' m'}]:[]),
          ...(population2021!==null?[{label:'Residenti (2021)',value:population2021.toLocaleString('it-IT')}]:[]),
          ...(families2021!==null?[{label:'Famiglie (2021)',value:families2021.toLocaleString('it-IT')}]:[]),
          ...(place.capacity != null ? [{ label: 'Posti letto', value: place.capacity }] : []),
          { label: 'Sentieri vicini', value: loading ? '…' : nearby.length },
        ]}/>
        <div className="cb-location-actions">
          <button type="button" className="cb-location-action-primary cb-icon-link" onClick={()=>scrollToDetailSection('cb-place-map')}><FaIcon name="map" size={14}/> ESPLORA SULLA MAPPA</button>
          {place.phone&&<a href={'tel:'+place.phone.replace(/[^+\d]/g,'')}>CHIAMA</a>}
          {place.email&&<a href={'mailto:'+place.email}>SCRIVI</a>}
        </div>
      </DossierHero>
    <DetailJumpNav items={[
      {id:"cb-place-essential",label:"Dati",icon:"compass"},
      ...(hasContactInfo?[{id:"cb-place-contacts",label:"Contatti",icon:"house" as const}]:[]),
      ...(Boolean(place.connectedPeople?.length)?[{id:"cb-place-people",label:"Personaggi",icon:"mountain" as const}]:[]),
      ...(!municipality&&place.history?[{id:"cb-place-story",label:"Storia",icon:"mountain" as const}]:[]),
      {id:"cb-place-weather",label:"Meteo",icon:"compass"},
      {id:"cb-place-itineraries",label:"Sentieri",icon:"route"},
      ...(water.length?[{id:'cb-place-water',label:'Acqua',icon:'water' as const}]:[]),
      ...(nearbyPlaces.length?[{id:"cb-place-nearby",label:"Dintorni",icon:"location-dot" as const}]:[]),
      {id:"cb-place-map",label:"Mappa",icon:"map"},
    ]}/>
        <section id="cb-place-essential" className="cb-detail-group cb-detail-group--first cb-location-section cb-location-dossier" aria-labelledby="cb-location-info-heading">
          <DetailSectionHeading kicker="01 / DATI ESSENZIALI" title={isCensusSettlement?"I NUMERI DEL LUOGO.":municipality?"IL COMUNE IN CIFRE.":"PRIMA DI PARTIRE."} id="cb-location-info-heading" description={isCensusSettlement?"Residenti, famiglie e abitazioni della singola località, rilevati al 31 dicembre 2021; non valori del Comune.":municipality?"Dati ufficiali e indicatori territoriali. Le quote DEM 2021 descrivono l'intero territorio, non l'altitudine del municipio.":"Informazioni disponibili nelle fonti cartografiche, da verificare con la struttura quando necessario."}/>
          <DetailFacts rows={detailRows}/>
        </section>
        {hasContactInfo&&<section id="cb-place-contacts" className="cb-detail-group cb-detail-group--practical cb-location-section cb-location-contact-card" aria-labelledby="cb-location-contact-title">
          <DetailSectionHeading kicker="02 / INFO PRATICHE" id="cb-location-contact-title" title="CONTATTI E ACCESSO."/>
          {place.operator&&<p><strong>Gestore o ente: </strong>{place.operator}</p>}
          {place.openingHours&&<p><strong>Orari dichiarati: </strong>{place.openingHours}</p>}
          <div className="cb-location-contact-links">
            {place.phone&&<a className="cb-icon-link" href={'tel:'+place.phone.replace(/[^+\d]/g,'')}><FaIcon name="phone" size={13}/> {place.phone}</a>}
            {place.email&&<a className="cb-icon-link" href={'mailto:'+place.email}><FaIcon name="envelope" size={13}/> {place.email}</a>}
            {place.website&&<a className="cb-icon-link" href={place.website} target="_blank" rel="noopener noreferrer"><FaIcon name="arrow-up-right-from-square" size={12}/> Sito ufficiale</a>}
          </div>
          {place.kind!=='borgo'&&place.fee&&<div className="cb-location-cost">
            <span>PREZZI / ACCESSO</span>
            {/^\s*(yes|no)\s*$/i.test(place.fee)?<strong>{place.fee.toLowerCase()==='no'?'Accesso indicato gratuito':'Tariffa presente, importo da verificare'}</strong>:
              <><strong>{place.fee}</strong>{/\d/.test(place.fee)&&<span className="cb-location-dobloni" title="Importo dichiarato; non è un rating"><FaIcon name="coins" size={14}/> <small>Importo dichiarato · verifica con il gestore</small></span>}</>}
          </div>}
        </section>}
        {!municipality&&place.history&&<section id="cb-place-story" className="cb-detail-group cb-location-section">
          <DetailSectionHeading kicker="03 / STORIA E TERRITORIO" title="STORIA DEL LUOGO."/>
          <p className="cb-location-story">{place.history}</p>
        </section>}
        {Boolean(place.connectedPeople?.length)&&<section id="cb-place-people" className="cb-detail-group cb-location-section">
          <DetailSectionHeading kicker="PERSONE / STORIA DEL TERRITORIO" title="VITE LEGATE ALLA MONTAGNA."
            description="Nascita, residenza storica e luogo di attività sono relazioni distinte, verificate mediante gli identificativi di Wikidata. Nessuna appartenenza è dedotta dalla sola provincia."/>
          <div className="cb-person-grid">
            {place.connectedPeople!.filter(p=>p.verified&&p.category==='montagna').map(p=><article key={p.personId+':'+p.relationType} className="cb-person-card">
              <div className="cb-person-card-top"><span>ALPINISMO E MONTAGNA</span><span>{p.relationType==='birthplace_of'?'NATA/O QUI':p.relationType==='historical_residence_of'?'RESIDENZA STORICA':'ATTIVITÀ QUI'}</span></div>
              {p.portrait?.url&&p.portrait.portraitCandidate&&p.portrait.subjectVerified&&p.portrait.reuseAllowed&&<img className="cb-person-portrait" src={p.portrait.url} alt={'Immagine attribuita a '+p.name} loading="lazy" decoding="async"/>}
              <h3>{p.name}</h3><p className="cb-person-role">{p.role}</p>
              {(p.birthDate||p.deathDate)&&<p className="cb-person-dates">{[p.birthDate,p.deathDate].filter(Boolean).join(' – ')}</p>}
              {(p.biography||p.description)&&<p>{(p.biography||p.description)?.slice(0,280)}</p>}
              {p.wikipediaUrl&&<a href={p.wikipediaUrl} target="_blank" rel="noopener noreferrer">Biografia documentata <AtlasIcon name="arrow-up-right" size={14}/></a>}
            </article>)}
          </div>
          {place.connectedPeople!.some(p=>p.verified&&p.category==='cultura_e_ricerca')&&<>
            <h3 className="cb-person-section-subtitle">Altre figure del territorio</h3>
            <div className="cb-person-grid">
              {place.connectedPeople!.filter(p=>p.verified&&p.category==='cultura_e_ricerca').map(p=><article key={p.personId+':'+p.relationType} className="cb-person-card">
                <div className="cb-person-card-top"><span>CULTURA E RICERCA</span><span>PERSONA NATA QUI</span></div>
                {p.portrait?.url&&p.portrait.portraitCandidate&&p.portrait.subjectVerified&&p.portrait.reuseAllowed&&<img className="cb-person-portrait" src={p.portrait.url} alt={'Immagine attribuita a '+p.name} loading="lazy" decoding="async"/>}
              <h3>{p.name}</h3><p className="cb-person-role">{p.role}</p>
                {(p.birthDate||p.deathDate)&&<p className="cb-person-dates">{[p.birthDate,p.deathDate].filter(Boolean).join(' – ')}</p>}
                {(p.biography||p.description)&&<p>{(p.biography||p.description)?.slice(0,280)}</p>}
                {p.wikipediaUrl&&<a href={p.wikipediaUrl} target="_blank" rel="noopener noreferrer">Approfondimento biografico <AtlasIcon name="arrow-up-right" size={14}/></a>}
              </article>)}
            </div>
          </>}
        </section>}
        <section id="cb-place-weather" className="cb-detail-group cb-location-section" aria-label="Meteo del luogo">
          <AlpineWeatherPanel lat={place.lat} lng={place.lng} name={place.name}/>
        </section>

        <section id="cb-place-itineraries" className="cb-detail-group cb-location-section cb-location-itineraries" aria-label="Sentieri vicini">
          <DetailSectionHeading kicker="03 / ESCURSIONI E ACCESSI" title="SENTIERI NEI DINTORNI." description="Tracce disponibili in zona: la vicinanza geometrica al percorso non certifica un accesso diretto."/>
          {loading?<p className="cb-atlas-loading">Recupero i sentieri cartografati…</p>:<>
            <RouteGroup title="PARTONO DA QUI" items={departures}/>
            <RouteGroup title="ARRIVANO QUI" items={arrivals}/>
            <RouteGroup title="PASSANO VICINO" items={passes}/>
            <RouteGroup title="ALTRI ITINERARI IN ZONA" items={around}/>
            {!nearby.length&&<p className="cb-location-muted-note">Non sono state trovate tracce indicizzate nelle immediate vicinanze. Non implica che non esistano sentieri.</p>}
          </>}
        </section>

        {water.length>0&&<section id="cb-place-water" className="cb-detail-group cb-location-section cb-location-water">
          <DetailSectionHeading kicker="04 / RISORSE IN ZONA" title="ACQUA NEI DINTORNI." description="Fonti mappate entro circa 1,8 km in linea d'aria. La potabilità, l'accessibilità e la disponibilità vanno verificate sul posto."/>
          <WaterNearbyList points={water} selectedSlug={selectedWaterSlug}
            onSelect={slug=>{setSelectedWaterSlug(slug);scrollToDetailSection('cb-place-map');}}/>
        </section>}

        <AtlasDossierBlocks record={place} placement="core"/>
        <NearbyAtlasPlaces items={nearbyPlaces}/>
        <AtlasDossierBlocks record={place} placement="connections"/>
        <AtlasDossierBlocks record={place} placement="media"/>
        <footer className="cb-location-credits">
          Informazioni indicative e aggiornabili: verificare le condizioni reali sul territorio.
        </footer>
        <p className="cb-location-safety"><strong>IN MONTAGNA SERVE LA TESTA.</strong> Posizione, meteo, apertura e condizioni possono cambiare. Verifica con le fonti ufficiali prima di partire.</p>
    </>}
  </ThemedDetailLayout>;
}

function TrekStageDetail({trek,stage}:{trek:TrekProject;stage:TrekSourceStage}) {
  const parentHref=`${import.meta.env.BASE_URL}trekking/${encodeURIComponent(trek.slug)}/`;
  const stageHref=(slug:string)=>`${parentHref}${encodeURIComponent(slug)}/`;
  const isVariant=stage.type==='documented_variant';
  const previous=trek.documentedStages?.find(item=>item.slug===stage.previousStageSlug);
  const next=trek.documentedStages?.find(item=>item.slug===stage.nextStageSlug);
  const main=trek.documentedStages?.find(item=>item.slug===stage.mainStageSlug);
  const variants=!isVariant?(trek.documentedVariants??[]).filter(item=>item.number===stage.number):[];
  const ordinal=stage.number;

  const [stageRoutes,setStageRoutes]=useState<Route[]>([]);
  useEffect(()=>{
    let alive=true;
    setStageRoutes([]);
    void loadTrekkingStageTrack(stage.geometryPath,stage.title,stage.gpxUrl||stage.sourceUrl)
      .then(routes=>{if(alive)setStageRoutes(routes);});
    return ()=>{alive=false;};
  },[stage.geometryPath,stage.title,stage.gpxUrl,stage.sourceUrl]);
  const suggestedTitle=useMemo(()=>previewStageTitle(trek.slug,stage,stageRoutes),[trek.slug,stage,stageRoutes]);
  const effortBasis=stage.sourceUrl;
  const effortPreview=effortPreviewEnabled()&&trek.slug==='sentiero-italia'&&stage.slug==='tappa-si-p11'&&
    stage.type==='source_published_stage'&&effortBasis==='https://sentieroitalia.cai.it/track/si-p11/';
  const lengthUnknown=typeof stage.reportedDistanceKm!=='number' && typeof stage.distanceKmDerived!=='number';
  return <ThemedDetailLayout category="trekking"
    backHref={parentHref}
    backLabel={"Torna a "+trek.title}
    className="cb-trek-profile"
    sidebarLabel="Tappa e fonti"
    sidebar={<div className="cb-trek-stage-sidebar">
      {stageRoutes.length>0&&<section className="cb-location-side-map" aria-label="Traccia cartografica GPX della tappa">
        <MapContextLabel kicker="TRACCIA DI FONTE" title={stage.title}/>
        <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo" presentation={dossierPresentation()} routes={stageRoutes} height={340} caption="TRACCIA VERIFICATA"/>
      </section>}
      {stageRoutes.some(route=>route.elevationAvailable&&route.coordinates.length>2)&&
        <section className="cb-location-section" aria-label="Profilo altimetrico della tappa">
          <h3>Profilo altimetrico della traccia</h3>
          {stageRoutes.filter(route=>route.elevationAvailable&&route.coordinates.length>2).map((route,index)=>
            <div key={route.slug}>
              {stageRoutes.length>1&&<p className="cb-location-muted-note">Segmento {index+1} — profilo non unito artificialmente ad altri tratti</p>}
              <ElevationProfile points={route.coordinates} height={145}/>
            </div>)}
          <p className="cb-location-muted-note">Quote effettivamente presenti nella geometria sorgente; non costituiscono misure certificate sul campo.</p>
        </section>}
      <section className="cb-location-section" aria-label="Documentazione tappa">
      <p className="cb-atlas-eyebrow">SCHEDA TAPPA · FONTE DOCUMENTATA</p>
      <h2>{stage.sourceStageId}</h2>
      <p><strong>Ambito:</strong> {trek.stageScope||trek.region||"Trekking documentato"}</p>
      <p><strong>Provenienza:</strong> {stage.sourceProvider||trek.source?.provider||"Fonte dell'itinerario"}</p>
      <p><a href={stage.sourceUrl} target="_blank" rel="noopener noreferrer">Descrizione originale della fonte <AtlasIcon name="arrow-up-right" size={14}/></a></p>
      {stage.gpxUrl&&<p><a href={stage.gpxUrl} target="_blank" rel="noopener noreferrer">GPX originale della tappa <AtlasIcon name="arrow-up-right" size={14}/></a></p>}
      <p className="cb-location-muted-note">{stageRoutes.length? "La geometria proviene dal tracciato originale associato alla tappa dalla fonte ufficiale. Non certifica apertura o condizioni attuali.":"La geometria di questa tappa non è verificata: non mostriamo un percorso ipotetico."}</p>
      <p className="cb-location-muted-note">La presenza di un rifugio nella guida non conferma apertura, disponibilità dei letti o possibilità di prenotazione.</p>
    </section></div>}
  >
    <DossierHero eyebrow={<><span className="cb-atlas-kind cb-atlas-kind--trek">{isVariant?'VARIANTE DOCUMENTATA':'TAPPA DOCUMENTATA'} · {stage.sourceStageId}</span></>} title={stage.title}
        media={<><figure className="cb-trek-hero-art" aria-label="Illustrazione topografica, non fotografia della tappa"><span>{isVariant?'VARIANTE':'TAPPA'} {ordinal}</span></figure></>}>
        {suggestedTitle&&<p className="cb-location-muted-note" data-trail-title-pilot="true">Titolo suggerito: {suggestedTitle}</p>}
        <p className="cbv1-dossier__lead">{stage.from&&stage.to?'Da '+stage.from+' a '+stage.to:trek.title}</p>
        <p className="cb-location-story">{stage.editorial?.description??'Dati in aggiornamento: consulta la fonte originale.'}</p>
        <DetailMetrics label="Dati della tappa" items={[
          ...(typeof stage.reportedDistanceKm==='number'?[{label:'Distanza riportata dalla fonte',value:stage.reportedDistanceKm+' km'}]:[]),
          ...(typeof stage.distanceKmDerived==='number'?[{label:'Lunghezza calcolata dalla traccia',value:stage.distanceKmDerived+' km'}]:[]),
          ...(typeof stage.gainMDerived==='number'?[{label:'Salita ricavata dalla traccia',value:'+'+stage.gainMDerived+' m'}]:[]),
          ...(typeof stage.reportedDurationMinutes==='number'?[{label:'Tempo effettivo, fonte',value:Math.floor(stage.reportedDurationMinutes/60)+' h '+String(stage.reportedDurationMinutes%60).padStart(2,'0')+' min'}]:[]),
          ...(typeof stage.reportedGainM==='number'?[{label:'Salita riportata',value:'+'+stage.reportedGainM+' m'}]:[]),
          ...(typeof stage.reportedLossM==='number'?[{label:'Discesa riportata',value:'-'+stage.reportedLossM+' m'}]:[]),
          ...(stage.reportedDifficulty?[{label:'Difficoltà originale',value:stage.reportedDifficulty}]:[]),
          {label:'Identificativo fonte',value:stage.sourceStageId},
        ]}/>
        {effortPreview&&<RoutePhysicalEffortNote evidence={{
          scope:'stage',
          distanceM:typeof stage.reportedDistanceKm==='number'?{value:stage.reportedDistanceKm*1000,basis:effortBasis}:undefined,
          gainM:typeof stage.reportedGainM==='number'?{value:stage.reportedGainM,basis:effortBasis}:undefined,
        }}/>}
        {lengthUnknown&&<p className="cb-location-muted-note">La lunghezza della singola tappa non è stata calcolata: il link GPX rimanda alla traccia ufficiale, senza inventare chilometri.</p>}
        {stage.editorial?.sourceDiscrepancy&&<p className="cb-location-alert">Indicazione della fonte: {stage.editorial.sourceDiscrepancy}</p>}
        <p className="cb-location-alert">Tempi e difficoltà appartengono alla fonte indicata e non attestano condizioni attuali. Verifica chiusure, meteo, acqua e appoggi prima di partire.</p>
      </DossierHero>
    <DetailJumpNav items={[
      {id:'cb-trek-stage-passages',label:'Passaggi',icon:'route'},
      {id:'cb-trek-stage-planning',label:'Organizzazione',icon:'compass'},
      {id:'cb-trek-stage-stays',label:'Dove fermarsi',icon:'house'},
      {id:'cb-trek-stage-navigation',label:'Le altre tappe',icon:'route'},
    ]}/>
    <section id="cb-trek-stage-passages" className="cb-detail-group cb-location-section cb-location-dossier">
      <DetailSectionHeading kicker="01 / SVILUPPO" title="DAL PUNTO DI PARTENZA ALL’ARRIVO."
        description="Sequenza di luoghi documentata dalla fonte. I nomi dei passaggi non sono punti GPS certificati né dichiarazioni di accesso."/>
      <p>{stage.editorial?.description}</p>
      <h3>Luoghi e passaggi documentati dalla fonte</h3>
      <ol>{(stage.editorial?.passages??[]).map((name,i)=><li key={name+'-'+i}>{name}</li>)}</ol>
    </section>
    <section id="cb-trek-stage-planning" className="cb-detail-group cb-location-section cb-location-dossier">
      <DetailSectionHeading kicker="02 / PIANIFICAZIONE" title="COME LEGGERE QUESTA TAPPA."
        description="Indicazioni editoriali basate sulla descrizione di fonte, distinte dalle condizioni in tempo reale."/>
      <p>{stage.editorial?.planning}</p>
      {stage.hasSourceNameContinuityReview&&<p className="cb-location-muted-note">La denominazione del luogo di inizio differisce da quella della tappa precedente: verificare il collegamento sulla fonte originale.</p>}
      {stage.quality?.sourceStageGraphJoinVerified===false&&<p className="cb-location-muted-note">L’identità tra questa tappa e singole relation OSM non è ancora verificata: nessun percorso combinato viene proposto automaticamente.</p>}
      <p><a href={stage.sourceUrl} rel="noopener noreferrer" target="_blank">Leggi la documentazione ufficiale <AtlasIcon name="arrow-up-right" size={14}/></a>
        {stage.gpxUrl&&<> · <a href={stage.gpxUrl} rel="noopener noreferrer" target="_blank">Apri la traccia GPX originale <AtlasIcon name="arrow-up-right" size={14}/></a></>}</p>
    </section>
    <section id="cb-trek-stage-stays" className="cb-detail-group cb-location-section cb-location-dossier">
      <DetailSectionHeading kicker="03 / LOGISTICA" title="DOVE FERMARSI E DORMIRE."
        description="Punti di appoggio e località citati dalla fonte. Il loro stato corrente non è verificato; i bivacchi non equivalgono a pernottamenti prenotabili."/>
      {(stage.accommodations??[]).length?
        <div className="cb-atlas-routes">{(stage.accommodations??[]).map((item,i)=>
          <TrekAccommodationItem item={item} key={item.name+'-'+i}/>)}</div>
        :<p className="cb-location-muted-note">Per questa variante la fonte non indica una struttura specifica verificata. Consulta il piano della tappa madre e la documentazione dell’ente, senza presumere la disponibilità di alloggi.</p>}
    </section>
    <section id="cb-trek-stage-navigation" className="cb-detail-group cb-location-section cb-location-dossier">
      <DetailSectionHeading kicker="03 / CONTINUA" title="NAVIGA L’INTERO TREKKING."
        description="L'ordine indica la successione pubblicata dalla fonte; non certifica il raccordo geometrico fra i capi tappa."/>
      <div className="cb-atlas-routes">
        {previous&&<a href={stageHref(previous.slug)}><AtlasIcon name="arrow-left" size={14}/> Tappa precedente · {previous.number}: {previous.from} – {previous.to}</a>}
        {main&&<a href={stageHref(main.slug)}>Tappa principale {main.number} · {main.from} – {main.to} <AtlasIcon name="arrow-up-right" size={14}/></a>}
        <a href={parentHref}>Riepilogo di tutte le tappe · {trek.title} <AtlasIcon name="arrow-up-right" size={14}/></a>
        {next&&<a href={stageHref(next.slug)}>Tappa successiva <AtlasIcon name="arrow-right" size={14}/> {next.number}: {next.from} – {next.to}</a>}
        {variants.map(item=><a key={item.slug} href={stageHref(item.slug)}>Variante documentata: {item.variantLabel} <AtlasIcon name="arrow-up-right" size={14}/></a>)}
      </div>
    </section>
    <footer className="cb-location-credits">Testi editoriali Cima Becco e metadati riportati dalla fonte indicata. La cartografia, se presente, proviene dal GPX associato alla singola tappa; la continuità e la percorribilità attuali non sono garantite. Provenienza e attribuzioni nel registro centralizzato delle fonti.</footer>
  </ThemedDetailLayout>;
}

function TrekDetail({ trek, onBack }: { trek: TrekProject; onBack: string }) {
  const [previewRoutes, setPreviewRoutes] = useState<Route[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setPreviewRoutes([]);
    setLoading(true);
    // GPX della fonte prima dei soli candidati nominali OSM.
    const geo = (trek.documentedStages??[]).filter(stage=>stage.geometryPath).slice(0,3);
    const candidates = trek.stages.length ? trek.stages.flatMap(stage => stage.routeSlugs) : trek.routeSlugs;
    const slugs = [...new Set(candidates)].slice(0,3);
    void Promise.allSettled(geo.map(stage=>
        loadTrekkingStageTrack(stage.geometryPath,stage.title,stage.gpxUrl||stage.sourceUrl)))
      .then(async results=>{
        const genuine=results.flatMap(item=>item.status==='fulfilled'?item.value:[]);
        if(genuine.length)return genuine;
        const fallback=await Promise.allSettled(slugs.map(loadRouteBySlug));
        return fallback.flatMap(item=>item.status==='fulfilled'&&item.value?[item.value]:[]);
      })
      .then(routes=>{if(active)setPreviewRoutes(routes);})
      .finally(()=>{if(active)setLoading(false);});
    return () => { active = false; };
  }, [trek]);

  return <ThemedDetailLayout category="trekking"
    backHref={onBack}
    backLabel="Tutti i trekking"
    sidebarLabel="Cartografia del trekking"
    className="cb-trek-profile"
    sidebar={<section id="cb-place-map" tabIndex={-1} className="cb-location-side-map">
      <MapContextLabel kicker="TAPPE DEL TREKKING" title={trek.title}/>
      {previewRoutes.length?<AlpineAtlasMap places={EMPTY_PLACES} kind="borgo" presentation={dossierPresentation()} routes={previewRoutes}
        caption="ANTEPRIMA TAPPE" height="100%"/>:
        <div className="cb-trek-empty-map">{loading?'Caricamento delle tracce…':'Nessuna traccia disponibile per questa anteprima.'}</div>}
    </section>}
  >
        <DossierHero eyebrow={<><span className="cb-atlas-kind cb-atlas-kind--trek">TREKKING A TAPPE</span></>} title={trek.title}
        media={<><figure className="cb-trek-hero-art" aria-label="Illustrazione topografica; fotografia del trekking non disponibile"><span>ALTE VIE / TREKKING</span></figure></>}>
        <p className="cbv1-dossier__lead">{trek.slogan}</p>
            <p className="cb-location-story">{trek.description}</p>
            {trek.editorial?.planning&&<p className="cb-location-story">{trek.editorial.planning}</p>}
            <AtlasDossierBlocks record={trek.atlas ?? {}} placement="alerts"/>
            <DetailMetrics label="Dati del trekking" items={[
              {label:'Tappe secondo la fonte',value:trek.metrics?.publishedStages ?? trek.documentedStages?.length ?? 'Non indicate'},
              ...(trek.metrics?.publishedDistanceKmApprox!==undefined
                ?[{label:'Distanza indicativa, fonte',value:'≈ '+trek.metrics.publishedDistanceKmApprox+' km'}]:[]),
              {label:'Tappe con dati di fonte in archivio',value:trek.documentedStages?.length ?? 0},
              {label:'Varianti documentate',value:trek.documentedVariants?.length ?? 0},
              {label:'Relazioni OSM candidate',value:trek.routeSlugs.length},
              {label:'Tracce disponibili in anteprima',value:loading?'…':previewRoutes.length},
            ]}/>
            {trek.source&&<p className="cb-location-muted-note">
              Fonte di riferimento: <a href={trek.source.url} rel="noopener noreferrer" target="_blank">{trek.source.provider} <AtlasIcon name="arrow-up-right" size={14}/></a>
              {trek.region?' · '+trek.region:''}
              {trek.metrics?.publishedStart&&trek.metrics.publishedEnd?' · '+'da '+trek.metrics.publishedStart+' a '+trek.metrics.publishedEnd:''}
            </p>}
            {trek.sourceContext==='iniziativa_storica_2022_2023'&&
              <p className="cb-location-muted-note">Itinerario documentato come iniziativa storica SAT: non è indicazione di un trekking attualmente attivo.</p>}
            <p className="cb-location-alert">Le metriche e le tappe sono riportate dalla fonte indicata. Le relazioni OSM candidate non sono abbinate automaticamente alle tappe: continuità, accessibilità e percorribilità vanno verificate.</p>
      </DossierHero>
        <DetailJumpNav items={[
          ...((trek.documentedStages?.length||trek.documentedVariants?.length)?[{id:"cb-trek-sourced-stages",label:"Tappe di fonte",icon:"route" as const}]:[]),
          ...(trek.stages.length?[{id:"cb-trek-stages",label:"Tappe nominate OSM",icon:"route" as const}]:[]),
          ...(trek.routeSlugs.length?[{id:"cb-trek-routes",label:"Segmenti",icon:"compass" as const}]:[]),
          {id:"cb-place-map",label:"Mappa",icon:"map"},
        ]}/>
        {(Boolean(trek.documentedStages?.length)||Boolean(trek.documentedVariants?.length))&&
          <section id="cb-trek-sourced-stages" className="cb-detail-group cb-detail-group--first cb-location-section cb-location-dossier">
            <DetailSectionHeading kicker="01 / FONTI" title="TAPPE DOCUMENTATE."
              description="Sequenza e dati pubblicati dall'ente di riferimento. I GPX collegati appartengono alla fonte: non implicano una continuità verificata da Cima Becco."/>
            {trek.stageScope&&<p className="cb-location-muted-note">Ambito dell'elenco: {trek.stageScope}</p>}
            <div className="cb-atlas-routes">{(trek.documentedStages??[]).map(stage=>
              <div key={stage.sourceStageId} className="cb-trek-stage-entry">
                {stage.slug?<a href={`${import.meta.env.BASE_URL}trekking/${encodeURIComponent(trek.slug)}/${encodeURIComponent(stage.slug)}/`}>
                  <strong>TAPPA {stage.number} · {stage.sourceStageId} <AtlasIcon name="arrow-up-right" size={14}/></strong>
                </a>:<strong>TAPPA {stage.number} · {stage.sourceStageId}</strong>}
                {stage.from&&stage.to&&<p>{stage.from} <AtlasIcon name="arrow-right" size={14}/> {stage.to}</p>}
                {(stage.reportedDurationMinutes!==undefined||stage.reportedGainM!==undefined||
                  stage.reportedLossM!==undefined||stage.reportedDifficulty)&&
                  <p className="cb-location-muted-note">
                    {typeof stage.reportedDurationMinutes==='number'?Math.floor(stage.reportedDurationMinutes/60)+' h '+String(stage.reportedDurationMinutes%60).padStart(2,'0')+' min · ':''}
                    {typeof stage.reportedGainM==='number'&&<><AtlasIcon name="elevation-up" size={14}/> Salita {stage.reportedGainM} m · </>}
                    {typeof stage.reportedLossM==='number'&&<><AtlasIcon name="elevation-down" size={14}/> Discesa {stage.reportedLossM} m · </>}
                    {stage.reportedDifficulty?'Difficoltà fonte: '+stage.reportedDifficulty:''}
                  </p>}
                <a href={stage.sourceUrl} target="_blank" rel="noopener noreferrer">Scheda dell'ente <AtlasIcon name="arrow-up-right" size={14}/></a>
                {stage.gpxUrl&&<a href={stage.gpxUrl} target="_blank" rel="noopener noreferrer"> GPX dalla fonte <AtlasIcon name="arrow-up-right" size={14}/></a>}
                 {stage.geometryPath&&<span className="cb-location-muted-note"> · Traccia GPX verificata e visualizzabile nella scheda</span>}
              </div>)}
              {(trek.documentedVariants??[]).map(stage=>
                <div key={stage.sourceStageId} className="cb-trek-stage-entry">
                  {stage.slug?<a href={`${import.meta.env.BASE_URL}trekking/${encodeURIComponent(trek.slug)}/${encodeURIComponent(stage.slug)}/`}>
                    <strong>VARIANTE TAPPA {stage.number} · {stage.variantLabel} <AtlasIcon name="arrow-up-right" size={14}/></strong>
                  </a>:<strong>VARIANTE TAPPA {stage.number} · {stage.variantLabel}</strong>}
                  <a href={stage.sourceUrl} target="_blank" rel="noopener noreferrer">Fonte e variante <AtlasIcon name="arrow-up-right" size={14}/></a>
                  {stage.gpxUrl&&<a href={stage.gpxUrl} target="_blank" rel="noopener noreferrer"> GPX della variante <AtlasIcon name="arrow-up-right" size={14}/></a>}
                </div>)}
            </div>
          </section>}
        {trek.stages.length > 0 && <section id="cb-trek-stages" className="cb-detail-group cb-detail-group--first cb-location-section cb-location-dossier">
          <DetailSectionHeading kicker="01 / PERCORSO" title="TAPPE NOMINATE IN OSM." description="Numeri presenti nei nomi delle relazioni OpenStreetMap, non riconciliati con le tappe pubblicate dalla fonte."/>
          <div className="cb-atlas-routes">{trek.stages.map(stage =>
            <div key={stage.number}><strong>TAPPA {stage.number}</strong>
              {stage.routeSlugs.map(slug => <a href={`${import.meta.env.BASE_URL}route/${encodeURIComponent(slug)}/`} key={slug}>Apri il segmento {slug} <AtlasIcon name="arrow-up-right" size={14}/></a>)}
            </div>)}</div>
        </section>}
        {trek.routeSlugs.length > 0 && <section id="cb-trek-routes" className="cb-detail-group cb-location-section cb-location-itineraries">
          <DetailSectionHeading kicker="02 / DATI CARTOGRAFICI" title="SEGMENTI COLLEGATI." description="Elementi realmente censiti, consultabili singolarmente sulla mappa."/>
          <div className="cb-atlas-routes">{trek.routeSlugs.slice(0, 80).map(slug =>
            <a key={slug} href={`${import.meta.env.BASE_URL}route/${encodeURIComponent(slug)}/`}>Apri il segmento cartografico <AtlasIcon name="arrow-up-right" size={14}/> <small>{slug}</small></a>)}</div>
        </section>}
        <section id="cb-trek-accommodations" className="cb-detail-group cb-location-section cb-location-dossier">
          <DetailSectionHeading kicker="03 / PERNOTTAMENTI" title="RIFUGI E POSTI TAPPA."
            description="Rifugi, bivacchi e punti tappa esplicitamente nominati dalle fonti. La disponibilità non è confermata in tempo reale."/>
          {(trek.accommodations??[]).length?
            <div className="cb-atlas-routes">{(trek.accommodations??[]).map((item,i)=>
              <TrekAccommodationItem item={item} key={item.name+'-'+i}/>)}</div>
            :null}
          {(trek.documentedStages??[]).some(stage=>(stage.accommodations??[]).length>0)&&
            <div className="cb-atlas-routes">
              {(trek.documentedStages??[]).filter(stage=>Boolean(stage.slug)&&(stage.accommodations??[]).length>0).map(stage=>
                <div key={stage.slug} className="cb-trek-stage-entry">
                  <a href={String(import.meta.env.BASE_URL)+'trekking/'+encodeURIComponent(trek.slug)+'/'+encodeURIComponent(stage.slug)+'/'}><strong>Tappa {stage.number}: {stage.from} <AtlasIcon name="arrow-right" size={14}/> {stage.to} <AtlasIcon name="arrow-up-right" size={14}/></strong></a>
                  <p>{(stage.accommodations??[]).map(x=>x.name).join(' · ')}</p>
                </div>)}
            </div>}
          {!(trek.accommodations??[]).length&&!(trek.documentedStages??[]).some(stage=>(stage.accommodations??[]).length>0)&&
            <p className="cb-location-muted-note">Non abbiamo ancora una lista di posti tappa riconciliati con la fonte di questo trekking. Consulta la documentazione del gestore: non indichiamo rifugi solo perché vicini alla traccia.</p>}
          <p className="cb-location-muted-note">Prenotazioni, aperture e stato dei bivacchi devono sempre essere verificati prima del trekking. I punti lungo il percorso non sono automaticamente pernottamenti disponibili.</p>
        </section>
        <AtlasDossierBlocks record={trek.atlas ?? {}} placement="core"/>
        <AtlasDossierBlocks record={trek.atlas ?? {}} placement="connections"/>
        <AtlasDossierBlocks record={trek.atlas ?? {}} placement="media"/>
        <footer className="cb-location-credits">Dati escursionistici e geometrie dei singoli segmenti: verifica sempre segnaletica e condizioni prima della partenza.</footer>
  </ThemedDetailLayout>;
}

export function AlpineAtlasPage() {
  const [hash,setHash] = useState(() => window.location.hash);
  const [data,setData] = useState<AlpinePlacesDataset>(EMPTY);
  const [placesLoaded,setPlacesLoaded] = useState(false);
  const [treks,setTreks] = useState<TreksDataset>(EMPTY_TREKS);
  const [treksLoaded,setTreksLoaded]=useState(false);
  const [query,setQuery] = useState('');
  const [visible,setVisible] = useState(36);
  const {section,slug,stageSlug}=parseAtlas(hash);
  usePageTitle(sectionLabels[section] + ' · Cima Becco');
  useEffect(()=>{
    if(section==='trekking'||window.location.pathname.includes('/comuni/'))return;
    if(slug){
      const kind=section==='rifugi'?'rifugio':section==='bivacchi'?'bivacco':'borgo';
      window.location.replace(import.meta.env.BASE_URL+atlasCategory(kind)+'/'+encodeURIComponent(slug)+'/');
    }else window.location.replace(homeHref(section==='borghi'?'paesi':section));
  },[section,slug]);
  useEffect(() => {
    const change = () => {setHash(window.location.hash);setQuery('');setVisible(36);window.scrollTo({top:0});};
    window.addEventListener('hashchange',change);
    return ()=>window.removeEventListener('hashchange',change);
  },[]);
  useEffect(() => {
    void loadAlpinePlaces().then(setData).catch(()=>undefined).finally(()=>setPlacesLoaded(true));
    void fetch(`${import.meta.env.BASE_URL}data/trekking-projects.json`)
      .then(r=>r.ok?r.json():EMPTY_TREKS).then((result:TreksDataset)=>{if(Array.isArray(result.projects))setTreks(result);})
      .catch(()=>undefined)
      .finally(()=>setTreksLoaded(true));
  },[]);
  const onlyComuni=!slug && window.location.pathname.endsWith('/comuni/');
  const allSectionPlaces=useMemo(()=>data.places.filter(place=>atlasCategory(place.kind)===section &&
    (!onlyComuni||place.subtype==='italian_municipality')),[data,section,onlyComuni]);
  const places=useMemo(()=>allSectionPlaces.filter(place=>place.name.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))),[allSectionPlaces,query]);
  const place=slug?data.places.find(p=>(p.slug===slug||canonicalAtlasSlug(p)===slug) && atlasCategory(p.kind)===section &&
    (!window.location.pathname.includes('/comuni/') || p.subtype==='italian_municipality')):null;
  const trek=slug?treks.projects.find(p=>p.slug===slug):null;
  const trekStage=trek&&stageSlug ? [...(trek.documentedStages??[]),...(trek.documentedVariants??[])]
    .find(s=>s.slug===stageSlug):null;
  // Same canonical index as ferrate, lakes, summits and GPX trails.
  // Detail/stage routes and the classic rendering remain untouched.
  if(section==='trekking'&&!slug&&
    typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1')){
    return <TrekkingIndexV1 projects={treks.projects} loaded={treksLoaded}/>;
  }
  // A direct permalink mounts before the atlas data is available. Do not flash
  // the missing-dossier layout for a valid municipality or trek.
  if(slug&&!(section==='trekking'?treksLoaded:placesLoaded)){
    return <main className="cb-atlas-page">
      <p className="cb-atlas-empty" role="status" aria-busy="true">Caricamento della scheda…</p>
    </main>;
  }
  const v1Detail=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1')&&
    Boolean(place||trek&&(!stageSlug||trekStage));
  return <div className="cb-atlas-page">
    {!v1Detail&&<SiteHeader sticky/>}
    {!slug && <ExploreNavigation active={section==='trekking'?'trekking':section==='borghi'?'paesi':section}/>}
    <main className={v1Detail?'cb-atlas-shell cb-atlas-shell--v1-detail':
      slug?'cb-atlas-shell cb-atlas-shell--detail':'cb-atlas-shell'}>
      {!slug && <div className="cb-atlas-overline">CIMA BECCO / ESPLORA</div>} 
      {place ? <PlaceDetail place={place} onBack={v1Detail?
        homeHref(section==='borghi'?'paesi':section):`#atlante/${section}`}/>
        : trek&&trekStage ? <TrekStageDetail trek={trek} stage={trekStage}/>
        : trek&&!stageSlug ? <TrekDetail trek={trek} onBack={v1Detail?homeHref('atlante/trekking'):"#atlante/trekking"}/>
        : slug ? <div className="cb-atlas-empty"><h1>Questa tappa ci sfugge.</h1><p>Il dato non è ancora disponibile in questo atlante.</p><a href={`#atlante/${section}`}>Vai all'elenco</a></div>
        : <>
          <div className="cb-atlas-intro">
            <div>
              <span className="cb-atlas-eyebrow">{section==='trekking'?'TANTE TAPPE, UNA SOLA FOLLIA':'FUORI DALLA SOLITA ROTTA'}</span>
              <h1>{section==='rifugi'?'RIFUGI.\nPOI SI VEDE.':section==='bivacchi'?'BIVACCHI.\nPOCHE SCUSE.':onlyComuni?'COMUNI.\nSTORIE DI MONTAGNA.':section==='borghi'?'PAESI PICCOLI.\nGITE GROSSE.':'CAMMINI LUNGHI.\nSCUSE CORTE.'}</h1>
              <p>{section==='rifugi'?'Dove fermarti, ricaricare le gambe e scegliere la prossima salita. Rifugi veri, collegati ai sentieri mappati.'
                :section==='bivacchi'?'Ripari essenziali in quota, non strutture custodite: mappe e dati verificabili per pianificare con prudenza.'
                :section==='borghi'?'Località montane da cui partire, con sentieri, cartografia e meteo della zona.'
                  :'Alte Vie e Sentiero Italia: segmenti reali, tappe quando esistono, niente GPX inventati per riempire i buchi.'}</p>
            </div>
            <div className="cb-atlas-intro-symbol" aria-hidden="true"><AtlasIcon name={section==='rifugi'?'hut':section==='bivacchi'?'shelter':section==='borghi'?'map-pin':'route'} size={56}/></div>
          </div>
          {section!=='trekking' ? <>
            {allSectionPlaces.length>0&&<section className="cb-atlas-list-map">
              <div className="cb-atlas-section-top"><span>{section==='rifugi'?'I RIFUGI IN QUOTA':section==='bivacchi'?'I RIPARI IN QUOTA':'PAESI DA CUI PARTIRE'}</span>
                <h2>TUTTI SULLA MAPPA.</h2></div>
              <AlpineAtlasMap places={allSectionPlaces} kind={section==='rifugi'?'rifugio':section==='bivacchi'?'bivacco':'borgo'} height={350}/>
            </section>}
            <div className="cb-atlas-toolbar"><label htmlFor="cb-atlas-query">CERCA UN {section==='rifugi'?'RIFUGIO':section==='bivacchi'?'BIVACCO':'PAESE'}</label>
              <input id="cb-atlas-query" type="search" value={query} onChange={e=>{setQuery(e.target.value);setVisible(36);}} placeholder="Scrivi il nome…" />
              <span>{places.length} luoghi presenti</span>
            </div>
            {places.length>0 ? <div className="cb-atlas-grid">{places.slice(0,visible).map((item,index)=>
              <a key={item.slug} className="cb-atlas-card" href={alpinePlaceLink(item)}>
                <span className="cb-atlas-card-count">{String(index+1).padStart(2,'0')}</span>
                <PlaceBadge place={item}/>
                {item.photo&&<img className="cb-atlas-card-photo" src={item.photo.url} alt="" loading="lazy"/>}
                <h2>{item.name}</h2>
                <span className="cb-atlas-card-go">ESPLORA <AtlasIcon name="arrow-up-right" size={14}/></span>
              </a>)}</div>
            : <div className="cb-atlas-empty"><h2>{query?'Non c’è questo nome in archivio.':'Il catalogo di questa categoria non è ancora disponibile.'}</h2>
                <p>Il catalogo usa località reali di OpenStreetMap; non mostriamo località inventate.</p><a href="#map">Intanto, esplora la mappa <AtlasIcon name="arrow-up-right" size={14}/></a></div>}
            {places.length>visible && <button type="button" className="cb-atlas-more" onClick={()=>setVisible(n=>n+36)}>ALTRI {Math.min(36,places.length-visible)} LUOGHI <AtlasIcon name="arrow-down" size={14}/></button>}
          </> : <>
            <div className="cb-atlas-toolbar">
              <label htmlFor="cb-trek-search">CERCA UN TREKKING O UNA REGIONE</label>
              <input id="cb-trek-search" type="search" value={query}
                onChange={e=>{setQuery(e.target.value);setVisible(36);}}
                placeholder="Alta Via, Translagorai, Piemonte…" />
              <span>{treks.projects.filter(t=>(t.title+' '+(t.region??'')).toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))).length} trekking censiti</span>
            </div>
            <div className="cb-atlas-grid">{treks.projects.filter(t=>(t.title+' '+(t.region??'')).toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))).slice(0,visible).map(t=>
              <a key={t.slug} className="cb-atlas-card cb-atlas-trek" href={`${import.meta.env.BASE_URL}trekking/${encodeURIComponent(t.slug)}/`}>
                <span className="cb-atlas-kind cb-atlas-kind--trek">{t.region||'TREKKING A TAPPE'}</span>
                <h2>{t.title}</h2>
                <strong>{t.slogan}</strong>
                <p>{t.description}</p>
                <span className="cb-atlas-card-go">
                  {t.metrics?.publishedStages? t.metrics.publishedStages+' TAPPE DALLA FONTE · ':''}
                  {(t.documentedStages?.length||0)>0?(t.documentedStages?.length||0)+' SCHEDE TAPPA · ':''}
                  {t.routeSlugs.length} TRACCE OSM CANDIDATE <AtlasIcon name="arrow-up-right" size={14}/>
                </span>
              </a>)}</div>
            {treks.projects.filter(t=>(t.title+' '+(t.region??'')).toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))).length>visible&&
              <button type="button" className="cb-atlas-more" onClick={()=>setVisible(n=>n+36)}>ALTRI TREKKING <AtlasIcon name="arrow-down" size={14}/></button>}
          </>}
        </>}
    </main>
    {!v1Detail&&<SiteFooter/>}
  </div>;
}
