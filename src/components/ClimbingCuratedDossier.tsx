import {useEffect,useMemo,useRef,useState} from 'react';
import {DetailLayout,DetailMetrics,DetailFacts,DetailSectionHeading} from './DetailPrimitives';
import {DossierTemplate} from '../cimabecco-v1/DossierTemplate';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {DetailJumpNav} from './DetailJumpNav';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {ClimbingPhotoTopos} from './ClimbingPhotoTopos';
import {ClimbingVectorCover} from './ClimbingVectorCover';
import {NearbyClimbingTrails} from './NearbyClimbingTrails';
import {climbingNarrative} from '../lib/mountainEditorial.js';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import type {ClimbingDuplicateSubject} from '../lib/climbingDuplicateCheck';
import {ClimbingSetterAttribution} from './ClimbingSetterAttribution';
import {readClimbingState,type ClimbingState,type ClimbingFactKey} from '../lib/climbingContributions';
import {coverSrc,type ApprovedClimbingCover} from '../lib/climbingCoverPhotos';
import {ClimbingTickButton} from './ClimbingTickButton';
import {CompletionPeople,usePublicCompletionCounts} from './AtlasCompletion';
import {AuthModal} from './AuthModal';
import {useClimbingTicks} from '../lib/useClimbingTicks';
import {FaIcon} from './FaIcon';
import type {CuratedClimbingCatalog,CuratedClimbingRow} from '../lib/climbingCurated';
import {approvedToposForRoutes,commonsPhotoSrc,type ApprovedTopoCatalog} from '../lib/climbingPhotoTopos';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {climbingChildren,gradeDistributionByScale,climbingGradeBucketKey,gradeProfile,
  routeLengthSummary,independentlyMapped} from '../lib/climbingDossierMetrics';
import {parseClimbingGrade,displayClimbingGrade,climbingGradeScaleLabel,CLIMBING_GRADE_SCALES,
  type ClimbingGradeScale} from '../lib/climbingGradeAdapter';
import {loadAlpinePlaces,alpinePlaceLink,placeBounds,type AlpinePlace} from '../lib/alpinePlaces';
import {peaksInView} from '../lib/worldPeaks';
import type {Venue} from '../types';
import {straightLineKm} from '../lib/nearbyAtlas';
import {sectorColor,verifiedSectorEnvelope,type VerifiedRoutePoint} from '../lib/climbingSectorEnvelopes';
import {verifiedRouteGeoForSite,type VerifiedClimbingRouteGeoCatalog} from '../lib/climbingRouteGeo';
import {resolveCuratedClimbingFact,climbingContextHint,
  type ResolvedClimbingFact} from '../lib/climbingFactContext';
import {approvedApproachesForSite,type ClimbingApproachesCatalog} from '../lib/climbingApproachGeometry';
import './climbingCuratedDossier.css';

type Links=ReturnType<typeof buildClimbingPermalinks>;
type Props={catalog:CuratedClimbingCatalog;selected:CuratedClimbingRow;links:Links;
  topos:ApprovedTopoCatalog|null;routeGeo:VerifiedClimbingRouteGeoCatalog|null;
  approaches?:ClimbingApproachesCatalog|null;cover?:ApprovedClimbingCover};
const NO_DETAIL_PLACES:AlpinePlace[]=[];
/** Compact per-field provenance, not a second bibliography. */
function ClimbingSourceFact({fact,communityValue,limit,unit=''}:{
  fact:ResolvedClimbingFact;communityValue?:string|null;limit?:string;unit?:string;
}){
  const value=communityValue??fact.value;
  if(value===null)return null;
  const community=communityValue!=null;
  const origin=community?'Revisione community approvata':
    climbingContextHint(fact);
  const provider=community?'Community':
    fact.source?.sourceProvider==='osm'?'OpenStreetMap':
    fact.source?.sourceProvider==='cragguide'?'CragGuide':
    fact.source?.sourceProvider||'Fonte G1';
  return <span className="cb-climb-fact-provenance">
    <strong>{String(value)}{unit}</strong>
    <small>{origin}{fact.source&&!community?' · '+provider:''}
      {limit?' · '+limit:''}
      {' '}<a href="/fonti-e-crediti/" aria-label="Consulta le fonti e i crediti">Fonti</a>
    </small>
  </span>;
}
const fmt=(n:number)=>n.toLocaleString('it-IT');
function Grade({value,scale,displayScale=null}:{value:string|null|undefined;
 scale?:string|null;displayScale?:ClimbingGradeScale|null}){
 const parsed=parseClimbingGrade({grade:value,scale});
 const view=displayClimbingGrade({grade:value,scale},displayScale);
 const color=parsed.status!=='valid'?'unknown':
  parsed.band==='beginner'?'easy':parsed.band==='intermediate'?'medium':'hard';
 const title=view.converted
  ?'Conversione indicativa: originale '+view.original+' ('+
    (parsed.status==='valid'?climbingGradeScaleLabel(parsed.scale):'Scala non nota')+')'
  :view.reason?'Grado di fonte: '+view.original+'. '+view.reason:
    'Grado originale di fonte: '+view.original;
 return <span className={'cb-climb-grade cb-climb-grade-'+color} title={title}
   aria-label={view.converted?view.label+' circa, da '+view.original:view.label}>
   {view.label}{view.converted&&<abbr title="Conversione indicativa, non sostituisce il grado originale"> ≈</abbr>}
 </span>;
}
function ClimbingRouteRow({row,links,focus,onFocus,done,busy,signedIn,onToggle,onSignIn,people,displayScale}:{
  row:CuratedClimbingRow;links:Links;focus:boolean;onFocus:(id:string|null)=>void;
  done:boolean;busy:boolean;signedIn:boolean;onToggle:()=>void;onSignIn:()=>void;
  people?:number;displayScale:ClimbingGradeScale|null;
}){
  return <li className={'cb-climb-route-row'+(focus?' is-active':'')}
    onMouseEnter={()=>onFocus(row.id)} onMouseLeave={()=>onFocus(null)}
    onFocusCapture={()=>onFocus(row.id)} onBlurCapture={()=>onFocus(null)}>
    <a href={links.byRecord.get(row.id)?.path||'/falesie/'}>{row.name}</a>
    <div className="cb-climb-route-row-meta">
      {row.lengthReportedM!=null&&<span title="Lunghezza dichiarata"><FaIcon name="route" size={13}/>{row.lengthReportedM} m</span>}
      {row.boltsCountReported!=null&&<span title="Spit dichiarati, non rinvii consigliati"><FaIcon name="bolt" size={13}/>{row.boltsCountReported}</span>}
      <Grade value={row.gradeReported} scale={row.gradeSystemReported} displayScale={displayScale}/>
      <CompletionPeople count={people}/>
      <ClimbingTickButton routeName={row.name} done={done} busy={busy}
        signedIn={signedIn} onToggle={onToggle} onSignIn={onSignIn}/>
    </div>
  </li>;
}
function Histogram({routes}:{routes:CuratedClimbingRow[]}){
 const groups=gradeDistributionByScale(routes);
 const peak=Math.max(1,...groups.map(g=>g.count));
 if(!groups.length)return <p>Gradi non censiti nelle vie di questa scheda.</p>;
 return <div className="cb-climb-grade-chart">
  <div className="cb-climb-grade-bars" aria-label="Vie per grado originale e scala documentata">
   {groups.map(group=><div className="cb-climb-grade-bar" key={group.key}
      title={group.grade+' ('+group.scaleLabel+'): '+group.count+' vie'}>
    <span>{group.count}</span><div><b style={{height:Math.max(5,100*group.count/peak)+'%'}}/></div>
    <small>{group.grade} · {group.scaleLabel}</small>
   </div>)}
  </div>
  <small>{fmt(groups.reduce((sum,g)=>sum+g.count,0))} vie con grado dichiarato su {fmt(routes.length)}.
   Gradi originali raggruppati per scala; non si confrontano sistemi incompatibili.</small>
 </div>;
}
function useClimbingSurroundings(point:{lat:number;lng:number}|null){
  const [towns,setTowns]=useState<AlpinePlace[]>([]);
  const [refuges,setRefuges]=useState<AlpinePlace[]>([]);
  const [summits,setSummits]=useState<Venue[]>([]);
  useEffect(()=>{
    let active=true;
    if(!point){setTowns([]);setRefuges([]);setSummits([]);return()=>{active=false;};}
    const p={lat:point.lat,lng:point.lng};
    void loadAlpinePlaces().then(d=>{
      if(!active)return;
      setTowns(d.places.filter(x=>x.kind==='borgo'&&
        straightLineKm(p,x)<20)
        .sort((a,b)=>straightLineKm(p,a)-straightLineKm(p,b)).slice(0,4));
      setRefuges(d.places.filter(x=>x.kind==='rifugio'&&
        straightLineKm(p,x)<15)
        .sort((a,b)=>straightLineKm(p,a)-straightLineKm(p,b)).slice(0,3));
    });
    void peaksInView(placeBounds({lat:p.lat,lng:p.lng},12))
      .then(items=>{
        if(active)setSummits(items.filter(x=>x.name&&
          straightLineKm(p,{lat:x.lat,lng:x.lng})<=12)
          .sort((a,b)=>straightLineKm(p,{lat:a.lat,lng:a.lng})-
            straightLineKm(p,{lat:b.lat,lng:b.lng})).slice(0,3));
      }).catch(()=>{});
    return()=>{active=false;};
  },[point?.lat,point?.lng]);
  return {towns,refuges,summits};
}
function Nearby({point,towns,refuges,summits}:{point:{lat:number;lng:number}|null;
  towns:AlpinePlace[];refuges:AlpinePlace[];summits:Venue[]}){
  if(!point)return <p>La posizione di questa falesia non consente ancora di identificare località o rifugi nei dintorni.</p>;
  const nearest=[towns[0],refuges[0]].filter((p):p is AlpinePlace=>Boolean(p));
  const photo=(place:AlpinePlace)=>place.photo?.url||
    place.media?.find(m=>m.kind==='photo'&&m.reuseAllowed&&m.subjectVerified)?.url;
  return <div className="cb-climb-nearby-copy">
    {nearest.length>0&&<div className="cb-climb-nearby-cards">
      {nearest.map(place=><a key={place.kind+':'+place.slug} href={alpinePlaceLink(place)}
        className="cb-climb-nearby-card">
        <span className="cb-climb-nearby-thumbnail">
          {photo(place)?<img src={photo(place)} alt={place.name} loading="lazy"/>:
            <FaIcon name={place.kind==='rifugio'?'bed':'location-dot'} size={23}/>}
        </span>
        <span className="cb-climb-nearby-text">
          <small>{place.kind==='rifugio'?'Rifugio nei dintorni':'Località vicina'} · {straightLineKm(point,place).toLocaleString('it-IT',{maximumFractionDigits:1})} km</small>
          <strong>{place.name}</strong>
          {place.elevationM!=null&&<span>{place.elevationM.toLocaleString('it-IT')} m di quota</span>}
        </span>
      </a>)}
    </div>}
    {towns.length>1&&<p>Altre località vicine: {towns.slice(1).map((x,i)=><span key={x.slug}>
      {i?', ':''}<a href={alpinePlaceLink(x)}>{x.name}</a>
    </span>)}.</p>}
    {summits.length>0&&<p>Tra le cime vicine: {summits.map((x,i)=><span key={x.slug}>
      {i?', ':''}{x.name}</span>)}.</p>}
    {nearest.length===0&&summits.length===0&&<p>Nessun luogo vicino verificato nel catalogo corrente.</p>}
    <small className="cb-climb-detail-footnote">Le distanze sono in linea d'aria, non certificano la presenza di sentieri di accesso.</small>
  </div>;
}
export function ClimbingCuratedDossier({catalog,selected:baseSelected,links,topos,routeGeo,approaches=null,cover}:Props){
  const [approvedState,setApprovedState]=useState<ClimbingState|null>(null);
  const [coordinatePicking,setCoordinatePicking]=useState(false);
  const [proposedPoint,setProposedPoint]=useState<{lat:number;lng:number}|null>(null);
  useEffect(()=>{
    let active=true;setApprovedState(null);setProposedPoint(null);setCoordinatePicking(false);
    void readClimbingState(baseSelected.id).then(result=>{if(active)setApprovedState(result);}).catch(()=>{});
    return()=>{active=false;};
  },[baseSelected.id]);
  // The G1 source JSON remains immutable. Only reviewed per-entity facts are projected.
  const selected=useMemo(()=>{
    if(!approvedState)return baseSelected;
    const updated={...baseSelected};
    const keys:ClimbingFactKey[]=['name','gradeReported','gradeSystemReported',
      'lengthReportedM','boltsCountReported','pitchesReported','rockTypeReported','boltingTypeReported'];
    for(const key of keys){
      const value=approvedState.facts[key];
      if(value===undefined||value===null)continue;
      if(key==='name'||key==='gradeReported'||key==='gradeSystemReported'||key==='rockTypeReported'||key==='boltingTypeReported')
        (updated as unknown as Record<string,unknown>)[key]=String(value);
      else if(typeof value==='number')
        (updated as unknown as Record<string,unknown>)[key]=value;
    }
    return updated;
  },[baseSelected,approvedState]);
  const duplicateSubjects=useMemo<ClimbingDuplicateSubject[]>(()=>catalog.records.map(row=>({
    id:row.id,kind:row.kind,name:row.name,parentId:row.parentId,
    point:row.point&&(row.kind==='site'||row.point.role!=='site_reference_not_sector')
      ?{lat:row.point.lat,lng:row.point.lon}:null,
    href:links.byRecord.get(row.id)?.path,
  })),[catalog,links]);
  const [grade,setGrade]=useState('all');
 const [rangeScale,setRangeScale]=useState<'all'|ClimbingGradeScale>('all');
 const [rangeMin,setRangeMin]=useState('');
 const [rangeMax,setRangeMax]=useState('');
 const [displayScale,setDisplayScale]=useState<ClimbingGradeScale|null>(()=>{
   try{
     const stored=typeof window!=='undefined'?window.localStorage.getItem('cb-climbing-grade-display-v1'):null;
     return CLIMBING_GRADE_SCALES.find(scale=>scale===stored)??null;
   }catch{return null;}
 });
 useEffect(()=>{
   try{
     if(displayScale)window.localStorage.setItem('cb-climbing-grade-display-v1',displayScale);
     else window.localStorage.removeItem('cb-climbing-grade-display-v1');
   }catch{/* Browser preference storage unavailable */}
 },[displayScale]);
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(150);
  const [hovered,setHovered]=useState<string|null>(null);
  const [heroImageBroken,setHeroImageBroken]=useState(false);
  // Reviewed photo-topos are the primary visual for a mapped climbing route.
  const [authOpen,setAuthOpen]=useState(false);
  const sidebarRef=useRef<HTMLDivElement>(null);
  // Direction-aware sticky navigation (like a tall social sidebar).
  // On scroll down the pane yields only the portion outside the viewport;
  // on scroll up it slides back to expose the map/photo switch immediately.
  useEffect(()=>{
    const node=sidebarRef.current;
    const aside=node?.parentElement;
    if(!node||!aside)return;
    const topLimit=82;
    let stickyTop=topLimit;
    let previousScroll=window.scrollY;
    const lowerBound=()=>Math.min(topLimit,
      window.innerHeight-node.getBoundingClientRect().height-16);
    const paint=()=>aside.style.setProperty('--cb-climb-sticky-top',stickyTop+'px');
    const update=()=>{
      stickyTop=Math.max(lowerBound(),Math.min(topLimit,stickyTop));
      paint();
    };
    const scroll=()=>{
      const current=window.scrollY;
      const delta=current-previousScroll;
      previousScroll=current;
      if(window.innerWidth<=900)return;
      stickyTop=Math.max(lowerBound(),Math.min(topLimit,stickyTop-delta));
      paint();
    };
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);
    observer?.observe(node);
    window.addEventListener('scroll',scroll,{passive:true});
    window.addEventListener('resize',update);
    update();
    return()=>{
      observer?.disconnect();
      window.removeEventListener('scroll',scroll);
      window.removeEventListener('resize',update);
      aside.style.removeProperty('--cb-climb-sticky-top');
    };
  },[]);
  const byId=useMemo(()=>new Map(catalog.records.map(r=>[r.id,r])),[catalog.records]);
  // The G1 provenance is read from the immutable source record, never
  // retroactively assigned to a separate community-approved correction.
  const rockFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'rockTypeReported'),
    [baseSelected,catalog.records]);
  const boltingFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'boltingTypeReported'),
    [baseSelected,catalog.records]);
  const orientationFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'orientationReported'),
    [baseSelected,catalog.records]);
  const accessFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'accessReported'),
    [baseSelected,catalog.records]);
  const lengthFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'lengthReportedM'),
    [baseSelected,catalog.records]);
  const pitchesFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'pitchesReported'),
    [baseSelected,catalog.records]);
  const boltCountFact=useMemo(()=>resolveCuratedClimbingFact(
    baseSelected,catalog.records,'boltsCountReported'),
    [baseSelected,catalog.records]);
  const link=links.byRecord.get(selected.id);
  const site=link?byId.get(link.siteId):undefined;
  const siteApproaches=useMemo(()=>
    approvedApproachesForSite(approaches,site?.id??'',catalog.records),
    [approaches,site?.id,catalog.records]);
  const children=useMemo(()=>climbingChildren(selected.id,catalog.records),
    [catalog.records,selected.id]);
  const routes=useMemo(()=>selected.kind==='route'?[selected]:children.filter(r=>r.kind==='route'),
    [selected,children]);
  const ticks=useClimbingTicks(routes.map(route=>route.id));
  const publicCounts=usePublicCompletionCounts('climbing_route',routes.map(route=>route.id));
  const sectors=useMemo(()=>children.filter(r=>r.kind==='sector'||r.kind==='subsector'),[children]);
  const stats=useMemo(()=>gradeDistributionByScale(routes),[routes]);
 const rangeOptions=useMemo(()=>stats.filter(b=>b.scale===rangeScale&&b.sortScore!==null),
   [stats,rangeScale]);
 const rangeFloor=rangeOptions.find(b=>b.key===rangeMin)?.sortScore??null;
 const rangeCeiling=rangeOptions.find(b=>b.key===rangeMax)?.sortScore??null;
  const photoTopos=useMemo(()=>approvedToposForRoutes(topos,routes.map(r=>r.id)),[topos,routes]);
  const photoRouteCount=photoTopos.reduce((n,photo)=>n+photo.routes.length,0);
  const showPhotoTopos = photoTopos.length>0 && !coordinatePicking;
  const topoRouteIds=useMemo(()=>new Set(photoTopos.flatMap(photo=>photo.routes.map(route=>route.curatedRouteId))),[photoTopos]);
  const heroPhoto=photoTopos[0]?.commonsFile;
  useEffect(()=>setHeroImageBroken(false),[heroPhoto,cover?.commonsFile]);
  const filtered=useMemo(()=>routes.filter(r=>{
    if(grade!=='all'&&climbingGradeBucketKey(r.gradeReported,r.gradeSystemReported)!==grade)return false;
    if(rangeScale!=='all'){
      const parsed=parseClimbingGrade({grade:r.gradeReported,scale:r.gradeSystemReported});
      if(parsed.status!=='valid'||parsed.scale!==rangeScale)return false;
      const score=(parsed.minScore+parsed.maxScore)/2;
      if(rangeFloor!==null&&score<rangeFloor)return false;
      if(rangeCeiling!==null&&score>rangeCeiling)return false;
    }
    return !search||r.name.toLocaleLowerCase('it').includes(search.toLocaleLowerCase('it'));
  }),[routes,grade,search,rangeScale,rangeFloor,rangeCeiling]);
  const groupRows=useMemo(()=>sectors.map(s=>({sector:s,items:filtered.filter(r=>r.parentId===s.id)}))
    .filter(x=>x.items.length>0),[sectors,filtered]);
  const direct=useMemo(()=>filtered.filter(r=>r.parentId===selected.id),[filtered,selected.id]);
  // Only routes already identified to exact OSM nodes by reviewed Commons
  // photo crosswalk can acquire independent map positions.
  const approvedCoordinate=approvedState&&
    typeof approvedState.facts.latitude==='number'&&
    typeof approvedState.facts.longitude==='number'
    ?{lat:approvedState.facts.latitude,lng:approvedState.facts.longitude}:null;
  const geoPoints=useMemo(()=>{
    const routeIds=new Set(routes.map(route=>route.id));
    return verifiedRouteGeoForSite(routeGeo,site?.id??'',catalog.records)
      .filter(point=>routeIds.has(point.routeId));
  },[routeGeo,site?.id,catalog.records,routes]);
  const mapped=useMemo<NaturalMapPoint[]>(()=>[
    ...[selected,...sectors].filter(r=>r.kind!=='route'&&independentlyMapped(r))
      .map(r=>({slug:r.id,name:r.name,lat:r.point!.lat,lng:r.point!.lon,
        subtype:r.kind==='site'?'crag':'sector'})),
    ...(approvedCoordinate?[{
       slug:'community-reviewed-coordinate:'+selected.id,
       name:'Punto revisionato dalla community (v'+approvedState?.version+')',
       lat:approvedCoordinate.lat,lng:approvedCoordinate.lng,
       subtype:selected.kind==='route'?'route':'crag',
       gradeReported:selected.gradeReported||undefined,
     }]:[]),
    ...(proposedPoint?[{
       slug:'community-draft-coordinate',name:'Punto proposto: non verificato',
       lat:proposedPoint.lat,lng:proposedPoint.lng,subtype:'route',
     }]:[]),
    ...geoPoints.map(p=>({
      slug:p.routeId,name:byId.get(p.routeId)?.name||'Via documentata',
      lat:p.lat,lng:p.lng,subtype:'route',
      gradeReported:byId.get(p.routeId)?.gradeReported||undefined,
      sectorName:p.sectorId?byId.get(p.sectorId)?.name:undefined,
    })),
  ],[selected,sectors,geoPoints,byId,proposedPoint,approvedCoordinate?.lat,approvedCoordinate?.lng,approvedState?.version]);
  const sectorZones=useMemo(()=>{
    const positions:VerifiedRoutePoint[]=geoPoints.filter(p=>p.sectorId)
      .map(p=>({routeId:p.routeId,sectorId:p.sectorId!,lat:p.lat,lng:p.lng,verified:true}));
    const mapSectors=(selected.kind==='sector'||selected.kind==='subsector')
      ?[selected,...sectors]:sectors;
    return mapSectors.flatMap((sector,i)=>{
      const shape=verifiedSectorEnvelope(sector.id,sector.name,positions,sectorColor(i));
      return shape?[shape]:[];
    });
  },[geoPoints,sectors,selected]);
  const sitePoint=site?.point?{lat:site.point.lat,lng:site.point.lon}:null;
  const nearby=useClimbingSurroundings(sitePoint);
  const contextualPoints=useMemo(()=>[...nearby.towns,...nearby.refuges].map(place=>({
    slug:'context:'+place.kind+':'+place.slug,name:place.name,
    lat:place.lat,lng:place.lng,subtype:place.kind==='borgo'?'village':'refuge',
  })),[nearby.towns,nearby.refuges]);
  // A mapped sector may have no independent sector pin: anchor its map to the
  // *verified* OSM route node, never an invented centroid or presumed attack.
  const mappedFocus=independentlyMapped(selected)&&selected.point
    ?{lat:selected.point.lat,lng:selected.point.lon}
    :sitePoint??(geoPoints[0]?{lat:geoPoints[0].lat,lng:geoPoints[0].lng}:null);
  const focusedLat=mappedFocus?.lat,focusedLng=mappedFocus?.lng;
  const mapSelection=useMemo(()=>focusedLat!==undefined&&focusedLng!==undefined
    ?{lat:focusedLat,lng:focusedLng,name:site?.name||selected.name,icon:'△'}:null,
    [focusedLat,focusedLng,site?.name,selected.name]);
  const parent=selected.parentId?byId.get(selected.parentId):null;
  const length=routeLengthSummary(routes);
  const editorial=climbingNarrative({
    id:selected.id,name:selected.name,kind:selected.kind,
    gradeReported:selected.gradeReported,gradeSystemReported:selected.gradeSystemReported,
    lengthReportedM:selected.lengthReportedM,boltsCountReported:selected.boltsCountReported,
    pitchesReported:selected.pitchesReported,rockTypeReported:selected.rockTypeReported,
    boltingTypeReported:selected.boltingTypeReported,siteRock:site?.rockTypeReported,
    siteName:site?.name,
    sectorName:selected.kind==='route'&&parent?.kind!=='site'?parent?.name:undefined,
    routeCount:routes.length,sectorCount:sectors.length,
    averageLength:length?.average,measuredLengthCount:length?.measured,
    nearbyTown:nearby.towns[0]?.name,nearbySummit:nearby.summits[0]?.name,
    nearbyRefuge:nearby.refuges[0]?.name,
  });
  const mapHovered=useMemo(()=>{
    if(!hovered)return null;
    if(mapped.some(p=>p.slug===hovered))return hovered;
    const hoveredRoute=byId.get(hovered);
    const parentSector=hoveredRoute?.parentId?byId.get(hoveredRoute.parentId):null;
    return parentSector&&mapped.some(p=>p.slug===parentSector.id)?parentSector.id:null;
  },[hovered,mapped,byId]);
  // Coordinate editing temporarily presents the map; closing it restores the topo.
  const kind=selected.kind==='site'?'FALESIA':selected.kind==='route'?'VIA':'SETTORE';
  const reviewedRock=approvedState?.facts.rockTypeReported;
  const reviewedBolting=approvedState?.facts.boltingTypeReported;
  const reviewedOrientation=approvedState?.facts.orientation;
  const reviewedAccess=approvedState?.facts.accessNotes;
  const rock=reviewedRock!=null?String(reviewedRock):rockFact.value;
  const bolts=reviewedBolting!=null?String(reviewedBolting):boltingFact.value;
  useEffect(()=>{setGrade('all');setRangeScale('all');setRangeMin('');setRangeMax('');
    setSearch('');setLimit(150);setHovered(null);},[selected.id]);
  const v1Design = typeof document !== 'undefined' &&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  const dossierEyebrow = kind+' / G1 VERIFICATO'+
    (approvedState?' · REVISIONE COMMUNITY V'+approvedState.version:'');
  // Domain actions/metrics have one owner; classic and V1 only choose markup.
  const dossierActions=selected.kind==='route'?<>
    <ClimbingSetterAttribution routeId={selected.id}/>
    <div className="cb-climb-route-actions">
      <ClimbingTickButton routeName={selected.name} done={ticks.completed.has(selected.id)}
        busy={ticks.busy.has(selected.id)} signedIn={ticks.isSignedIn}
        onToggle={()=>{void ticks.toggle(selected.id);}} onSignIn={()=>setAuthOpen(true)}/>
      <small>La spunta viene salvata privatamente sul tuo account.</small>
      <CompletionPeople count={publicCounts.get(selected.id)}/>
    </div>
  </>:null;
  const dossierMetrics=selected.kind!=='route'?<DetailMetrics
    label="Numeri della falesia" items={[
      {label:'Vie censite',value:fmt(routes.length)},
      ...(sectors.length?[{label:'Settori',value:fmt(sectors.length)}]:[]),
      ...(routes.some(r=>r.gradeReported)?[{label:'Vie con grado',value:fmt(routes.filter(r=>r.gradeReported).length)}]:[]),
    ]}/>:null;
  // V1 e classic condividono esattamente lo stesso stage e corpo dati.
  // Cambia solo il contenitore: uno split responsive, nessun editor duplicato.
  const dossierStage=(
    <div className="cb-climb-map-column" id="cb-climb-map" ref={sidebarRef}>
        {photoTopos.length>0&&<div className="cb-climb-sidebar-header">
          <span className="cb-climb-label">FALESIA / VIE SULLA ROCCIA</span>
          <strong>{fmt(photoRouteCount)} linee tracciate sulle fotografie</strong>
          <p>Esplora le fotografie della parete e seleziona un tracciato per vedere la via corrispondente. Ogni linea è abbinata alla sua immagine originale.</p>
        </div>}
        {showPhotoTopos?
          <div id="cb-climb-topo-panel" role="tabpanel" aria-label="Vie tracciate sulla fotografia">
            <ClimbingPhotoTopos catalog={topos} routeIds={routes.map(r=>r.id)}
              extraCover={cover}
              focusedRouteId={hovered} availableRoutes={routes} userId={ticks.userId}
              onSignIn={()=>setAuthOpen(true)}
              openRoute={id=>window.location.assign(links.byRecord.get(id)?.path||'/falesie/')}/>
          </div>:
          <section id="cb-climb-map-panel" role={coordinatePicking?'status':undefined}
            className="cb-climb-map-frame" aria-label="Mappa satellitare della falesia">
            <span className="cb-climb-label">{coordinatePicking?'SCEGLI UNA POSIZIONE':'ATLANTE / VISTA DAL SATELLITE'}</span>
            <h2>La parete, dall'alto.</h2>
            {mapSelection?<AlpineAtlasMap places={NO_DETAIL_PLACES} kind="borgo"
              selectedPoint={mapSelection} naturalPoints={mapped}
              contextualPoints={contextualPoints} illustrativeRegions={sectorZones}
              climbingApproaches={siteApproaches}
              fitNaturalPoints={geoPoints.length>1} maxFitNaturalZoom={18} initialPointZoom={16}
              onCoordinatePick={coordinatePicking?(point)=>{
                setProposedPoint(point);setCoordinatePicking(false);
              }:undefined}
              onNaturalSelect={p=>{if(coordinatePicking||p.slug==='community-draft-coordinate'||
                  p.slug.startsWith('community-reviewed-coordinate:'))return;
                if(p.slug.startsWith('context:')){
                  const near=[...nearby.towns,...nearby.refuges].find(place=>
                    p.slug==='context:'+place.kind+':'+place.slug);
                  if(near)window.location.assign(alpinePlaceLink(near));
                  return;
                }
                const url=links.byRecord.get(p.slug)?.path;if(url)window.location.assign(url);}}
              initialBasemap="satellite" highlightedNaturalSlug={mapHovered}
              onNaturalHover={slug=>setHovered(slug&&byId.has(slug)?slug:null)}
              caption={'Punti documentati di '+selected.name} height="min(58vh, 630px)"/>:
              <p>Posizione geografica non ancora verificata.</p>}
            <p className="cb-climb-map-note">
              {siteApproaches.length?
                <>In turchese tratteggiato: {siteApproaches.length} accessi geometrici
                  documentati da OSM, senza garanzia di percorribilità o apertura attuale. </>:
                <>Nessuna geometria d'accesso espressamente verificata per questa falesia. </>}
              {geoPoints.length>0?
              <>Sono visibili {fmt(geoPoints.length)} punti di vie da nodi OSM riconciliati; le aree colorate dei settori sono indicative e non delimitano la parete. </>:
              <>Non sono ancora disponibili coordinate individuali verificate per le vie di questa scheda. </>}
              Le coordinate community revisionate sono distinte dai punti OSM accertati. Mostriamo solo coordinate con provenienza:
              {selected.kind==='route'?' il segnaposto indica la falesia, non l’attacco della via.':
                ' il punto del sito non equivale alla posizione di ogni via.'}
              {' '}Settori e vie senza coordinate individuali si consultano attraverso elenco e topo fotografici.</p>
          </section>}
      </div>
  );
  const dossierContent=(<>
      <nav className="cb-climb-trail" aria-label="Percorso">
        <a href="/falesie/">Falesie</a>
        {site&&site.id!==selected.id&&<span> / <a href={links.byRecord.get(site.id)?.path}>{site.name}</a></span>}
        {parent&&parent.id!==site?.id&&<span> / <a href={links.byRecord.get(parent.id)?.path}>{parent.name}</a></span>}
        <span> / {selected.name}</span>
      </nav>
      <div className="cb-climb-dossier-cover" aria-label={'Copertina di '+selected.name}>
        <ClimbingVectorCover/>
        {!heroImageBroken&&(cover||heroPhoto)&&<img
          src={cover?coverSrc(cover,1200):commonsPhotoSrc(heroPhoto!,1200)}
          alt={cover?.role==='local-rock-context'
            ?'Pareti vicine documentate: '+cover.depicted
            :'Fotografia della parete di '+(site?.name||selected.name)}
          onError={()=>setHeroImageBroken(true)} loading="eager"/>}
        <small>{!heroImageBroken&&cover?
          <> {cover.role==='local-rock-context'?'Parete nei dintorni (non la falesia)':'Fotografia verificata'}:
            {' '}<a href={cover.sourcePageUrl} target="_blank" rel="noopener noreferrer">
              {cover.author} · {cover.license}</a></>:
          !heroImageBroken&&heroPhoto?'Foto-topo Commons · crediti nella galleria':
          'ILLUSTRAZIONE VETTORIALE · CIMA BECCO'}</small>
      </div>
      {v1Design?
        <div className="cb-climb-dossier-hero">
          <DossierTemplate eyebrow={dossierEyebrow} title={selected.name}
            summary={editorial} metrics={dossierMetrics}
            actions={dossierActions} sections={[]}/>
        </div>:
        <header className="cb-climb-dossier-hero">
          <span className="cb-climb-label">{dossierEyebrow}</span>
          <h1>{selected.name}</h1>
          <p>{editorial}</p>
          {dossierActions}
          {dossierMetrics}
        </header>}
      <DetailJumpNav items={[
        {id:'cb-climb-facts',label:'Dati'},
        ...(selected.kind!=='route'&&routes.length?[{id:'cb-climb-distribution',label:'Difficoltà'},
          {id:'cb-climb-routes',label:'Vie'}]:[]),
        {id:'cb-climb-surroundings',label:'Dintorni'},
        {id:'cb-climb-map',label:photoTopos.length?'Foto delle vie':'Mappa'},
      ]}/>
      <section className="cb-climb-detail-section" id="cb-climb-facts">
        <DetailSectionHeading kicker="INFORMAZIONI TECNICHE" title={selected.kind==='route'?'Scheda tecnica della via':'La parete, in breve'}/>
         <label className="cb-climb-route-search">Visualizza i gradi nella scala
           <select aria-label="Scala dei gradi da visualizzare" value={displayScale??'source'}
             onChange={event=>setDisplayScale(event.target.value==='source'?null:
               event.target.value as ClimbingGradeScale)}>
             <option value="source">Originale della fonte</option>
             {CLIMBING_GRADE_SCALES.map(scale=><option key={scale} value={scale}>
               {climbingGradeScaleLabel(scale)}
             </option>)}
           </select>
         </label>
         {displayScale&&<p className="cb-climb-result-count">Le conversioni sono indicative. Il grado originale rimane conservato e consultabile.</p>}

        <DetailFacts rows={[
          ...(rock?[{label:rockFact.status==='inherited_context'?
            'Roccia nel contesto della falesia':'Tipo di roccia',
            value:<ClimbingSourceFact fact={rockFact}
              communityValue={reviewedRock!=null?String(reviewedRock):null}/> }]:[]),
          ...(selected.kind==='route'&&selected.gradeReported?[{label:'Grado',value:<Grade value={selected.gradeReported} scale={selected.gradeSystemReported} displayScale={displayScale}/>}]:[]),
          ...(selected.kind==='route'&&selected.lengthReportedM!=null?[{
            label:'Lunghezza',value:<ClimbingSourceFact fact={lengthFact} unit=" m"
              communityValue={approvedState?.facts.lengthReportedM!=null?
                String(approvedState.facts.lengthReportedM):null}/>,
          }]:[]),
          ...(selected.kind==='route'&&selected.pitchesReported!=null?[{
            label:'Tiri',value:<ClimbingSourceFact fact={pitchesFact}
              communityValue={approvedState?.facts.pitchesReported!=null?
                String(approvedState.facts.pitchesReported):null}/>,
          }]:[]),
          ...(selected.kind==='route'&&selected.boltsCountReported!=null?[{
            label:'Spit riportati',value:<ClimbingSourceFact fact={boltCountFact}
              communityValue={approvedState?.facts.boltsCountReported!=null?
                String(approvedState.facts.boltsCountReported):null}
              limit="Non equivale ai rinvii consigliati"/>,
          }]:[]),
          ...(selected.kind!=='route'&&bolts?[{
            label:boltingFact.status==='inherited_context'?
              'Chiodatura nel contesto della zona':'Chiodatura',
            value:<ClimbingSourceFact fact={boltingFact}
              communityValue={reviewedBolting!=null?String(reviewedBolting):null}
              limit="Non certifica lo stato delle protezioni"/>,
          }]:[]),
          ...(orientationFact.value!==null||reviewedOrientation!=null?[{
            label:orientationFact.status==='inherited_context'&&reviewedOrientation==null?
              'Orientamento della zona':'Orientamento dichiarato',
            value:<ClimbingSourceFact fact={orientationFact}
              communityValue={reviewedOrientation!=null?String(reviewedOrientation):null}/>,
          }]:[]),
          ...(accessFact.value!==null||reviewedAccess!=null?[{label:'Accesso riportato',
            value:<ClimbingSourceFact fact={accessFact}
              communityValue={reviewedAccess!=null?String(reviewedAccess):null}
              limit="Non garantisce accesso consentito o percorribile"/> }]:[]),
          ...(selected.kind!=='route'&&length?[{label:'Lunghezza media',value:length.average+' m ('+length.measured+' vie misurate)'}]:[]),
          ...(site&&site.id!==selected.id?[{label:'Falesia',value:<a href={links.byRecord.get(site.id)?.path}>{site.name}</a>}]:[]),
          ...(parent&&parent.id!==site?.id?[{label:'Settore',value:<a href={links.byRecord.get(parent.id)?.path}>{parent.name}</a>}]:[]),
        ]}/>
        <p className="cb-climb-detail-footnote">Mostriamo soltanto informazioni
          documentate: un dato mancante non equivale a zero. I dati ereditati
          descrivono il contesto della parete, mai la via specifica.
          {accessFact.status==='unknown'&&reviewedAccess==null&&
             ' Non abbiamo un accesso verificato per questa entità.'}
        </p>
      </section>
      {approvedState&&<section className="cb-climb-community-approved" aria-label="Revisione approvata">
        <strong>Correzioni approvate dalla community · versione {approvedState.version}</strong>
        <p>Le informazioni indicate sono state revisionate. Il catalogo sorgente e le versioni precedenti rimangono conservati.</p>
        <dl>{Object.entries(approvedState.facts).filter(([key])=>!['parentId'].includes(key))
          .slice(0,22).map(([key,value])=><div key={key}>
            <dt>{({'name':'Nome','gradeReported':'Grado','boltsCountReported':'Spit / rinvii',
              'latitude':'Latitudine proposta','longitude':'Longitudine proposta',
              'orientation':'Orientamento','rockTypeReported':'Roccia','routeDescription':'Descrizione',
              'routeHeightM':'Altezza (m)','boltingTypeReported':'Chiodatura','exposure':'Sole e ombra',
              'approachNotes':'Avvicinamento','parkingNotes':'Parcheggio','accessNotes':'Accesso',
              'topoNotes':'Relazione','routeType':'Tipo di via'} as Record<string,string>)[key]??key}</dt>
            <dd>{value===null?'Rimosso':String(value)}</dd>
          </div>)}</dl>
      </section>}
      <ClimbingContributionPanel selected={selected} sitePoint={sitePoint}
        duplicateSubjects={duplicateSubjects}
        mapPicked={proposedPoint} onPickModeChange={setCoordinatePicking}
        onSignIn={()=>setAuthOpen(true)}/>
      {selected.kind!=='route'&&routes.length>1&&<section className="cb-climb-detail-section" id="cb-climb-distribution">
        <DetailSectionHeading kicker="ANALISI DELLA FALESIA" title="La distribuzione dei gradi"/>
        <Histogram routes={routes}/>
        <p className="cb-climb-grade-reading">{gradeProfile(routes)}</p>
      </section>}
      {selected.kind!=='route'&&routes.length>0&&<section className="cb-climb-detail-section" id="cb-climb-routes">
        <DetailSectionHeading kicker="VIE E SETTORI" title="Scegli la tua linea"
          description="Filtra per grado: i settori che non contengono vie corrispondenti non vengono mostrati."/>
        <label className="cb-climb-route-search">Cerca una via
          <input type="search" value={search} placeholder="Nome della via…"
            onChange={e=>setSearch(e.target.value)}/></label>
         <div className="cb-climb-grade-filter" role="group" aria-label="Filtra per grado e scala">
          <button type="button" aria-pressed={grade==='all'} onClick={()=>setGrade('all')}>Tutti</button>
          {stats.map(item=><button type="button" key={item.key}
             aria-pressed={grade===item.key} onClick={()=>setGrade(item.key)}
             title={item.grade+' · '+item.scaleLabel}>
             <Grade value={item.grade} scale={item.scale??item.scaleLabel}
               displayScale={displayScale}/><small>{item.scaleLabel} · {item.count}</small></button>)}
        </div>
        <details className="cb-climb-collaboration-advanced">
           <summary>Filtra per intervallo di difficoltà (scala originale)</summary>
           <label className="cb-climb-route-search">Scala
             <select value={rangeScale} aria-label="Scala del filtro per intervallo"
               onChange={event=>{
                 setRangeScale(event.target.value as 'all'|ClimbingGradeScale);
                 setRangeMin('');setRangeMax('');setGrade('all');
               }}>
               <option value="all">Nessun filtro di intervallo</option>
               {CLIMBING_GRADE_SCALES.filter(scale=>stats.some(b=>b.scale===scale))
                 .map(scale=><option key={scale} value={scale}>{climbingGradeScaleLabel(scale)}</option>)}
             </select>
           </label>
           {rangeScale!=='all'&&<>
             <label className="cb-climb-route-search">Da
               <select aria-label="Grado minimo del filtro" value={rangeMin}
                 onChange={event=>setRangeMin(event.target.value)}>
                 <option value="">Qualsiasi</option>
                 {rangeOptions.map(b=><option value={b.key} key={b.key}>{b.grade}</option>)}
               </select>
             </label>
             <label className="cb-climb-route-search">A
               <select aria-label="Grado massimo del filtro" value={rangeMax}
                 onChange={event=>setRangeMax(event.target.value)}>
                 <option value="">Qualsiasi</option>
                 {rangeOptions.map(b=><option value={b.key} key={b.key}>{b.grade}</option>)}
               </select>
             </label>
             <small>Il filtro considera solo vie con grado e scala documentati, senza riclassificare valori mancanti.</small>
           </>}
         </details>
         <p className="cb-climb-result-count">{fmt(filtered.length)} vie corrispondenti</p>
        {ticks.error&&<p role="alert" className="cb-climb-editor-error">{ticks.error}</p>}
        {direct.length>0&&<div className="cb-climb-sector-group">
          <h3>Vie direttamente collegate</h3>
          <ul>{direct.slice(0,limit).map(r=><ClimbingRouteRow key={r.id} row={r} links={links} displayScale={displayScale}
            people={publicCounts.get(r.id)} focus={hovered===r.id} onFocus={setHovered}
            done={ticks.completed.has(r.id)} busy={ticks.busy.has(r.id)}
            signedIn={ticks.isSignedIn} onToggle={()=>{void ticks.toggle(r.id);}}
            onSignIn={()=>setAuthOpen(true)}/>)}</ul>
        </div>}
        {groupRows.map(({sector,items})=><div className="cb-climb-sector-group" key={sector.id}>
          <div className="cb-climb-sector-heading" onMouseEnter={()=>setHovered(sector.id)}
            onMouseLeave={()=>setHovered(null)}
            onFocusCapture={()=>setHovered(sector.id)} onBlurCapture={()=>setHovered(null)}
            style={{borderLeft:'4px solid '+sectorColor(sectors.findIndex(s=>s.id===sector.id))}}>
            <span>SETTORE / {items.length} VIE</span>
            <h3><a href={links.byRecord.get(sector.id)?.path}>{sector.name}</a></h3>
            <small>{independentlyMapped(sector)?'Punto del settore verificato':'Vie non georeferenziate individualmente'}</small>
            {items.some(r=>topoRouteIds.has(r.id))&&<a className="cb-climb-sector-topo-link"
              href={links.byRecord.get(sector.id)?.path||'/falesie/'}>
              <FaIcon name="mountain" size={14}/> Apri foto con {items.filter(r=>topoRouteIds.has(r.id)).length} vie tracciate
            </a>}
          </div>
          <ul>{items.slice(0,limit).map(r=><ClimbingRouteRow key={r.id} row={r} links={links} displayScale={displayScale}
            people={publicCounts.get(r.id)} focus={hovered===r.id} onFocus={setHovered}
            done={ticks.completed.has(r.id)} busy={ticks.busy.has(r.id)}
            signedIn={ticks.isSignedIn} onToggle={()=>{void ticks.toggle(r.id);}}
            onSignIn={()=>setAuthOpen(true)}/>)}</ul>
        </div>)}
        {!filtered.length&&<p className="cb-climb-empty">Nessuna via con i filtri selezionati.</p>}
        {filtered.length>limit&&<button type="button" className="cb-climb-showmore"
          onClick={()=>setLimit(n=>n+150)}>Mostra altre vie</button>}
      </section>}
      <section className="cb-climb-detail-section" id="cb-climb-surroundings">
        <DetailSectionHeading kicker="TERRITORIO" title="Intorno alla falesia"/>
        <Nearby point={sitePoint} towns={nearby.towns} refuges={nearby.refuges} summits={nearby.summits}/>
        <NearbyClimbingTrails point={sitePoint}/>
      </section>
      <p className="cb-climb-detail-credits">Gradi e valori sono dati descrittivi, non verifiche della sicurezza.
        Fotografie con licenza controllata e altre fonti sono raccolte in
        {' '}<a href="/fonti-e-crediti/">Fonti e crediti</a>.</p>
  </>);
  return <div className="cb-climb-dossier-g1">
    {v1Design?
      <DossierPageShell category="falesie" scrollStage backHref="/falesie/" backLabel="Tutte le falesie"
        stage={dossierStage} stageLabel={'Mappa e topo di '+selected.name}
        railLabel={'Dossier e vie di '+selected.name}>
        {dossierContent}
      </DossierPageShell>:
      <DetailLayout backHref="/falesie/" backLabel="Tutte le falesie"
        sidebarLabel={'Mappa e topo di '+selected.name}
        className="cb-climb-detail-layout" sidebar={dossierStage}>
        {dossierContent}
      </DetailLayout>}
    {authOpen&&<AuthModal onClose={()=>setAuthOpen(false)}/>}
  </div>;
}
