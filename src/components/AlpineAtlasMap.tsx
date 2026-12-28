import {useRelationPreview} from '../lib/atlasRelationPreview';
import { HomeSatelliteAtmosphere } from '../map/homeSatelliteAtmosphere';
import type { HomeMapWeather } from '../lib/homeMapWeather';
import { createAtlasIcon, isAtlasIconName } from './AtlasIcon';
import { useEffect, useMemo, useRef, useState } from 'react';
import '../alpineMap.css';
import { Map as MapLibreMap, Marker, NavigationControl, Popup, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection, LineString, MultiLineString } from 'geojson';
import '../map/worker';
import type { Route } from '../types';
import { MAP_STYLE_URL, MAP_LIGHT_STYLE_URL } from '../map/constants';
import { installMountainBasemap, setMountainBasemap, setMountainTerrain, MountainBasemapControl, preferredBasemap, preferredTileProvider, hasMapboxTiles, type MountainBasemap } from '../map/mountainBasemap';
import { addRouteHoverLayer, setRouteHover } from '../map/layers';
import { nearestRoutePointIndex } from '../lib/routeHover';
import { atlasCameraFrame, type AtlasCameraFrame } from '../map/atlasCamera';
import { addAlpinePlaceLayers, alpinePlacesGeoJSON } from '../map/alpineOverlays';
import { chooseClearTerrainBearing } from '../map/terrainCamera';
import { initialAtlasPitch } from '../map/initialAtlasPitch';
import { observeMapRenderHealth, type MapRenderPhase } from '../map/mapRenderHealth';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type {IllustrativeSectorRegion} from '../lib/climbingSectorEnvelopes';
import type {ClimbingApproachLine} from '../lib/climbingApproachGeometry';
import type { AlpineWaterPoint } from '../lib/alpineWater';
import { potabilityLabel } from '../lib/alpineWater';
import { waterDisplayName, waterKindLabel } from '../lib/waterPresentation';
import { registerWaterMapIcons } from '../map/waterIcons';
import { WaterPointIcon } from './WaterPointIcon';

export interface NaturalMapPoint {
  slug:string;
  name:string;
  lat:number;
  lng:number;
  subtype:string;
  gradeReported?:string;
  sectorName?:string;
}
export interface NaturalSourceLine {
  slug:string;name:string;
  /** Original OpenStreetMap geometry, ordered [longitude,latitude] vertices. */
  coordinates:number[][];
}
const NO_NATURAL_LINES:NaturalSourceLine[]=[];
const NO_NATURAL_POINTS:NaturalMapPoint[]=[];
const NO_SECTOR_REGIONS:IllustrativeSectorRegion[]=[];
const NO_CLIMBING_APPROACHES:ClimbingApproachLine[]=[];
function approvedClimbingApproachesGeoJSON(lines:readonly ClimbingApproachLine[]){
  return {type:'FeatureCollection' as const,
    features:lines.map(line=>({type:'Feature' as const,
      properties:{slug:line.id,name:line.name,sourceUrl:line.sourceUrl,
        status:'source_reported_not_access_assured'},
      geometry:line.geometry,
    }))};
}
function sectorRegionsGeoJSON(regions:readonly IllustrativeSectorRegion[]){
  return {type:'FeatureCollection' as const,
    features:regions.map(r=>({type:'Feature' as const,
      properties:{slug:r.slug,name:r.name,color:r.color,illustrative:true},
      geometry:r.geometry}))};
}
function naturalSourceLinesGeoJSON(lines:readonly NaturalSourceLine[]){
  return {type:'FeatureCollection' as const,
    features:lines.filter(l=>l.coordinates.length>=2).map(l=>({
      type:'Feature' as const,
      properties:{slug:l.slug,name:l.name,sourceOnly:true},
      geometry:{type:'LineString' as const,coordinates:l.coordinates},
    }))};
}
function naturalPointsGeoJSON(points:readonly NaturalMapPoint[]) {
  return {
    type:'FeatureCollection' as const,
    features:points.map(p=>({
      type:'Feature' as const,
      properties:{slug:p.slug,name:p.name,subtype:p.subtype,gradeReported:p.gradeReported||'',sectorName:p.sectorName||''},
      geometry:{type:'Point' as const,coordinates:[p.lng,p.lat]},
    })),
  };
}


/** Verified lake geometry; never confuse water bodies with drinking-water POIs. */
export interface NaturalWaterPolygon {
  slug:string;
  name:string;
  subtype:'lake'|'reservoir'|'unspecified';
  quality?:'G0'|'G1'|'G2';
  sourceKey?:string;
  lat?:number;
  lng?:number;
  geometry:{type:'MultiPolygon';coordinates:number[][][][]};
}
const NO_NATURAL_POLYGONS:NaturalWaterPolygon[]=[];
function naturalWaterGeoJSON(features:readonly NaturalWaterPolygon[]){
  return {
    type:'FeatureCollection' as const,
    features:features.map(p=>({
      type:'Feature' as const,
      properties:{slug:p.slug,name:p.name,subtype:p.subtype,quality:p.quality||'G2',sourceKey:p.sourceKey||null},
      geometry:p.geometry,
    })),
  };
}

interface Props {
  places: AlpinePlace[];
  naturalPolygons?:NaturalWaterPolygon[];
  onNaturalPolygonSelect?:(place:NaturalWaterPolygon)=>void;
  selectedPolygonSlug?:string|null;
  /** Hover-only polygon highlight: never enters atlasCameraFrame and never changes zoom. */
  highlightedPolygonSlug?:string|null;
  naturalPoints?:NaturalMapPoint[];
  /** Other verified POIs in view. These never enter the selected camera bounds. */
  contextualPoints?:NaturalMapPoint[];
  /** Visual envelopes ONLY from independently verified route points; never real boundaries. */
  illustrativeRegions?:IllustrativeSectorRegion[];
  /** M4: separately reviewed original OSM access lines; NOT walking directions. */
  climbingApproaches?:ClimbingApproachLine[];
  /** G0 original OSM route lines. Do not treat a geometry as separate pitches. */
  naturalSourceLines?:NaturalSourceLine[];
  /** Optional source-line action; a line is NOT a validated trail or ferrata. */
  onNaturalSourceLineSelect?:(line:NaturalSourceLine)=>void;
  fitNaturalSourceLines?:boolean;
  /** Frame all given source POIs only for appropriate parent views; clicking a single
   * route must still center that selected route. False for other Atlas uses. */
  fitNaturalPoints?:boolean;
  /** Opt-in zoom for dense route node groups; standard atlas remains max 14. */
  maxFitNaturalZoom?:number;
  /** Opt-in closer camera for individual locations; shared atlas remains unchanged. */
  initialPointZoom?:number;
  /** Override only this map's initial base style; other Atlas maps keep user preference. */
  initialBasemap?:MountainBasemap;
  onHomeBasemapChange?:(mode:MountainBasemap)=>void;
  onHomeProjectionChange?:(perspective:boolean)=>void;
  controlledHomeBasemap?:MountainBasemap;
  homeAtmosphere?:HomeMapWeather|null;
  /** Explicit camera contract: index is always 2D, home/dossier can opt into DEM. */
  presentation?:'index'|'detail'|'home';
  pitch?:number;
  onWebglUnavailable?:()=>void;
  /** Home verified points show a preview on click; never link to an inferred dossier. */
  naturalPreviewHref?:(place:NaturalMapPoint)=>string|null;
  routePreviewHref?:(route:Route)=>string|null;
  onCameraSettled?:(center:{lat:number;lng:number})=>void;
  /** A list-hover interaction never manufactures a GPS position. */
  highlightedNaturalSlug?:string|null;
  /** Separate, non-clustered hover halo: changing rows must never move the camera. */
  highlightedPlaceSlug?:string|null;
  onNaturalSelect?:(place:NaturalMapPoint)=>void;
  /** Bidirectional list/marker focus; purely visual and never changes identity. */
  onNaturalHover?:(slug:string|null)=>void;
  /** Optional explicit editing-only geographic point picker (never changes G1 source). */
  onCoordinatePick?:(point:{lat:number;lng:number})=>void;
  kind: AlpinePlace['kind'];
  selected?: AlpinePlace | null;
  /** Punto geografico generico: per cime, falesie e future risorse senza anagrafica AlpinePlace. */
  selectedPoint?: {lat:number;lng:number;name:string;icon?:string} | null;
  routes?: Route[];
  /** Open a ferrata alignment close up and label the shared line toggle accordingly. */
  ferrataTrack?:boolean;
  height?: number | string;
  onSelect?: (place: AlpinePlace) => void;
  water?: AlpineWaterPoint[];
  selectedWaterSlug?:string|null;
  onWaterSelect?:(slug:string)=>void;
  caption?: string;
  hoverPoint?: [number,number] | null;
  onRouteHover?: (index:number|null)=>void;
}
const EMPTY_LINE = {type:'FeatureCollection' as const,features:[]};

function routeGeometry(routes: Route[], ferrataTrack=false):FeatureCollection<LineString|MultiLineString> {
  const valid=routes.filter(r=>r.coordinates.length>1).slice(0,22);
  if(ferrataTrack&&valid.length){
    const first=valid[0];
    return {type:'FeatureCollection',features:[{
      type:'Feature',properties:{slug:first.slug,name:first.name},
      geometry:{type:'MultiLineString',coordinates:valid.map(r=>r.coordinates.map(p=>[p[0],p[1]]))},
    }]};
  }
  return {
    type:'FeatureCollection' as const,
    features:valid.map(r=>({
      type:'Feature' as const,properties:{slug:r.slug,name:r.name},
      geometry:{type:'LineString' as const,coordinates:r.coordinates.map(p=>[p[0],p[1]])},
    })),
  };
}

/** Mappa riusabile per listati rifugi, paesi e singole pagine locali. */
const NO_ROUTES: Route[] = [];
const NO_WATER:AlpineWaterPoint[]=[];
function navigateToFrame(map:MapLibreMap,frame:AtlasCameraFrame,resetZoom=false){
  if(frame.type==='point'){
    // Clicking an individual route/sector must never zoom OUT from a user's
    // manually chosen scale. The explicit Reframe control can reset it.
    map.easeTo({center:frame.center,
      zoom:resetZoom?frame.zoom:Math.max(map.getZoom(),frame.zoom),duration:400});
  }else{
    map.fitBounds(frame.bounds,{padding:frame.padding,maxZoom:frame.maxZoom,duration:400});
  }
}
export function AlpineAtlasMap({places,kind,naturalPoints=NO_NATURAL_POINTS,contextualPoints=NO_NATURAL_POINTS,illustrativeRegions=NO_SECTOR_REGIONS,climbingApproaches=NO_CLIMBING_APPROACHES,naturalSourceLines=NO_NATURAL_LINES,onNaturalSourceLineSelect,fitNaturalSourceLines=false,fitNaturalPoints=false,maxFitNaturalZoom=14,initialPointZoom=13,onNaturalSelect,onNaturalHover,onCoordinatePick,naturalPolygons=NO_NATURAL_POLYGONS,onNaturalPolygonSelect,selectedPolygonSlug=null,highlightedPolygonSlug=null,selected=null,selectedPoint=null,routes=NO_ROUTES,ferrataTrack=false,height=380,water=NO_WATER,selectedWaterSlug=null,onWaterSelect,onSelect,caption,hoverPoint=null,onRouteHover,initialBasemap:requestedBasemap,controlledHomeBasemap,onHomeBasemapChange,onHomeProjectionChange,homeAtmosphere,pitch:requestedPitch,onCameraSettled,onWebglUnavailable,highlightedNaturalSlug=null,highlightedPlaceSlug=null,presentation='index',naturalPreviewHref,routePreviewHref}:Props) {
  const v1=typeof document!=='undefined'&&document.documentElement.classList.contains('cb-cimabecco-v1');
  const initialBasemap=requestedBasemap??(v1&&presentation==='index'?'topo':preferredBasemap());
  const initialProvider=preferredTileProvider();
  const pitch=presentation==='index' ? 0
    : requestedPitch??(presentation==='detail'?48:0);
  const [detail3d,setDetail3d]=useState(true);
  const [detailBasemap,setDetailBasemap]=useState(initialBasemap);
  const usesDetailOptions=presentation==='detail'&&pitch>0;
  const menuBasemap=controlledHomeBasemap??detailBasemap;
  const activePitch=presentation==='detail'&&!detail3d?0:pitch;
  const container=useRef<HTMLDivElement>(null);
  const mapRef=useRef<MapLibreMap | null>(null);
  const cameraSettledRef=useRef(onCameraSettled);
  const webglUnavailableRef=useRef(onWebglUnavailable);
  webglUnavailableRef.current=onWebglUnavailable;
  const homeIntroRef=useRef(false);
  cameraSettledRef.current=onCameraSettled;
  const previewHrefRef=useRef(naturalPreviewHref);
  previewHrefRef.current=naturalPreviewHref;
  const routePreviewHrefRef=useRef(routePreviewHref);
  routePreviewHrefRef.current=routePreviewHref;
  const orientationRef=useRef('');
  const onSelectRef=useRef(onSelect);
  onSelectRef.current=onSelect;
  const placesRef=useRef(places);
  placesRef.current=places;
  const internalLink = (href:string|null|undefined):string|null => {
    if(!href||!href.startsWith('/')||href.startsWith('//')||/[\\u0000-\\u001f]/.test(href))return null;
    return href;
  };
  const renderedPoints=useMemo(()=>[...naturalPoints,...contextualPoints],[naturalPoints,contextualPoints]);
  const naturalRef=useRef(renderedPoints);naturalRef.current=renderedPoints;
  const regionsRef=useRef(illustrativeRegions);regionsRef.current=illustrativeRegions;
  const climbingApproachesRef=useRef(climbingApproaches);
  climbingApproachesRef.current=climbingApproaches;
  const naturalSourceLinesRef=useRef(naturalSourceLines);
  naturalSourceLinesRef.current=naturalSourceLines;
  const naturalSourceSelectRef=useRef(onNaturalSourceLineSelect);
  naturalSourceSelectRef.current=onNaturalSourceLineSelect;
  const naturalSelectRef=useRef(onNaturalSelect);naturalSelectRef.current=onNaturalSelect;
  const naturalHoverRef=useRef(onNaturalHover);naturalHoverRef.current=onNaturalHover;
  const coordinatePickRef=useRef(onCoordinatePick);coordinatePickRef.current=onCoordinatePick;
  const waterPolygonsRef=useRef(naturalPolygons);waterPolygonsRef.current=naturalPolygons;
  const polygonSelectRef=useRef(onNaturalPolygonSelect);polygonSelectRef.current=onNaturalPolygonSelect;
  const routesRef=useRef(routes);
  routesRef.current=routes;
  const ferrataTrackRef=useRef(ferrataTrack);
  ferrataTrackRef.current=ferrataTrack;
  const onRouteHoverRef=useRef(onRouteHover);
  onRouteHoverRef.current=onRouteHover;
  const markerRef=useRef<Marker | null>(null);
  const popupRef=useRef<Popup | null>(null);
  const naturalPopupRef=useRef<Popup|null>(null);
  const naturalClickPopupRef=useRef<Popup|null>(null);
  const routeClickPopupRef=useRef<Popup|null>(null);
  const waterRef=useRef(water);waterRef.current=water;
  const onWaterSelectRef=useRef(onWaterSelect);onWaterSelectRef.current=onWaterSelect;
  const initialized=useRef(false);
  const [ready,setReady]=useState(false);
  const relatedPreview=useRelationPreview();
  const registerRelationMap=relatedPreview?.register;
  const previewSelection=relatedPreview?.selection;
  const previewWasShown=useRef(false);
  useEffect(()=>{if(ready&&registerRelationMap)return registerRelationMap();},[ready,registerRelationMap]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready||!registerRelationMap)return;
    function update(){
      if(!map!.getSource('cb-atlas-relation-preview')){
        map!.addSource('cb-atlas-relation-preview',{type:'geojson',data:EMPTY_LINE});
        map!.addLayer({id:'cb-atlas-relation-preview-outline',type:'line',source:'cb-atlas-relation-preview',paint:{'line-color':'#fff','line-width':6,'line-opacity':.95}});
        map!.addLayer({id:'cb-atlas-relation-preview-line',type:'line',source:'cb-atlas-relation-preview',paint:{'line-color':'#315d4a','line-width':3.5,'line-dasharray':[2,2]}});
      }
      (map!.getSource('cb-atlas-relation-preview') as GeoJSONSource).setData(routeGeometry(previewSelection?.tracks??[]));
    }
    if(map.getSource('cb-atlas-nearby-routes'))update();map.on('style.load',update);
    // Explicit user action only; the primary route and its camera key are untouched.
    if(previewSelection?.status==='ready'){
      previewWasShown.current=true;
      const points=previewSelection.tracks.flatMap(r=>r.coordinates);
      if(points.length){let west=180,east=-180,south=90,north=-90;for(const [x,y] of points){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);}
      const camera=map.cameraForBounds([[west,south],[east,north]],{padding:42,maxZoom:15});
      if(camera)map.easeTo({...camera,zoom:Math.max(map.getZoom(),camera.zoom??map.getZoom()),duration:window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:400});}
    }
    if(!previewSelection&&previewWasShown.current){previewWasShown.current=false;const primary=frameRef.current;if(primary)navigateToFrame(map,primary,true);}
    return()=>{map.off('style.load',update);};
  },[ready,registerRelationMap,previewSelection]);
  const atmosphereRef=useRef<HomeSatelliteAtmosphere|null>(null);
  const usesHomeOptions=presentation==='home'&&controlledHomeBasemap!==undefined;
  const [webglFailed,setWebglFailed]=useState(false);
  const [mapRenderPhase,setMapRenderPhase]=useState<MapRenderPhase>('loading');
  const [showTrails,setShowTrails]=useState(Boolean(selected || routes.length));
  // Route GPX polylines can contain thousands of nodes. Altitude hover updates
  // must not even recompute their bounds if the geographic data is unchanged.
  const frame=useMemo(()=>atlasCameraFrame({
    selected,selectedPoint,places,kind,naturalPoints,naturalSourceLines,
    naturalPolygons,selectedPolygonSlug,routes,fitNaturalSourceLines,
    fitNaturalPoints,maxFitNaturalZoom,initialPointZoom,routeMaxZoom:ferrataTrack?16:undefined,
  }),[selected,selectedPoint,places,kind,naturalPoints,naturalSourceLines,
    naturalPolygons,selectedPolygonSlug,routes,fitNaturalSourceLines,
    fitNaturalPoints,maxFitNaturalZoom,initialPointZoom,ferrataTrack]);
  const frameKey=frame?.key??'';
  const frameRef=useRef(frame);
  frameRef.current=frame;
  const target=selected??selectedPoint;
  const targetLat=target?.lat,targetLng=target?.lng,targetName=target?.name;
  const targetIcon=selectedPoint?(isAtlasIconName(selectedPoint.icon)?selectedPoint.icon:'map-pin'):
    kind==='rifugio'?'hut':kind==='bivacco'?'shelter':'map-pin';
  useEffect(()=>{if(routes.length && !places.length) setShowTrails(true);},[routes.length,places.length]);
  // GPX is loaded asynchronously; this only resets visibility on entry into track mode.
  useEffect(()=>{if(ferrataTrack)setShowTrails(true);},[ferrataTrack]);
  const [showWater,setShowWater]=useState(true);

  useEffect(()=>{
    if(!container.current||mapRef.current)return;
    const rasterFallback=()=>{setWebglFailed(true);webglUnavailableRef.current?.();};
    let hoverFrame=0;
    let mapOwnsRouteHover=false;
    let compactCreditsObserver:MutationObserver|undefined;
    let lastNaturalHoverSlug:string|null=null;
    let map:MapLibreMap;
    try {
      map=new MapLibreMap({
        container:container.current,style:v1?MAP_LIGHT_STYLE_URL:MAP_STYLE_URL,
        center:selected?[selected.lng,selected.lat]:selectedPoint?[selectedPoint.lng,selectedPoint.lat]:[12.05,46.62],
        zoom:selected||selectedPoint?initialPointZoom:8.6,minZoom:4,attributionControl:{compact:true},
        // V1 home: start oblique, then make one gentle DEM-backed movement.
        // Classic and prefers-reduced-motion render their final pose directly.
        pitch:initialAtlasPitch(activePitch,presentation,v1,
          window.matchMedia('(prefers-reduced-motion: reduce)').matches),
        bearing:0,
      });
    } catch (error) {
      // MapLibre throws on unavailable WebGL. The fallback below uses raster
      // OpenStreetMap (iframe), without a second map library or fake geometry.
      console.warn('[atlas] WebGL unavailable, using raster fallback',error);
      rasterFallback();
      return;
    }
    mapRef.current=map;
    const stopRenderHealth=observeMapRenderHealth(map,setMapRenderPhase);
    map.on('error',event=>{
      const reason=String(event.error||'');
      if(/GPUInitializationError|WebGL/i.test(reason))rasterFallback();
    });
    map.addControl(new NavigationControl({showCompass:v1&&presentation!=='index'}),'bottom-right');
    if(v1&&presentation==='index'){
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
    }
    map.on('moveend',event=>{
      if((event as unknown as {terrainReanchor?:boolean}).terrainReanchor)return;
      const center=map.getCenter();cameraSettledRef.current?.({lat:center.lat,lng:center.lng});
    });
    map.on('click',(event)=>{
      // Only the active editor provides this callback. Regular maps never edit GPS.
      coordinatePickRef.current?.({lat:event.lngLat.lat,lng:event.lngLat.lng});
    });
    map.on('load',()=>{
      if(mapRef.current!==map)return;
      installMountainBasemap(map,initialBasemap,initialProvider);
      // Keep native MapLibre attribution fully available without covering the
      // weather and editorial card on the narrow home map. Only set the
      // initial state; after this the visible info control is user-controlled.
      if(presentation==='home'&&window.matchMedia('(max-width: 700px)').matches){
        const collapseInitialCredits=()=>{
          const toggle=map.getContainer().querySelector<HTMLElement>(
            '.maplibregl-ctrl-attrib.maplibregl-compact-show > summary',
          );
          if(!toggle)return false;
          compactCreditsObserver?.disconnect();
          toggle.click();
          return true;
        };
        const credits=map.getContainer().querySelector('.maplibregl-ctrl-attrib');
        if(credits&&!collapseInitialCredits()){
          compactCreditsObserver=new MutationObserver(collapseInitialCredits);
          compactCreditsObserver.observe(credits,{attributes:true,attributeFilter:['class']});
        }
      }
      // Read-only QA metadata: whether real Terrain v2 contour source exists.
      // Presence is NOT proof that the remote tiles were downloaded successfully.
      if(v1){
        map.getContainer().dataset.cbv1Contours=
          map.getLayer('cbv1-contours')?'installed':'unavailable';
        map.getContainer().dataset.cbv1MapboxPublicToken=hasMapboxTiles?'configured':'missing';
      }
      // Before all editorial layers: terrain raster underneath, route, points
      // and geographic labels above, no extra canvas and no pointer overlay.
      if(usesHomeOptions){
        atmosphereRef.current=new HomeSatelliteAtmosphere();
        map.addLayer(atmosphereRef.current);
      }
      addAlpinePlaceLayers(map,places,{kind,onSelect:(place)=>onSelectRef.current?.(place),getPlace:(slug)=>placesRef.current.find(p=>p.slug===slug)});
      // V1 only: separate unclustered halo; the classic map has no extra layers.
      // Hover on rows never calls fitBounds/easeTo or reinitializes MapLibre.
      if(v1){
        map.addSource('cbv1-alpine-hover',{type:'geojson',data:{
          type:'FeatureCollection',features:[],
        }});
        map.addLayer({id:'cbv1-alpine-hover-halo',type:'circle',source:'cbv1-alpine-hover',
          paint:{'circle-radius':19,'circle-color':'#eb2877','circle-opacity':0.26,
            'circle-stroke-color':'#173e30','circle-stroke-width':2.8}});
      }

      // Same MapLibre source: G2 canonical lake boundaries and strictly
      // map-only G0 agency evidence, visually separated. Not a crosswalk.
      map.addSource('cb-atlas-natural-lakes',{type:'geojson',
        data:naturalWaterGeoJSON(waterPolygonsRef.current)});
      map.addLayer({id:'cb-atlas-natural-lakes-fill',type:'fill',
        source:'cb-atlas-natural-lakes',
        paint:{'fill-color':['match',['get','quality'],
            'G0','#aac7d1','G1','#82c8bd','#57abb7'],
          'fill-opacity':['match',['get','quality'],'G0',0.2,'G1',0.34,0.5]}});
      map.addLayer({id:'cb-atlas-natural-lakes-outline',type:'line',
        source:'cb-atlas-natural-lakes',
        paint:{'line-color':['match',['get','quality'],
            'G0','#689bab','G1','#25816c','#154c5a'],
          'line-width':['match',['get','quality'],'G0',1.2,'G1',1.8,2.5],
          'line-opacity':['match',['get','quality'],'G0',0.65,'G1',0.8,0.9]}});
      map.addLayer({id:'cb-atlas-natural-lakes-focused',type:'line',
        source:'cb-atlas-natural-lakes',
        filter:['==',['get','slug'],''],
        paint:{'line-color':'#ef2473','line-width':3.5,'line-opacity':0.95}});
      map.on('click','cb-atlas-natural-lakes-fill',(event)=>{
        const slug=event.features?.[0]?.properties?.slug;
        if(typeof slug!=='string')return;
        const lake=waterPolygonsRef.current.find(item=>item.slug===slug);
        if(!lake)return;
        if(polygonSelectRef.current)polygonSelectRef.current(lake);
        else if(lake.quality!=='G0')window.location.assign(import.meta.env.BASE_URL+'laghi/'+encodeURIComponent(slug)+'/');
      });
      map.on('mouseenter','cb-atlas-natural-lakes-fill',()=>{map.getCanvas().style.cursor='pointer';});
      map.on('mouseleave','cb-atlas-natural-lakes-fill',()=>{map.getCanvas().style.cursor='';});
      // Real OSM climbing geometry, never a synthesized route from place pins.
      // Independent source/layers: no effect on verified trails, lakes or maps.
      map.addSource('cb-atlas-original-climbing-lines',{type:'geojson',
        data:naturalSourceLinesGeoJSON(naturalSourceLinesRef.current)});
      map.addLayer({id:'cb-atlas-original-climbing-line-casing',type:'line',
        source:'cb-atlas-original-climbing-lines',
        paint:{'line-color':'#fff9e9','line-width':6,'line-opacity':0.85}});
      map.addLayer({id:'cb-atlas-original-climbing-lines',type:'line',
        source:'cb-atlas-original-climbing-lines',
        paint:{'line-color':'#c6602b','line-width':3.2,'line-opacity':0.92,
          'line-dasharray':[3,1.5]}});
      map.on('click','cb-atlas-original-climbing-lines',event=>{
        const slug=event.features?.[0]?.properties?.slug;
        if(typeof slug!=='string')return;
        const item=naturalRef.current.find(p=>p.slug===slug);
        if(item)naturalSelectRef.current?.(item);
        else {
          const line=naturalSourceLinesRef.current.find(source=>source.slug===slug);
          if(line)naturalSourceSelectRef.current?.(line);
        }
      });
      map.on('mouseenter','cb-atlas-original-climbing-lines',()=>{
        map.getCanvas().style.cursor='pointer';
      });
      map.on('mouseleave','cb-atlas-original-climbing-lines',()=>{
        map.getCanvas().style.cursor='';
      });
      // M4: original, independently reviewed climbing-access ways only.
      // No source line may be computed from a route node or parent crag pin.
      map.addSource('cb-climbing-approved-approaches',{type:'geojson',
        data:approvedClimbingApproachesGeoJSON(climbingApproachesRef.current)});
      map.addLayer({id:'cb-climbing-approved-approaches-line',type:'line',
        source:'cb-climbing-approved-approaches',
        paint:{'line-color':'#159ca5','line-width':3.5,
          'line-opacity':0.92,'line-dasharray':[2,2]}});
      map.on('click','cb-climbing-approved-approaches-line',event=>{
        const slug=event.features?.[0]?.properties?.slug;
        if(typeof slug!=='string')return;
        const line=climbingApproachesRef.current.find(l=>l.id===slug);
        if(!line)return;
        const node=document.createElement('div');
        const title=document.createElement('strong');title.textContent=line.name;
        const link=document.createElement('a');
        link.href=line.sourceUrl;link.rel='noopener noreferrer';
        link.target='_blank';link.textContent='Verifica la fonte OSM';
        node.append(title,link);
        new Popup({closeButton:true,maxWidth:'270px'})
          .setLngLat(event.lngLat).setDOMContent(node).addTo(map);
      });
      // Decorative zones are NOT measured sectors and never generated from a single site pin.
      map.addSource('cb-climbing-illustrative-zones',{type:'geojson',
        data:sectorRegionsGeoJSON(regionsRef.current)});
      map.addLayer({id:'cb-climbing-illustrative-zones-fill',type:'fill',
        source:'cb-climbing-illustrative-zones',
        paint:{'fill-color':['get','color'],'fill-opacity':0.2}});
      map.addLayer({id:'cb-climbing-illustrative-zones-line',type:'line',
        source:'cb-climbing-illustrative-zones',
        paint:{'line-color':['get','color'],'line-width':2.5,'line-opacity':0.92}});
      // A generic POI overlay in the SAME map engine, not a parallel map.
      // Nature points remain distinct from source-only water and refuges.
      map.addSource('cb-atlas-natural',{type:'geojson',
        data:naturalPointsGeoJSON(naturalRef.current),
        cluster:true,clusterRadius:40,clusterMaxZoom:11});
      map.addLayer({id:'cb-atlas-natural-clusters',type:'circle',source:'cb-atlas-natural',
        filter:['has','point_count'],paint:{'circle-radius':20,
          'circle-color':'#173f30','circle-stroke-color':'#e4ffbe','circle-stroke-width':3}});
      map.addLayer({id:'cb-atlas-natural-count',type:'symbol',source:'cb-atlas-natural',
        filter:['has','point_count'],
        layout:{'text-field':['get','point_count_abbreviated'],'text-size':12,
          'text-font':['Noto Sans Bold']},
        paint:{'text-color':'#ffffff'}});
      map.addLayer({id:'cb-atlas-natural-pins',type:'circle',source:'cb-atlas-natural',
        filter:['!',['has','point_count']],
        paint:{'circle-radius':['interpolate',['linear'],['zoom'],7,7,13,11],
          // Exact source roles: route points have a different pictogram colour
          // from their crag/area parent; all other Atlas types keep prior styling.
          'circle-color':['match',['get','subtype'],
            'route','#f4b885','crag','#d8f28b','draft','#f2b65c',
            'refuge','#ffdd8a','village','#d4e5e0','area','#a8e1d0','#e4ffbe'],
          'circle-stroke-color':['match',['get','subtype'],
            'route','#69422d','crag','#173f30','draft','#994a14',
            'refuge','#805e17','village','#315548','area','#2a6661','#173f30'],
          'circle-stroke-width':2.5}});
      map.addLayer({id:'cb-atlas-natural-focused',type:'circle',source:'cb-atlas-natural',
        filter:['==',['get','slug'],''],paint:{'circle-radius':19,'circle-color':'#f6cd59',
          'circle-opacity':0.28,'circle-stroke-color':'#fff','circle-stroke-width':3}});
      map.addLayer({id:'cb-atlas-natural-label',type:'symbol',source:'cb-atlas-natural',
        filter:['!',['has','point_count']],minzoom:11,
        layout:{'text-field':['get','name'],'text-font':['Noto Sans Bold'],
          'text-size':11,'text-variable-anchor':['top','bottom'],
          'text-radial-offset':1.2,'text-optional':true},
        paint:{'text-color':'#173f30','text-halo-color':'#fff','text-halo-width':2}});
      map.on('click','cb-atlas-natural-clusters',(event)=>{
        const id=event.features?.[0]?.properties?.cluster_id;
        if(typeof id!=='number')return;
        void (map.getSource('cb-atlas-natural') as GeoJSONSource)
          .getClusterExpansionZoom(id)
          .then(zoom=>map.easeTo({center:event.lngLat,zoom,duration:420}));
      });
      map.on('click','cb-atlas-natural-pins',(event)=>{
        const slug=event.features?.[0]?.properties?.slug;
        if(typeof slug!=='string')return;
        const item=naturalRef.current.find(p=>p.slug===slug);
        if(!item)return;
        const preview=internalLink(previewHrefRef.current?.(item));
        if(preview){
          naturalClickPopupRef.current?.remove();
          naturalPopupRef.current?.remove();naturalPopupRef.current=null;
          const root=document.createElement('div');
          root.className='cbv1-map-preview';
          const category=document.createElement('small');category.textContent=item.subtype.toLocaleUpperCase('it-IT');
          const name=document.createElement('strong');name.textContent=item.name;
          const details=document.createElement('p');
          details.textContent=[item.gradeReported,item.sectorName].filter(Boolean).join(' · ');
          const link=document.createElement('a');link.href=preview;link.textContent='Apri scheda documentata ';link.append(createAtlasIcon('arrow-up-right',14));
          root.append(category,name);
          if(details.textContent)root.append(details);
          root.append(link);
          naturalClickPopupRef.current=new Popup({closeButton:true,closeOnClick:false,offset:16,maxWidth:'295px'})
            .setLngLat([item.lng,item.lat]).setDOMContent(root).addTo(map);
        }else if(naturalSelectRef.current)naturalSelectRef.current(item);
        else window.location.assign(import.meta.env.BASE_URL+'passi/'+encodeURIComponent(slug)+'/');
      });
      map.on('mousemove','cb-atlas-natural-pins',(event)=>{
        const f=event.features?.[0];
        if(f?.geometry.type!=='Point')return;
        const hoveredSlug=f.properties?.slug;
        if(typeof hoveredSlug!=='string'||hoveredSlug===lastNaturalHoverSlug)return;
        lastNaturalHoverSlug=hoveredSlug;
        naturalHoverRef.current?.(hoveredSlug);
        const grade=String(f.properties?.gradeReported||'');
        const sector=String(f.properties?.sectorName||'');
        // Site-only pins need a hover label too: the matching card can be paginated.
        naturalPopupRef.current?.remove();
        const node=document.createElement('div');
        const strong=document.createElement('strong');strong.textContent=String(f.properties?.name||'Via');node.append(strong);
        const small=document.createElement('small');small.style.display='block';
        small.textContent=[grade,sector].filter(Boolean).join(' · ');node.append(small);
        naturalPopupRef.current=new Popup({closeButton:false,offset:17,maxWidth:'240px'})
          .setLngLat(f.geometry.coordinates as [number,number]).setDOMContent(node).addTo(map);
      });
      map.on('mouseleave','cb-atlas-natural-pins',()=>{
        naturalPopupRef.current?.remove();naturalPopupRef.current=null;
        if(lastNaturalHoverSlug!==null){
          lastNaturalHoverSlug=null;
          naturalHoverRef.current?.(null);
        }
      });
      for(const layer of ['cb-atlas-natural-pins','cb-atlas-natural-label']){
        map.on('mouseenter',layer,()=>{map.getCanvas().style.cursor='pointer';});
        map.on('mouseleave',layer,()=>{map.getCanvas().style.cursor='';});
      }
      map.addSource('cb-atlas-nearby-routes',{type:'geojson',data:EMPTY_LINE});
      map.addLayer({id:'cb-atlas-nearby-route-outline',type:'line',source:'cb-atlas-nearby-routes',
        paint:{'line-color':'#fff','line-width':6,'line-opacity':presentation==='home'?1:.92}});
      map.addLayer({id:'cb-atlas-nearby-route-line',type:'line',source:'cb-atlas-nearby-routes',
        paint:{'line-color':'#f71970','line-width':3.2,'line-opacity':presentation==='home'?1:.9}});
      // Click on a documented original GPX opens a factual preview only when
      // its identifier has an independently linked canonical dossier URL.
      map.on('click','cb-atlas-nearby-route-line',event=>{
        const slug=event.features?.[0]?.properties?.slug;
        if(typeof slug!=='string')return;
        const route=routesRef.current.find(item=>item.slug===slug);
        const preview=route?internalLink(routePreviewHrefRef.current?.(route)):null;
        if(!route||!preview)return;
        routeClickPopupRef.current?.remove();
        const root=document.createElement('div');root.className='cbv1-map-preview';
        const kind=document.createElement('small');kind.textContent='PERCORSO DOCUMENTATO';
        const title=document.createElement('strong');title.textContent=route.name;
        const metrics=document.createElement('p');
        metrics.textContent=(route.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:1})+
          ' km · +'+Math.round(route.gainM).toLocaleString('it-IT')+' m';
        const link=document.createElement('a');link.href=preview;link.textContent='Apri il percorso ';link.append(createAtlasIcon('arrow-up-right',14));
        root.append(kind,title,metrics,link);
        routeClickPopupRef.current=new Popup({closeButton:true,closeOnClick:false,maxWidth:'295px'})
          .setLngLat(event.lngLat).setDOMContent(root).addTo(map);
      });
      map.on('mouseenter','cb-atlas-nearby-route-line',()=>{
        if(routePreviewHrefRef.current)map.getCanvas().style.cursor='pointer';
      });
      map.on('mouseleave','cb-atlas-nearby-route-line',()=>{map.getCanvas().style.cursor='';});
      registerWaterMapIcons(map);
      map.addSource('cb-atlas-water',{type:'geojson',data:EMPTY_LINE});
      map.addLayer({id:'cb-atlas-water-focus',type:'circle',source:'cb-atlas-water',minzoom:8,
        filter:['==',['get','slug'],''],
        paint:{'circle-radius':21,'circle-color':'#fff','circle-opacity':0.45,
          'circle-stroke-color':'#b00053','circle-stroke-width':3}});
      map.addLayer({id:'cb-atlas-water-points',type:'symbol',source:'cb-atlas-water',minzoom:8,
        layout:{'icon-image':['concat','cb-water-',['get','kind']],
          'icon-size':1,'icon-allow-overlap':true,'text-field':['to-string',['get','index']],
          'text-font':['Noto Sans Bold'],'text-size':11,'text-offset':[0,1.55],
          'text-allow-overlap':true,'text-optional':true},
        paint:{'text-color':'#173f35','text-halo-color':'#fff','text-halo-width':2}});
      addRouteHoverLayer(map);
      map.on('mousemove',event=>{
        if(!onRouteHoverRef.current)return;
        mapOwnsRouteHover=true;
        cancelAnimationFrame(hoverFrame);
        hoverFrame=requestAnimationFrame(()=>{
          if(!mapOwnsRouteHover)return;
          const route=routesRef.current.length===1?routesRef.current[0]:null;
          if(!route?.coordinates.length){onRouteHoverRef.current?.(null);return;}
          const hit=map.queryRenderedFeatures(
            [[event.point.x-7,event.point.y-7],[event.point.x+7,event.point.y+7]],
            {layers:['cb-atlas-nearby-route-line']},
          );
          onRouteHoverRef.current?.(hit.length
            ? nearestRoutePointIndex(route.coordinates,event.lngLat.lng,event.lngLat.lat)
            : null);
        });
      });
      map.on('mouseout',()=>{
        // Do not let a queued map mousemove overwrite the chart's next hover.
        cancelAnimationFrame(hoverFrame);
        if(mapOwnsRouteHover)onRouteHoverRef.current?.(null);
        mapOwnsRouteHover=false;
      });
      map.on('click','cb-atlas-water-points',(event)=>{
        const point=event.features?.[0];
        if(!point||point.geometry.type!=='Point')return;
        const coordinates=point.geometry.coordinates as [number,number];
        const slug=String(point.properties?.slug||'');
        const item=waterRef.current.find(p=>p.slug===slug);
        if(!item)return;
        onWaterSelectRef.current?.(slug);
        openWaterPopup(map,item,Number(point.properties?.index)||undefined,coordinates);
      });
      map.on('mouseenter','cb-atlas-water-points',()=>{map.getCanvas().style.cursor='pointer';});
      map.on('mouseleave','cb-atlas-water-points',()=>{map.getCanvas().style.cursor='';});
      initialized.current=true;
      setReady(true);
      sync();
    });
    function openWaterPopup(target:MapLibreMap,point:AlpineWaterPoint,index?:number,coords?:[number,number]){
      popupRef.current?.remove();
      const node=document.createElement('div');
      node.className='cb-water-map-popover';
      const heading=document.createElement('strong');
      heading.textContent=waterDisplayName(point,index);
      const type=document.createElement('span');
      type.textContent=waterKindLabel(point.kind);
      const status=document.createElement('small');
      status.textContent=potabilityLabel(point.potable)+(point.seasonal?' · stagionale':'');
      node.append(heading,type,status);
      if(point.osmUrl?.startsWith('https://www.openstreetmap.org/')){
        const link=document.createElement('a');
        link.href=point.osmUrl;link.target='_blank';link.rel='noopener noreferrer';
        link.textContent='Verifica la scheda OpenStreetMap ';link.append(createAtlasIcon('arrow-up-right',14));
        node.append(link);
      }
      popupRef.current=new Popup({closeButton:true,maxWidth:'280px'})
        .setLngLat(coords||[point.lng,point.lat]).setDOMContent(node).addTo(target);
    }
    function sync(){
      if(!initialized.current||mapRef.current!==map)return;
      (map.getSource('cb-atlas-natural-lakes') as GeoJSONSource).setData(naturalWaterGeoJSON(waterPolygonsRef.current));
      (map.getSource('cb-atlas-natural') as GeoJSONSource).setData(naturalPointsGeoJSON(naturalRef.current));
      (map.getSource('cb-climbing-illustrative-zones') as GeoJSONSource)
        .setData(sectorRegionsGeoJSON(regionsRef.current));
      (map.getSource('cb-climbing-approved-approaches') as GeoJSONSource)
        .setData(approvedClimbingApproachesGeoJSON(climbingApproachesRef.current));
      (map.getSource('cb-atlas-original-climbing-lines') as GeoJSONSource)
        .setData(naturalSourceLinesGeoJSON(naturalSourceLinesRef.current));
      (map.getSource('cb-atlas-nearby-routes') as GeoJSONSource).setData(routeGeometry(routesRef.current,ferrataTrackRef.current));
      (map.getSource('cb-atlas-water') as GeoJSONSource).setData({
        type:'FeatureCollection',features:water.map((p,index)=>({
          type:'Feature' as const,properties:{potable:p.potable,name:p.name,kind:p.kind,slug:p.slug,index:index+1,osmUrl:p.osmUrl},
          geometry:{type:'Point' as const,coordinates:[p.lng,p.lat]},
        })),
      });
    }
    const observer=new ResizeObserver(()=>map.resize());
    if(container.current)observer.observe(container.current);
    return ()=>{compactCreditsObserver?.disconnect();stopRenderHealth();cancelAnimationFrame(hoverFrame);observer.disconnect();initialized.current=false;markerRef.current?.remove();markerRef.current=null;popupRef.current?.remove();popupRef.current=null;naturalPopupRef.current?.remove();naturalPopupRef.current=null;naturalClickPopupRef.current?.remove();naturalClickPopupRef.current=null;routeClickPopupRef.current?.remove();routeClickPopupRef.current=null;map.remove();mapRef.current=null;};
    // Map init is deliberate: props are updated by separate effects, never re-create the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    setRouteHover(map,hoverPoint);
  },[hoverPoint,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    (map.getSource('cb-climbing-illustrative-zones') as GeoJSONSource | undefined)
      ?.setData(sectorRegionsGeoJSON(illustrativeRegions));
  },[illustrativeRegions,ready]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    (map.getSource('cb-climbing-approved-approaches') as GeoJSONSource | undefined)
      ?.setData(approvedClimbingApproachesGeoJSON(climbingApproaches));
  },[climbingApproaches,ready]);

  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready)return;
    const source=map.getSource('cbv1-alpine-hover') as GeoJSONSource | undefined;
    if(!source)return;
    const place=highlightedPlaceSlug
      ? places.find(p=>p.kind===kind&&p.slug===highlightedPlaceSlug)
      : undefined;
    source.setData({type:'FeatureCollection',features:place
      ? [{type:'Feature',properties:{slug:place.slug},
          geometry:{type:'Point',coordinates:[place.lng,place.lat]}}]
      : []});
  },[highlightedPlaceSlug,places,kind,ready]);

  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready||!map.getLayer('cb-atlas-natural-focused'))return;
    map.setFilter('cb-atlas-natural-focused',['==',['get','slug'],highlightedNaturalSlug||'']);
  },[highlightedNaturalSlug,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!initialized.current)return;
    (map.getSource('cb-atlas-natural') as GeoJSONSource | undefined)
      ?.setData(naturalPointsGeoJSON(renderedPoints));
  },[renderedPoints,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!initialized.current)return;
    (map.getSource('cb-atlas-original-climbing-lines') as GeoJSONSource | undefined)
      ?.setData(naturalSourceLinesGeoJSON(naturalSourceLines));
  },[naturalSourceLines,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!initialized.current)return;
    (map.getSource('cb-atlas-natural-lakes') as GeoJSONSource | undefined)
      ?.setData(naturalWaterGeoJSON(naturalPolygons));
  },[naturalPolygons,ready]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    map.setFilter('cb-atlas-natural-lakes-focused',
      ['==',['get','slug'],highlightedPolygonSlug||selectedPolygonSlug||'']);
    // Hover never enters the semantic camera key or calls fitBounds/easeTo.
    // An explicit selectedPolygonSlug may still reframe intentionally.
  },[selectedPolygonSlug,highlightedPolygonSlug,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!initialized.current)return;
    const source=map.getSource('cb-atlas-places') as GeoJSONSource | undefined;
    source?.setData(alpinePlacesGeoJSON(places.filter(p=>p.kind===kind)));
  },[places,kind,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!initialized.current)return;
    (map.getSource('cb-atlas-nearby-routes') as GeoJSONSource | undefined)?.setData(routeGeometry(routes,ferrataTrack));
  },[routes,ferrataTrack,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!initialized.current)return;
    (map.getSource('cb-atlas-water') as GeoJSONSource | undefined)?.setData({
      type:'FeatureCollection',features:water.map((p,index)=>({
        type:'Feature' as const,properties:{potable:p.potable,name:p.name,kind:p.kind,slug:p.slug,index:index+1,osmUrl:p.osmUrl},
        geometry:{type:'Point' as const,coordinates:[p.lng,p.lat]},
      })),
    });
  },[water,ready]);

  // Updating the selected pin is visual: unchanged geographic focus must not
  // reconstruct the marker or recenter the user's hand-controlled camera.
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    if(targetLat===undefined||targetLng===undefined||!Number.isFinite(targetLat)||
        !Number.isFinite(targetLng)){
      markerRef.current?.remove();markerRef.current=null;return;
    }
    const coords:[number,number]=[targetLng,targetLat];
    if(!markerRef.current){
      const pin=document.createElement('span');
      pin.className='cb-atlas-selected-pin';
      markerRef.current=new Marker({element:pin,anchor:'bottom',
        ...(v1&&presentation==='detail'?{opacityWhenCovered:0.94}:{})})
        .setLngLat(coords).addTo(map);
    }else{
      markerRef.current.setLngLat(coords);
    }
    const pin=markerRef.current.getElement();
    pin.setAttribute('aria-label',targetName||'Punto selezionato');
    pin.replaceChildren(createAtlasIcon(targetIcon,19));
  },[targetLat,targetLng,targetName,targetIcon,ready]);

  // A semantic, value-based key, not prop/array identity. In particular:
  // route elevation hover, sector focus and user editing leave zoom untouched.
  useEffect(()=>{
    const map=mapRef.current;
    const targetFrame=frameRef.current;
    if(!map||!ready||!targetFrame)return;
    navigateToFrame(map,targetFrame);
  },[frameKey,ready]);

  const selectedWaterPoint=water.find(p=>p.slug===selectedWaterSlug);
  const selectedWaterLat=selectedWaterPoint?.lat;
  const selectedWaterLng=selectedWaterPoint?.lng;
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    map.setFilter('cb-atlas-water-focus',['==',['get','slug'],selectedWaterSlug||'']);
    const item=waterRef.current.find(p=>p.slug===selectedWaterSlug);
    if(!item)return;
    const index=water.findIndex(p=>p.slug===selectedWaterSlug)+1;
    map.easeTo({center:[item.lng,item.lat],zoom:Math.max(map.getZoom(),14),duration:400});
    popupRef.current?.remove();
    const node=document.createElement('div');
    node.className='cb-water-map-popover';
    const heading=document.createElement('strong');
    heading.textContent=waterDisplayName(item,index);
    const detail=document.createElement('small');
    detail.textContent=waterKindLabel(item.kind)+' · '+potabilityLabel(item.potable)+(item.seasonal?' · stagionale':'');
    node.append(heading,detail);
    popupRef.current=new Popup({closeButton:true,maxWidth:'280px'})
      .setLngLat([item.lng,item.lat]).setDOMContent(node).addTo(map);
  },[selectedWaterSlug,selectedWaterLat,selectedWaterLng,ready]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    for(const id of ['cb-atlas-nearby-route-outline','cb-atlas-nearby-route-line']){
      if(map.getLayer(id))map.setLayoutProperty(id,'visibility',showTrails?'visible':'none');
    }
  },[ready,showTrails]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready)return;
    for(const id of ['cb-atlas-water-points','cb-atlas-water-focus'])
      if(map.getLayer(id))map.setLayoutProperty(id,'visibility',showWater?'visible':'none');
  },[ready,showWater]);

  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready||webglFailed||usesHomeOptions||usesDetailOptions)return;
    const control=new MountainBasemapControl(initialBasemap,initialProvider);
    map.addControl(control,'top-right');
    return()=>{if(map.hasControl(control))map.removeControl(control);};
  },[initialBasemap,initialProvider,ready,usesDetailOptions,usesHomeOptions,webglFailed]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready||webglFailed||(!usesHomeOptions&&!usesDetailOptions))return;
    const update=()=>{
      setMountainBasemap(map,menuBasemap,initialProvider);
    };
    update();
    map.on('style.load',update);
    return()=>{map.off('style.load',update);};
  },[menuBasemap,initialProvider,ready,usesDetailOptions,usesHomeOptions,webglFailed]);
  useEffect(()=>{
    if(ready&&usesHomeOptions)atmosphereRef.current?.setObservation(homeAtmosphere??null,
      !webglFailed&&activePitch>0&&controlledHomeBasemap!=='topo');
  },[activePitch,controlledHomeBasemap,homeAtmosphere,ready,usesHomeOptions,webglFailed]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!ready||webglFailed)return;
    const applyTerrain=()=>{
      // Keep late DEM tile arrivals and end-of-pan snapping out of the
      // native automatic ground clamp. The measured target is re-anchored
      // gradually after interaction, through MapLibre's collision-aware API.
      map.setCenterClampedToGround(activePitch===0);
      setMountainTerrain(map,activePitch>0);
      if(v1)map.getContainer().dataset.cbv1Terrain=
        activePitch>0&&Boolean(map.getTerrain())?'enabled':'off';
    };
    applyTerrain();
    // Basemap layer controls do not replace the style. Keep DEM safe if a
    // renderer/style reload does occur independently.
    map.on('style.load',applyTerrain);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let anchorFrame=0,previousAnchorTime=0,gestureHeld=false;
    const canvas=map.getCanvasContainer();
    const cancelAnchor=()=>{
      if(anchorFrame){window.cancelAnimationFrame(anchorFrame);anchorFrame=0;}
      previousAnchorTime=0;
    };
    const reanchor=(now:number)=>{
      anchorFrame=0;
      if(gestureHeld||map.isMoving()||!map.getTerrain())return;
      const desired=map.queryTerrainElevation(map.getCenter());
      // MapLibre reports zero-until-loaded for the alpine DEM. Do not
      // interpret that as a sea-level change at our mountain camera.
      if(desired===null||!Number.isFinite(desired)||desired<=0)return;
      const current=map.getCenterElevation(),delta=desired-current;
      if(Math.abs(delta)<.5)return;
      const dt=previousAnchorTime?Math.min(50,now-previousAnchorTime):16;
      previousAnchorTime=now;
      const maxStep=Math.max(1,1.6*dt);
      const step=Math.sign(delta)*Math.min(Math.abs(delta),maxStep,Math.max(1,Math.abs(delta)*dt/200));
      map.setCenterElevation(reduced?desired:current+step,{terrainReanchor:true});
      if(!reduced&&Math.abs(delta-step)>.5)anchorFrame=window.requestAnimationFrame(reanchor);
    };
    const queueAnchor=(event?:unknown)=>{
      if((event as {terrainReanchor?:boolean}|undefined)?.terrainReanchor)return;
      if(gestureHeld||anchorFrame||map.isMoving()||!map.getTerrain())return;
      previousAnchorTime=0;
      anchorFrame=window.requestAnimationFrame(reanchor);
    };
    const startGesture=()=>{gestureHeld=true;cancelAnchor();};
    const endGesture=()=>{gestureHeld=false;queueAnchor();};
    if(activePitch>0){
      map.on('sourcedata',queueAnchor);
      map.on('moveend',queueAnchor);
      canvas.addEventListener('pointerdown',startGesture);
      window.addEventListener('pointerup',endGesture);
      window.addEventListener('pointercancel',endGesture);
      queueAnchor();
    }
    const ease=(bearing:number,duration:number,freezeElevation=false)=>map.easeTo({
      pitch:activePitch,bearing,duration,freezeElevation,easing:t=>t*t*(3-2*t),
    });
    let disposeIntro=()=>{};
    if(v1&&presentation==='home'&&activePitch>0&&!reduced&&!homeIntroRef.current){
      homeIntroRef.current=true;
      let pending=true,moving=false;
      const begin=()=>{
        if(!pending||!frameRef.current||map.isMoving()||!map.getTerrain())return;
        // An installed source can still return a zero placeholder while its
        // tiles arrive (or fail). The editorial territories are alpine.
        const elevation=map.queryTerrainElevation(map.getCenter());
        if(elevation===null||elevation<=0||Math.abs(map.getCenterElevation()-elevation)>3)return;
        pending=false;
        moving=true;
        map.once('moveend',onEnd);
        ease(map.getBearing()+16,6200,true);
      };
      const onEnd=()=>{moving=false;};
      const stop=()=>{
        pending=false;
        if(moving){moving=false;map.stop();}
      };
      // Wait until the initial editorial bounds and visible DEM tiles settle.
      // Bound the wait, so a slow remote tile never keeps the camera idle.
      const timeout=window.setTimeout(begin,2600);
      map.on('idle',begin);
      map.on('moveend',begin);
      canvas.addEventListener('pointerdown',stop);
      canvas.addEventListener('wheel',stop,{passive:true});
      canvas.addEventListener('keydown',stop);
      disposeIntro=()=>{
        pending=false;
        window.clearTimeout(timeout);
        map.off('idle',begin);
        map.off('moveend',begin);
        map.off('moveend',onEnd);
        canvas.removeEventListener('pointerdown',stop);
        canvas.removeEventListener('wheel',stop);
        canvas.removeEventListener('keydown',stop);
      };
    }else if(Math.abs(map.getPitch()-activePitch)>=.25){
      ease(presentation==='index'||activePitch===0?0:map.getBearing(),reduced?0:1000);
    }
    return()=>{
      disposeIntro();cancelAnchor();map.off('style.load',applyTerrain);
      map.off('sourcedata',queueAnchor);map.off('moveend',queueAnchor);
      canvas.removeEventListener('pointerdown',startGesture);
      window.removeEventListener('pointerup',endGesture);
      window.removeEventListener('pointercancel',endGesture);
    };
  },[activePitch,presentation,ready,v1,webglFailed]);

  // A single, DEM-backed orientation choice per verified dossier. Hover and
  // index selection never invoke it; unknown DEM preserves the current camera.
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready||presentation!=='detail'||activePitch===0||
      targetLat===undefined||targetLng===undefined)return;
    const targetKey=targetLng.toFixed(5)+':'+targetLat.toFixed(5);
    if(orientationRef.current===targetKey)return;
    let cancelled=false;
    const reorient=()=>{
      if(cancelled||mapRef.current!==map)return;
      const result=chooseClearTerrainBearing(
        {lat:targetLat,lng:targetLng},
        point=>map.queryTerrainElevation([point.lng,point.lat]),
        1400,map.getBearing(),
      );
      if(result.measured){
        orientationRef.current=targetKey;
        if(Math.abs(result.bearing-map.getBearing())>1){
          map.easeTo({bearing:result.bearing,duration:900,
            easing:t=>t*t*(3-2*t)});
        }
      }
    };
    map.once('idle',reorient);
    return()=>{cancelled=true;map.off('idle',reorient);};
  },[targetLat,targetLng,activePitch,presentation,ready]);
  const fallbackTarget=selected??selectedPoint??naturalPoints[0]??places[0];
  const fallbackRoutePoint=routes.find(route=>route.coordinates.length)?.coordinates[0];
  const mercatorY=(lat:number)=>(1-Math.asinh(Math.tan(Math.max(-85.05112878,Math.min(85.05112878,lat))*Math.PI/180))/Math.PI)/2;
  const fallbackBounds=webglFailed&&presentation==='detail'&&!selected&&!selectedPoint&&!places.length?routes.reduce<{west:number;east:number;south:number;north:number}|null>((box,route)=>{
    for(const [lng,lat] of route.coordinates){if(!Number.isFinite(lng)||!Number.isFinite(lat))continue;if(!box)box={west:lng,east:lng,south:lat,north:lat};else{box.west=Math.min(box.west,lng);box.east=Math.max(box.east,lng);box.south=Math.min(box.south,lat);box.north=Math.max(box.north,lat);}}return box;
  },null):null;
  const routeFrame=presentation==='detail'&&fallbackBounds;
  const fallbackLat=routeFrame?(routeFrame.south+routeFrame.north)/2:fallbackTarget?.lat??fallbackRoutePoint?.[1]??46.62;
  const fallbackLng=routeFrame?(routeFrame.west+routeFrame.east)/2:fallbackTarget?.lng??fallbackRoutePoint?.[0]??12.05;
  const span=routeFrame?Math.max((routeFrame.east-routeFrame.west)/360,Math.abs(mercatorY(routeFrame.north)-mercatorY(routeFrame.south))):0;
  const fallbackZoom=span>0?Math.max(5,Math.min(14,Math.floor(Math.log2(1/span)))):12;
  const fallbackScale=2**fallbackZoom;
  const fallbackX=(fallbackLng+180)/360*fallbackScale;
  const fallbackLatitude=Math.max(-85.05112878,Math.min(85.05112878,fallbackLat));
  const fallbackY=(1-Math.asinh(Math.tan(fallbackLatitude*Math.PI/180))/Math.PI)/2*fallbackScale;
  const rasterTiles=[-1,0,1].flatMap(dy=>[-1,0,1].map(dx=>({
    x:Math.floor(fallbackX)+dx,y:Math.floor(fallbackY)+dy,
  })));
  return <div className="cb-atlas-map-wrap" data-presentation={presentation} data-dem-eligible={!webglFailed&&(presentation==='home'||pitch>0)} data-coordinate-pick={Boolean(onCoordinatePick)} data-route-cursor={hoverPoint?hoverPoint.join(","):"none"} data-cursor-ready={ready&&onRouteHover?"true":"false"}>
    <details className={'cb-map-layer-switches'+(usesHomeOptions?' cbv1-home-map-options':'')} onKeyDown={event=>{
      if(event.key!=='Escape'||!event.currentTarget.open)return;
      event.currentTarget.open=false;
      event.currentTarget.querySelector('summary')?.focus();
    }}>
      <summary aria-label="Opzioni della mappa"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/></svg> Opzioni</summary>
      <div className="cb-map-layer-options" role="group" aria-label="Controlli della mappa">
      {(usesHomeOptions||usesDetailOptions)&&<div className="cb-map-option-pair" role="group" aria-label="Tipo di carta">
        <button type="button" aria-label="Carta topografica con sentieri e isoipse" aria-pressed={menuBasemap==='topo'}
          disabled={webglFailed} onClick={()=>usesHomeOptions?onHomeBasemapChange?.('topo'):setDetailBasemap('topo')}>TOPO</button>
        <button type="button" aria-label="Carta ibrida topografica e satellitare" aria-pressed={menuBasemap==='hybrid'}
          disabled={webglFailed} onClick={()=>usesHomeOptions?onHomeBasemapChange?.('hybrid'):setDetailBasemap('hybrid')}>IBRIDA</button>
        <button type="button" aria-label="Vista satellitare" aria-pressed={menuBasemap==='satellite'}
          disabled={webglFailed} onClick={()=>usesHomeOptions?onHomeBasemapChange?.('satellite'):setDetailBasemap('satellite')}>SAT</button>
      </div>}
      {usesHomeOptions&&<div className="cb-map-option-pair" role="group" aria-label="Proiezione">
        <button type="button" aria-pressed={!webglFailed&&activePitch>0} disabled={webglFailed}
          onClick={()=>onHomeProjectionChange?.(true)}>3D</button>
        <button type="button" aria-pressed={webglFailed||activePitch===0}
          onClick={()=>onHomeProjectionChange?.(false)}>2D</button>
      </div>}
      {presentation==='detail'&&pitch>0&&!webglFailed&&<button type="button"
        aria-label={detail3d?'Passa alla vista 2D zenitale':'Attiva rilievo 3D'}
        aria-pressed={detail3d} onClick={()=>setDetail3d(v=>!v)}>
        {detail3d?'Rilievo 3D':'Vista 2D'}
      </button>}
      {frame&&<button type="button" aria-label="Inquadra elementi sulla mappa"
        onClick={()=>{const map=mapRef.current;const next=frameRef.current;
          if(map&&next)navigateToFrame(map,next,true);}}>Inquadra</button>}
      {(selected || routes.length>0)&&<button type="button" aria-pressed={showTrails} onClick={()=>setShowTrails(value=>!value)}>{ferrataTrack?'Traccia GPX':'Sentieri'}</button>}
      {water.length>0&&<button type="button" aria-pressed={showWater} onClick={()=>setShowWater(value=>!value)}>Punti acqua</button>}
      {water.length>0&&showWater&&<div className="cb-water-map-legend" aria-label="Legenda tipologie di acqua">
      {(['fontanella','sorgente','rubinetto'] as const).map(waterKind=><span key={waterKind}>
        <WaterPointIcon kind={waterKind} size={16}/>{waterKindLabel(waterKind)}
      </span>)}
    </div>}
      </div>
    </details>
    {!webglFailed&&v1&&(mapRenderPhase==='slow'||mapRenderPhase==='degraded')&&
      <div className="cb-atlas-render-notice" role="status">
        <strong>{mapRenderPhase==='degraded'?'Carta topografica incompleta':'Caricamento cartografico lento'}</strong>
        <span>La mappa resta navigabile. Puoi provare SAT {usesHomeOptions||usesDetailOptions?'nelle opzioni della mappa':'dai controlli in alto a destra'}.</span>
      </div>}
    {webglFailed
      ? <div className="cb-atlas-map cb-atlas-raster-fallback" style={{height}}
          data-center={fallbackLat+','+fallbackLng}>
          <div className="cb-atlas-raster-tiles" role="img"
            aria-label={'Carta 2D di '+(caption||targetName||'Cima Becco')}>
            {rasterTiles.map(tile=><img key={tile.x+'-'+tile.y} alt="" loading="lazy"
              src={`https://tile.openstreetmap.org/${fallbackZoom}/${tile.x}/${tile.y}.png`}
              style={{left:`calc(50% + ${Math.round((tile.x-fallbackX)*640)}px)`,
                top:`calc(50% + ${Math.round((tile.y-fallbackY)*640)}px)`}}/>)}
            {presentation==='detail'&&showTrails&&<svg className="cb-atlas-raster-routes" aria-hidden="true">{routes.slice(0,22).map(route=>{
              const stride=Math.max(1,Math.ceil(route.coordinates.length/4000));const path=route.coordinates.filter((_,i)=>i%stride===0||i===route.coordinates.length-1).map(([lng,lat],i)=>{const x=((lng+180)/360*fallbackScale-fallbackX)*640,y=(mercatorY(lat)*fallbackScale-fallbackY)*640;return (i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);}).join(' ');
              return <g key={route.slug}><path d={path} className="cb-atlas-raster-route-outline"/><path d={path} className="cb-atlas-raster-route"/></g>;
            })}{naturalPoints.filter(point=>point.subtype==='photo').slice(0,50).map(point=><circle key={point.slug} cx={((point.lng+180)/360*fallbackScale-fallbackX)*640} cy={(mercatorY(point.lat)*fallbackScale-fallbackY)*640} r="6" fill="#173f2c" stroke="#fff" strokeWidth="2"/>)}{hoverPoint&&<circle cx={((hoverPoint[0]+180)/360*fallbackScale-fallbackX)*640} cy={(mercatorY(hoverPoint[1])*fallbackScale-fallbackY)*640} r="7" fill="#f71970" stroke="#fff" strokeWidth="3"/>}</svg>}
            {!routeFrame&&<span className="cb-atlas-raster-pin" aria-hidden="true"/>}
          </div>
          <div className="cb-atlas-raster-credit">
            <a href={'https://www.openstreetmap.org/?mlat='+fallbackLat+'&mlon='+fallbackLng+'#map='+fallbackZoom+'/'+fallbackLat+'/'+fallbackLng}
              target="_blank" rel="noopener noreferrer">Apri OpenStreetMap</a>
            <a href="https://www.openstreetmap.org/copyright"
              target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
          </div>
        </div>
      : <div ref={container} className="cb-atlas-map" style={{height}} role="application"
          aria-label={caption ? `Mappa topografica: ${caption}` : selected||selectedPoint ? `Mappa topografica di ${(selected??selectedPoint)!.name} con sentieri vicini` : naturalPoints.length ? 'Mappa topografica dei passi con punti documentati' : naturalPolygons.length ? 'Mappa topografica dei laghi con perimetri verificati' : `Mappa topografica dedicata a ${kind==='rifugio'?'rifugi':kind==='bivacco'?'bivacchi':'paesi di montagna'}`}/>}
  </div>;
}
