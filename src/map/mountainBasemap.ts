import type { Map as MlMap, IControl } from 'maplibre-gl';
import {SolarShadowControl} from './SolarShadowControl';
import {installHybridSkin} from './hybridSkin';

/**
 * La base stradale OpenFreeMap resta sotto le raster: quando il provider
 * esterno è irraggiungibile la mappa e i sentieri non spariscono.
 * Non facciamo prefetch e rispettiamo le attribution dei fornitori.
 */
export type MountainBasemap = 'topo' | 'satellite' | 'hybrid';
export type MapTileProvider = 'openfreemap' | 'mapbox';
// MapLibre remains the only rendering engine. Mapbox is a tile provider,
// never a second renderer: switching it cannot remove selected route overlays.
const TOKEN_CANDIDATE = String(import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '').trim();
// Strictly public tokens only: never let an sk. secret become a browser-side API argument.
const MAPBOX_TOKEN=TOKEN_CANDIDATE.startsWith('pk.')?TOKEN_CANDIDATE:'';
export const hasMapboxTiles = Boolean(MAPBOX_TOKEN);
// Single application setting. Future administration may supply a centrally
// persisted value; public browsers cannot override the provider.
export const configuredTileProvider: MapTileProvider =
  import.meta.env.VITE_MAP_TILE_PROVIDER === 'openfreemap' ? 'openfreemap' : 'mapbox';
export function preferredTileProvider(): MapTileProvider {
  return configuredTileProvider === 'mapbox' && hasMapboxTiles ? 'mapbox' : 'openfreemap';
}
const STORAGE_KEY = 'cimabecco:basemap';
const MOUNTAIN_DEM='cbv1-terrain-dem';
const TOPO_SOURCE = 'cb-topo-tiles';
const SAT_SOURCE = 'cb-satellite-tiles';
const TOPO_LAYER = 'cb-topographic-base';
const SAT_LAYER = 'cb-satellite-base';
const HYBRID_SOURCE = 'cb-hybrid-tiles';
const HYBRID_LAYER = 'cb-hybrid-base';
const ROADS_SOURCE = 'cb-satellite-transport-reference';
const ROADS_LAYER = 'cb-satellite-transport';
const LABELS_SOURCE = 'cb-satellite-places-reference';
const LABELS_LAYER = 'cb-satellite-places';
const MAPBOX_TOPO_SOURCE = 'cb-mapbox-outdoors-tiles';
const MAPBOX_TOPO_LAYER = 'cb-mapbox-outdoors-base';
const CONTOUR_SOURCE='cbv1-elevation-contours';
const CONTOUR_LAYER='cbv1-contours';
const CONTOUR_LABELS='cbv1-contour-labels';
type Visibility='visible'|'none';
type MountainBaseState={
  mode:MountainBasemap;provider:MapTileProvider;
  contextualLayers:Map<string,Visibility>;
};
const mountainBaseState=new WeakMap<MlMap,MountainBaseState>();
function baseVisibility(map:MlMap,id:string,target:Visibility):void{
  if(map.getLayer(id)&&(map.getLayoutProperty(id,'visibility')??'visible')!==target)
    map.setLayoutProperty(id,'visibility',target);
}
function naturalBaseLayer(layer:ReturnType<MlMap['getStyle']>['layers'][number]):boolean {
  return layer.type==='background'||(layer.type==='fill'&&
    /^(landcover|water)$/.test(layer['source-layer']??''));
}
/** Mapbox Terrain v2: index contours appear at z9+, full detail at z12+. */

export function preferredBasemap(): MountainBasemap {
  try {
    const mode=localStorage.getItem(STORAGE_KEY);
    return mode === 'satellite' || mode === 'hybrid' ? mode : 'topo';
  } catch {
    return 'topo';
  }
}

export function installMountainBasemap(map: MlMap, preferred: MountainBasemap = preferredBasemap(),
  provider:MapTileProvider=preferredTileProvider()): void {
  // Capture before adding any Cima Becco layer. Editorial POIs, GPX, labels
  // and controls are created later and must never be treated as basemap data.
  const firstInstall=!mountainBaseState.has(map);
  if(firstInstall){
    const contextualLayers=new Map<string,Visibility>();
    for(const layer of map.getStyle().layers){
      if(!naturalBaseLayer(layer))
        contextualLayers.set(layer.id,layer.layout?.visibility==='none'?'none':'visible');
    }
    mountainBaseState.set(map,{mode:preferred,provider,contextualLayers});
  }
  if (!map.getSource(TOPO_SOURCE)) {
    map.addSource(TOPO_SOURCE, {
      type: 'raster',
      tiles: ['https://tile.openmaps.fr/opentopomap/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 17,
      attribution: '<a href="https://github.com/sletuffe/OpenTopoMap" target="_blank" rel="noopener noreferrer">© OpenTopoMap-R</a> · <a href="https://openmaps.fr/donate" target="_blank" rel="noopener noreferrer">Sostieni la mappa</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>',
    });
    map.addLayer({
      id: TOPO_LAYER,
      type: 'raster',
      source: TOPO_SOURCE,
      layout: { visibility: preferred === 'topo' ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 180 },
    });
  }
  installHybridSkin();
  if (!map.getSource(SAT_SOURCE)) {
    map.addSource(SAT_SOURCE, {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '<a href="https://www.esri.com/en-us/legal/terms/full-master-agreement" target="_blank" rel="noopener noreferrer">Esri World Imagery</a> · <a href="https://mapterhorn.com/attribution/" target="_blank" rel="noopener noreferrer">Mapterhorn · fonti del rilievo</a>',
    });
    map.addLayer({
      id: SAT_LAYER,
      type: 'raster',
      source: SAT_SOURCE,
      layout: { visibility: preferred === 'satellite' ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 180 },
    });
  }
  if (!map.getSource(HYBRID_SOURCE)) {
    map.addSource(HYBRID_SOURCE, {type:'raster',tiles:['cb-hybrid://{z}/{x}/{y}.webp'],tileSize:256,maxzoom:19,
      attribution:'Esri World Imagery · <a href="https://mapterhorn.com/attribution/" target="_blank" rel="noopener noreferrer">Mapterhorn · fonti del rilievo</a>'});
    map.addLayer({id:HYBRID_LAYER,type:'raster',source:HYBRID_SOURCE,layout:{visibility:'none'},paint:{'raster-fade-duration':180}});
  }
  // One shared DEM powers the satellite relief and optional 3D terrain.
  if(!map.getSource(MOUNTAIN_DEM))map.addSource(MOUNTAIN_DEM,{
    type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    encoding:'terrarium',tileSize:256,maxzoom:14,
    attribution:'Rilievo: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">Mapzen Terrain Tiles / AWS</a> · EU-DEM / Copernicus · SRTM / USGS',
  });
  // Raster di riferimento ufficiali Esri, trasparenti: strade e toponimi
  // restano visibili sopra le ortofoto. Non sono un secondo motore mappa.
  if (!map.getSource(ROADS_SOURCE)) {
    map.addSource(ROADS_SOURCE,{
      type:'raster',
      tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'],
      tileSize:256,maxzoom:19,
      attribution:'<a href="https://www.esri.com/en-us/legal/terms/full-master-agreement" target="_blank" rel="noopener noreferrer">© Esri · World Transportation</a>',
    });
    map.addLayer({id:ROADS_LAYER,type:'raster',source:ROADS_SOURCE,
      layout:{visibility:preferred==='satellite'?'visible':'none'},
      paint:{'raster-fade-duration':0,'raster-opacity':0.92}});
  }
  if (!map.getSource(LABELS_SOURCE)) {
    map.addSource(LABELS_SOURCE,{
      type:'raster',
      tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
      tileSize:256,maxzoom:19,
      attribution:'<a href="https://www.esri.com/en-us/legal/terms/full-master-agreement" target="_blank" rel="noopener noreferrer">© Esri · World Boundaries and Places</a>',
    });
    map.addLayer({id:LABELS_LAYER,type:'raster',source:LABELS_SOURCE,
      layout:{visibility:preferred==='satellite'?'visible':'none'},
      paint:{'raster-fade-duration':0}});
  }
  if (hasMapboxTiles) {
    for (const [source,layer,style] of [
      [MAPBOX_TOPO_SOURCE, MAPBOX_TOPO_LAYER, 'outdoors-v12'],
    ] as const) {
      if (map.getSource(source)) continue;
      map.addSource(source,{
        type:'raster',
        tiles:['https://api.mapbox.com/styles/v1/mapbox/'+style+'/tiles/256/{z}/{x}/{y}?access_token='+encodeURIComponent(MAPBOX_TOKEN)],
        tileSize:256,maxzoom:19,
        attribution:'<a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noopener noreferrer">© Mapbox</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>',
      });
      map.addLayer({id:layer,type:'raster',source,
        layout:{visibility:'none'},paint:{'raster-fade-duration':120}});
    }
  }
  // Terrain v2's 'ele' is the actual source elevation in metres.
  // Readable over both the 2D light topographic map and the satellite photo.
  // Added before Atlas POIs/GPX layers so waypoints always remain topmost.
  if(hasMapboxTiles && !map.getSource(CONTOUR_SOURCE)){
    map.addSource(CONTOUR_SOURCE,{
      type:'vector',
      url:'https://api.mapbox.com/v4/mapbox.mapbox-terrain-v2.json?access_token='+encodeURIComponent(MAPBOX_TOKEN),
      attribution:'<a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noopener noreferrer">© Mapbox Terrain</a>',
    });
    map.addLayer({id:CONTOUR_LAYER,type:'line',source:CONTOUR_SOURCE,
      'source-layer':'contour',minzoom:9,
      layout:{visibility:'none','line-join':'round','line-cap':'round'},
      paint:{
        'line-color':'#69816d',
        'line-width':['interpolate',['linear'],['zoom'],9,0.5,12,0.85,15,1.15],
        'line-opacity':['interpolate',['linear'],['zoom'],9,0.28,13,0.43,16,0.28],
      }});
    map.addLayer({id:CONTOUR_LABELS,type:'symbol',source:CONTOUR_SOURCE,
      'source-layer':'contour',minzoom:10,
      filter:['any',['==',['get','index'],5],['==',['get','index'],10]],
      layout:{
        visibility:'none','symbol-placement':'line','symbol-spacing':390,
        'text-field':['concat',['to-string',['get','ele']],' m'],
        'text-size':['interpolate',['linear'],['zoom'],10,10,14,12],
        'text-font':['Noto Sans Regular'],
        'text-max-angle':30,
        'text-allow-overlap':false,
      },
      paint:{
        'text-color':'#294c39',
        'text-halo-color':'#fbfbf8',
        'text-halo-width':2,
      }});
  }
  // Keep the shared relief above every satellite provider and below labels.
  map.moveLayer(TOPO_LAYER,ROADS_LAYER);
  if(map.getLayer(MAPBOX_TOPO_LAYER))map.moveLayer(MAPBOX_TOPO_LAYER,ROADS_LAYER);
  setMountainBasemap(map,preferred,provider);
  if(firstInstall)map.addControl(new SolarShadowControl(new Set(map.getStyle().layers.map(layer=>layer.id))),'top-right');
}

/** Open bare-earth DEM; independent of the selected visual basemap or Mapbox
 * token. The MapLibre raster-dem decoder must match Terrarium, not RGB Mapbox. */
export function setMountainTerrain(map:MlMap,enabled:boolean):void {
  const removeTerrain=()=>{
    if(map.getTerrain())map.setTerrain(null);
    // Keep the shared terrain source ready for the next 3D view.
  };
  if(!enabled){removeTerrain();applyMountainPresentation(map);return;}
  if(map.getTerrain()?.source===MOUNTAIN_DEM){applyMountainPresentation(map);return;}
  try{
    if(!map.getSource(MOUNTAIN_DEM))map.addSource(MOUNTAIN_DEM,{
      type:'raster-dem',
      tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding:'terrarium',tileSize:256,maxzoom:14,
      attribution:'Rilievo: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">Mapzen Terrain Tiles / AWS</a> · EU-DEM (UE / Copernicus), SRTM (USGS) · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener noreferrer">Tutti i crediti del rilievo</a>',
    });
    map.setTerrain({source:MOUNTAIN_DEM,exaggeration:1.32});
  }catch(error){
    console.warn('[terrain] DEM unavailable; continuing with 2D basemap',error);
    removeTerrain();
  }
  applyMountainPresentation(map);
}

export function setMountainBasemap(map: MlMap, mode: MountainBasemap,
  provider: MapTileProvider = preferredTileProvider()): void {
  const state=mountainBaseState.get(map);
  if(!state)return;
  state.mode=mode;state.provider=provider;
  applyMountainPresentation(map);
  try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* Preferenza facoltativa */ }
}

function applyMountainPresentation(map:MlMap):void{
  const state=mountainBaseState.get(map);
  if(!state||!map.getLayer(TOPO_LAYER)||!map.getLayer(SAT_LAYER))return;
  const {mode,provider,contextualLayers}=state;
  const topo=mode==='topo',hybrid=mode==='hybrid',useMapbox=provider==='mapbox'&&hasMapboxTiles;
  const cleanSatellite=!topo&&Boolean(map.getTerrain());
  const v1=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  const lightTopo=v1&&hasMapboxTiles&&!useMapbox;
  for(const [id,visibility] of contextualLayers)baseVisibility(map,id,cleanSatellite?'none':visibility);
  // The text/roads in Satellite Streets are baked into the raster. 3D SAT
  // uses the existing raw Esri imagery; Topo and 2D SAT retain their labels.
  baseVisibility(map,TOPO_LAYER,hybrid||(!useMapbox&&topo&&!lightTopo)?'visible':'none');
  map.setPaintProperty(TOPO_LAYER,'raster-opacity',hybrid?0.34:1);
  baseVisibility(map,SAT_LAYER,mode==='satellite'?'visible':'none');
  baseVisibility(map,HYBRID_LAYER,hybrid?'visible':'none');
  for(const id of [ROADS_LAYER,LABELS_LAYER])
    baseVisibility(map,id,!cleanSatellite&&!topo?'visible':'none');
  baseVisibility(map,MAPBOX_TOPO_LAYER,useMapbox&&topo?'visible':'none');
  // Text and contour geometry are identical in 2D and 3D Topo.
  baseVisibility(map,CONTOUR_LAYER,v1&&topo?'visible':'none');
  baseVisibility(map,CONTOUR_LABELS,v1&&topo?'visible':'none');
}

/** Un unico selettore per atlante e planner: non ricarica MapLibre o i marker. */
export class MountainBasemapControl implements IControl {
  private root: HTMLDivElement | null = null;
  private buttons: HTMLButtonElement[] = [];
  private current:MountainBasemap;
  private provider:MapTileProvider;

  constructor(initial:MountainBasemap=preferredBasemap(),
    provider:MapTileProvider=preferredTileProvider()) {
    this.current=initial;
    this.provider=provider;
  }

  onAdd(map: MlMap): HTMLElement {
    const root = document.createElement('div');
    root.className = 'maplibregl-ctrl cb-basemap-control';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Tipo di carta');
    for (const [mode, name, tip] of [
      ['topo', 'TOPO', 'Carta topografica con sentieri e isoipse'],
      ['hybrid', 'IBRIDA', 'Carta ibrida topografica e satellitare'],
      ['satellite', 'SAT', 'Vista satellitare'],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.dataset.basemap = mode;
      button.title = tip;
      button.setAttribute('aria-label', tip);
      button.addEventListener('click', () => {
        this.current = mode;
        setMountainBasemap(map, mode, this.provider);
        this.sync();
      });
      this.buttons.push(button);
      root.appendChild(button);
    }
    this.root = root;
    this.sync();
    return root;
  }

  onRemove(): void {
    this.root?.remove();
    this.root = null;
    this.buttons = [];
  }

  private sync(): void {
    for (const button of this.buttons) {
      const selected = button.dataset.basemap === this.current;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }
}
