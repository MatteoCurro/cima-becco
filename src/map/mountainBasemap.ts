import type { Map as MlMap, IControl } from 'maplibre-gl';

/**
 * La base stradale OpenFreeMap resta sotto le raster: quando il provider
 * esterno è irraggiungibile la mappa e i sentieri non spariscono.
 * Non facciamo prefetch e rispettiamo le attribution dei fornitori.
 */
export type MountainBasemap = 'topo' | 'satellite';
export type MapTileProvider = 'openfreemap' | 'mapbox';
// MapLibre remains the only rendering engine. Mapbox is a tile provider,
// never a second renderer: switching it cannot remove selected route overlays.
const TOKEN_CANDIDATE = String(import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '').trim();
// Strictly public tokens only: never let an sk. secret become a browser-side API argument.
const MAPBOX_TOKEN=TOKEN_CANDIDATE.startsWith('pk.')?TOKEN_CANDIDATE:'';
const PROVIDER_KEY = 'cimabecco:tile-provider';
export const hasMapboxTiles = Boolean(MAPBOX_TOKEN);
export function preferredTileProvider(defaultProvider?:MapTileProvider): MapTileProvider {
  try {
    const saved = localStorage.getItem(PROVIDER_KEY);
    if(saved === 'openfreemap') return 'openfreemap';
    if(saved === 'mapbox' && hasMapboxTiles) return 'mapbox';
  } catch { /* Local storage is optional. */ }
  if(defaultProvider==='mapbox'&&hasMapboxTiles)return 'mapbox';
  if(defaultProvider==='openfreemap')return 'openfreemap';
  // Light Swiss cartography in Terra Forma; classic retains old preferences.
  const terra=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-terra-forma');
  return terra?'openfreemap':hasMapboxTiles?'mapbox':'openfreemap';
}
function saveTileProvider(provider: MapTileProvider): void {
  try { localStorage.setItem(PROVIDER_KEY, provider); } catch { /* Optional. */ }
}
const STORAGE_KEY = 'cimabecco:basemap';
const TOPO_SOURCE = 'cb-topo-tiles';
const SAT_SOURCE = 'cb-satellite-tiles';
const TOPO_LAYER = 'cb-topographic-base';
const SAT_LAYER = 'cb-satellite-base';
const ROADS_SOURCE = 'cb-satellite-transport-reference';
const ROADS_LAYER = 'cb-satellite-transport';
const LABELS_SOURCE = 'cb-satellite-places-reference';
const LABELS_LAYER = 'cb-satellite-places';
const MAPBOX_TOPO_SOURCE = 'cb-mapbox-outdoors-tiles';
const MAPBOX_SAT_SOURCE = 'cb-mapbox-satellite-tiles';
const MAPBOX_TOPO_LAYER = 'cb-mapbox-outdoors-base';
const MAPBOX_SAT_LAYER = 'cb-mapbox-satellite-base';
const CONTOUR_SOURCE='cb-terra-forma-elevation-contours';
const CONTOUR_LAYER='cb-terra-forma-contours';
const CONTOUR_LABELS='cb-terra-forma-contour-labels';
/** Mapbox Terrain v2: index contours appear at z9+, full detail at z12+. */

export function preferredBasemap(): MountainBasemap {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'satellite' ? 'satellite' : 'topo';
  } catch {
    return 'topo';
  }
}

export function installMountainBasemap(map: MlMap, preferred: MountainBasemap = preferredBasemap(),
  provider:MapTileProvider=preferredTileProvider()): void {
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
  if (!map.getSource(SAT_SOURCE)) {
    map.addSource(SAT_SOURCE, {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '<a href="https://www.esri.com/en-us/legal/terms/full-master-agreement" target="_blank" rel="noopener noreferrer">Esri World Imagery</a> · imagery providers',
    });
    map.addLayer({
      id: SAT_LAYER,
      type: 'raster',
      source: SAT_SOURCE,
      layout: { visibility: preferred === 'satellite' ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 180 },
    });
  }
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
      [MAPBOX_SAT_SOURCE, MAPBOX_SAT_LAYER, 'satellite-streets-v12'],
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
  setMountainBasemap(map,preferred,provider);
}

/** Optional Mapbox RGB DEM: only the home opts in. 2D indexes and geo overlays
 * remain available with either tile provider and on unsupported devices. */
export function setMountainTerrain(map:MlMap,enabled:boolean):void {
  const DEM='cb-terra-forma-mapbox-dem';
  if(!enabled || !hasMapboxTiles){
    if(map.getTerrain())map.setTerrain(null);
    return;
  }
  try{
    if(!map.getSource(DEM))map.addSource(DEM,{
      type:'raster-dem',
      url:'https://api.mapbox.com/v4/mapbox.mapbox-terrain-dem-v1.json?access_token='+encodeURIComponent(MAPBOX_TOKEN),
      tileSize:512,maxzoom:14,
    });
    map.setTerrain({source:DEM,exaggeration:1.17});
  }catch(error){
    console.warn('[terrain] DEM unavailable; continuing with 2D basemap',error);
    if(map.getTerrain())map.setTerrain(null);
  }
}

export function setMountainBasemap(map: MlMap, mode: MountainBasemap,
  provider: MapTileProvider = preferredTileProvider()): void {
  if (!map.getLayer(TOPO_LAYER) || !map.getLayer(SAT_LAYER)) return;
  const useMapbox = provider === 'mapbox' && hasMapboxTiles;
  // Light topographic theme: OpenFreeMap Positron (vector roads/labels)
  // plus actual Terrain v2 contour lines; OpenTopoMap raster remains as the
  // fallback when a public Terrain token is unavailable.
  const lightTopo=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-terra-forma')&&
    hasMapboxTiles&&!useMapbox;
  map.setLayoutProperty(TOPO_LAYER,'visibility',!useMapbox && mode==='topo'&&!lightTopo?'visible':'none');
  map.setLayoutProperty(SAT_LAYER,'visibility',!useMapbox && mode==='satellite'?'visible':'none');
  for (const reference of [ROADS_LAYER,LABELS_LAYER]) {
    if(map.getLayer(reference))
      map.setLayoutProperty(reference,'visibility',!useMapbox && mode==='satellite'?'visible':'none');
  }
  if(map.getLayer(MAPBOX_TOPO_LAYER))
    map.setLayoutProperty(MAPBOX_TOPO_LAYER,'visibility',useMapbox && mode==='topo'?'visible':'none');
  if(map.getLayer(MAPBOX_SAT_LAYER))
    map.setLayoutProperty(MAPBOX_SAT_LAYER,'visibility',useMapbox && mode==='satellite'?'visible':'none');
  // Contour labels remain legible on Mapbox raster or OpenFreeMap/OpenTopoMap;
  // no 'ele' fabrication from refuge/summit metadata.
  if(map.getLayer(CONTOUR_LAYER))
    map.setLayoutProperty(CONTOUR_LAYER,'visibility',mode==='topo'?'visible':'none');
  if(map.getLayer(CONTOUR_LABELS))
    map.setLayoutProperty(CONTOUR_LABELS,'visibility',mode==='topo'?'visible':'none');
  try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* Preferenza facoltativa */ }
  saveTileProvider(useMapbox ? 'mapbox' : 'openfreemap');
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
    const sourceSwitch=document.createElement('div');
    sourceSwitch.className='cb-map-provider-switch';
    sourceSwitch.setAttribute('role','group');
    sourceSwitch.setAttribute('aria-label','Fornitore cartografico');
    for (const [provider,name] of [
      ['openfreemap','OpenFreeMap'],['mapbox','Mapbox'],
    ] as const) {
      const button=document.createElement('button');
      button.type='button';
      button.dataset.provider=provider;
      button.textContent=name;
      button.disabled=provider==='mapbox'&&!hasMapboxTiles;
      button.title=button.disabled?'Richiede VITE_MAPBOX_ACCESS_TOKEN pubblico':name+' · cambia fonte senza perdere i percorsi';
      button.addEventListener('click',()=>{
        this.provider=provider;
        setMountainBasemap(map,this.current,provider);
        this.sync();
      });
      this.buttons.push(button);
      sourceSwitch.appendChild(button);
    }
    root.appendChild(sourceSwitch);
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
      const selected = button.dataset.basemap
        ? button.dataset.basemap === this.current
        : button.dataset.provider === this.provider;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }
}
