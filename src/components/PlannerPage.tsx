import { AtlasIcon } from './AtlasIcon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {AtlasShell} from '../cimabecco-v1/AtlasShell';
import {V1Brand,V1FloatingNavigation} from '../cimabecco-v1/V1Navigation';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import { MAP_STYLE_URL } from '../map/constants';
import { installMountainBasemap, MountainBasemapControl } from '../map/mountainBasemap';
import { calculateTrailRoute, directionsToStart, type PlanWaypoint, type PlannedTrack } from '../lib/cimaRouting';
import { toGpx } from '../lib/gpx';
import { loadAlpinePlaces, type AlpinePlace } from '../lib/alpinePlaces';
import { estimateTrackDuration, formatEstimate } from '../lib/routeTime';
import { routeFromPoints } from '../lib/routes';
import { loadLocalRoutes, saveLocalRoutes } from '../lib/localRoutes';
import '../cimaPlanner.css';

type SearchPlace = {name:string;lat:number;lng:number;detail:string;source:string};
type PeakRow = [number,string,number,number,number,...unknown[]];
const MAPBOX_SEARCH_TOKEN = String(import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '').trim();

const INITIAL_CENTER: [number, number] = [12.0, 43.1];
const EMPTY_ROUTE = { type: 'FeatureCollection' as const, features: [] };

function routeGeoJSON(track: PlannedTrack | null) {
  return track ? {
    type: 'FeatureCollection' as const,
    features: [{
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: track.points.map((p) => [p[0], p[1]]) },
    }],
  } : EMPTY_ROUTE;
}

function downloadGPX(name: string, track: PlannedTrack) {
  const xml = toGpx(name, track.points, [], track.elevationAvailable);
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = (name.trim().replace(/[^a-z0-9à-ÿ_-]+/gi, '-').slice(0, 70) || 'percorso') + '.gpx';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PlannerPage() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [mapUnavailable,setMapUnavailable]=useState(false);
  const [waypoints, setWaypoints] = useState<PlanWaypoint[]>([]);
  const [track, setTrack] = useState<PlannedTrack | null>(null);
  const [name, setName] = useState('Il mio trekking');
  const [poiQuery, setPoiQuery] = useState('');
  const [places, setPlaces] = useState<AlpinePlace[]>([]);
  const [externalQuery, setExternalQuery] = useState('');
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [externalPlaces, setExternalPlaces] = useState<SearchPlace[]>([]);
  const [peaks, setPeaks] = useState<PeakRow[]>([]);
  const [searchState, setSearchState] = useState<'idle'|'loading'|'error'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => { void loadAlpinePlaces().then(data => setPlaces(data.places)).catch(()=>setPlaces([])); }, []);

  const hasPeakQuery = poiQuery.trim().length >= 3;
  useEffect(() => {
    if (!hasPeakQuery || peaks.length) return;
    const controller = new AbortController();
    void fetch(import.meta.env.BASE_URL+'data/peaks/search.json', {signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error('Indice non disponibile');return r.json();})
      .then(data=>{if(Array.isArray(data))setPeaks(data);}).catch(()=>{});
    return ()=>controller.abort();
  }, [hasPeakQuery, peaks.length]);
  const matchingPeaks = useMemo(() => {
    const q=poiQuery.trim().toLocaleLowerCase('it');
    if(q.length<3)return [];
    return peaks.filter(p=>typeof p[1]==='string'&&p[1].toLocaleLowerCase('it').includes(q)&&Number.isFinite(p[2])&&Number.isFinite(p[3])).slice(0,6);
  }, [poiQuery,peaks]);

  const matchingPlaces = useMemo(() => poiQuery.trim().length < 2 ? [] : places
    .filter(place => place.name.toLocaleLowerCase('it').includes(poiQuery.trim().toLocaleLowerCase('it')))
    .slice(0, 7), [poiQuery, places]);
  useEffect(() => {
    const query = externalQuery.trim();
    if (query.length < 3) { setExternalPlaces([]); setSearchState('idle'); return; }
    const controller = new AbortController();
    setExternalPlaces([]);
    setSearchState('loading');
    let deadline:number|undefined;
    const timer = window.setTimeout(() => {
      deadline=window.setTimeout(()=>{controller.abort();setSearchState('error');},8000);
      const lookup = async (): Promise<SearchPlace[]> => {
        const providers = [
          ...(MAPBOX_SEARCH_TOKEN.startsWith('pk.') ? [{url:'https://api.mapbox.com/search/geocode/v6/forward?'+new URLSearchParams({q:query,limit:'6',language:'it',autocomplete:'false',permanent:'true',access_token:MAPBOX_SEARCH_TOKEN}), source:'MAPBOX'}] : []),
          {url:'https://photon.komoot.io/api/?'+new URLSearchParams({q:query,limit:'6',lang:'it'}),source:'OPENSTREETMAP'},
        ];
        for (const provider of providers) {
          try {
            const response=await fetch(provider.url,{signal:controller.signal});
            if(!response.ok)continue;
            const data=await response.json() as {features?: {geometry?: {coordinates?: number[]}; properties?: {name?: string;full_address?:string;place_formatted?:string;city?: string; state?: string; country?: string}}[]};
            return (data.features ?? []).flatMap(feature=>{
              const [lng,lat]=feature.geometry?.coordinates ?? [], props=feature.properties;
              if(!props?.name||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return [];
              return [{name:props.name,lat,lng,detail:props.place_formatted||props.full_address||[props.city,props.state,props.country].filter(Boolean).join(' · '),source:provider.source}];
            });
          } catch { if(controller.signal.aborted)throw Error('Ricerca annullata'); }
        }
        throw Error('Ricerca non disponibile');
      };
      void lookup().then(found=>{if(!controller.signal.aborted){setExternalPlaces(found);setSearchState('idle');}})
        .catch(()=>{if(!controller.signal.aborted)setSearchState('error');})
        .finally(()=>window.clearTimeout(deadline));
    }, 350);
    return () => { window.clearTimeout(timer); window.clearTimeout(deadline); controller.abort(); };
  }, [externalQuery, searchAttempt]);
  const planTime = useMemo(() => track ? formatEstimate(estimateTrackDuration(track.points, 'hike', 1, track.elevationAvailable).minutes * 60) : null, [track]);
  const fallbackRoutes=useMemo(()=>track?[routeFromPoints(name.trim()||'Itinerario pianificato',track.points,[])]:[],[track,name]);

  function addDestination(place: {name:string;lat:number;lng:number}) {
    if (waypoints.length >= 12) {setError('Massimo 12 punti per itinerario.');return;}
    setWaypoints(previous => [...previous, { lng:place.lng, lat:place.lat, name:place.name }]);
    setPoiQuery('');
    setExternalQuery('');
    setTrack(null);
    setError(null);
    setMessage(null);
    map.current?.flyTo({center:[place.lng,place.lat],zoom:Math.max(map.current.getZoom(),12),duration:600});
  }

  useEffect(() => {
    if (!container.current) return;
    let instance:MapLibreMap;
    try { instance = new MapLibreMap({
      container: container.current,
      style: MAP_STYLE_URL,
      center: INITIAL_CENTER,
      zoom: 5.7,
      minZoom: 3,
      attributionControl: { compact: false },
    }); } catch {setMapUnavailable(true);return;}
    map.current = instance;
    instance.addControl(new NavigationControl({ showCompass: true }), 'top-right');
    instance.addControl(new MountainBasemapControl(), 'top-right');
    const click = (event: { lngLat: { lng: number; lat: number } }) => {
      setWaypoints((previous) => previous.length >= 12 ? previous : [...previous, { lng: event.lngLat.lng, lat: event.lngLat.lat }]);
      setTrack(null);
      setError(null);
      setMessage(null);
    };
    instance.on('click', click);
    instance.on('load', () => {
      installMountainBasemap(instance);
      if (!instance.getSource('cb-route')) instance.addSource('cb-route', { type: 'geojson', data: EMPTY_ROUTE });
      instance.addLayer({ id: 'cb-route-outline', type: 'line', source: 'cb-route', paint: { 'line-color': '#fff', 'line-width': 8, 'line-opacity': 0.94 } });
      instance.addLayer({ id: 'cb-route-line', type: 'line', source: 'cb-route', paint: { 'line-color': '#296d58', 'line-width': 5 } });
      setReady(true);
    });
    return () => {
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = waypoints.map((point, index) => {
      const element = document.createElement('div');
      element.className = 'cb-point';
      element.textContent = index === 0 ? 'P' : index === waypoints.length - 1 ? 'A' : String(index + 1);
      element.title = point.name ? `${point.name} · trascina per spostare` : 'Trascina per spostare il punto';
      const marker = new Marker({ element, draggable: true }).setLngLat([point.lng, point.lat]).addTo(map.current!);
      marker.on('dragend', () => {
        const coordinate = marker.getLngLat();
        setWaypoints((existing) => existing.map((p, i) => i === index ? { lng: coordinate.lng, lat: coordinate.lat } : p));
        setTrack(null);
      });
      return marker;
    });
  }, [ready, waypoints]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const source = map.current.getSource('cb-route') as GeoJSONSource | undefined;
    source?.setData(routeGeoJSON(track));
    if (track) {
      let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
      for (const [lng, lat] of track.points) {
        west = Math.min(west, lng); east = Math.max(east, lng);
        south = Math.min(south, lat); north = Math.max(north, lat);
      }
      map.current.fitBounds([[west, south], [east, north]], { padding: 65, maxZoom: 14, duration: 450 });
    }
  }, [ready, track]);

  async function calculate() {
    if (busy || waypoints.length < 2) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    setTrack(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      setTrack(await calculateTrailRoute(waypoints, controller.signal));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Non è stato possibile calcolare il percorso.');
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  function save() {
    if (!track) return;
    try {
      const route = routeFromPoints(name.trim() || 'Itinerario senza nome', track.points, []);
      route.elevationAvailable = track.elevationAvailable;
      route.activity = 'hike';
      route.description = 'Itinerario pianificato digitalmente; non verificato sul terreno.';
      route.source = 'local';
      const saved = loadLocalRoutes().filter((existing) => existing.slug !== route.slug);
      saveLocalRoutes([route, ...saved]);
      setMessage('Percorso salvato in questo browser. Lo trovi tra i percorsi sul dispositivo.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Il percorso non è stato salvato.');
    }
  }

  return (
    <AtlasShell layout="balanced" className="cbv1-planner-shell" brand={<V1Brand/>} floatingNavigation={<V1FloatingNavigation/>} railLabel="Pianifica un percorso" stageLabel="Mappa di pianificazione" expandStage={false} stage={mapUnavailable?<div className="cb-plan-fallback"><AlpineAtlasMap places={[]} kind="borgo" presentation="detail" routes={fallbackRoutes} height="100%" caption="Percorso pianificato"/><p role="status">Mappa interattiva non disponibile: cerca e aggiungi le tappe dal pannello.</p></div>:<div className="cb-map" ref={container} role="application" aria-label="Mappa di pianificazione trekking"/>}>
        <div className="cb-side">
          <div className="cb-kicker">CIMA BECCO · PIANIFICA</div>
          <h1>TRACCIA LA FOLLIA.</h1>
          <p>Scegli un rifugio, un borgo o clicca sulla carta. Aggiungi tappe, sposta i punti e chiedi un percorso sui sentieri. La linea retta non vale: qui si cammina sul serio.</p>
          <div className="cb-planner-destinations">
            <label className="cb-label" htmlFor="cb-poi-search">CERCA UN LUOGO</label>
            <input id="cb-poi-search" className="cb-input" type="search" value={poiQuery} onChange={e=>{setPoiQuery(e.target.value);setExternalQuery('');}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();setExternalQuery(poiQuery.trim());setSearchAttempt(n=>n+1);}}} placeholder="Es. Rifugio, Cortina, Cibiana…" autoComplete="off" />
            <button type="button" className="cb-action" disabled={poiQuery.trim().length<3} onClick={()=>{setExternalQuery(poiQuery.trim());setSearchAttempt(n=>n+1);}}>Cerca altri luoghi</button>
            {(matchingPlaces.length > 0 || matchingPeaks.length > 0 || externalPlaces.length > 0) && <div className="cb-planner-suggest" role="listbox" aria-label="Destinazioni trovate">
              {matchingPlaces.map(p=><button key={p.slug} type="button" onClick={()=>addDestination(p)}>
                <strong>{p.name}</strong><small>{p.kind==='rifugio'?'RIFUGIO':'BORGO'}{p.elevationM ? ` · ${p.elevationM} m` : ''} · + AGGIUNGI</small>
              </button>)}
              {matchingPeaks.map(p=><button key={'peak:'+p[0]} type="button" onClick={()=>addDestination({name:p[1],lat:p[2],lng:p[3]})}>
                <strong>{p[1]}</strong><small>CIMA{p[4] ? ` · ${p[4]} m` : ''} · GEONAMES · + AGGIUNGI</small>
              </button>)}
              {externalPlaces.map((p,index)=><button key={`${p.lat}:${p.lng}:${index}`} type="button" onClick={()=>addDestination(p)}>
                <strong>{p.name}</strong><small>{p.detail || 'Luogo'} · {p.source} · + AGGIUNGI</small>
              </button>)}
            </div>}
            {searchState==='loading' && <small role="status">Cerco altri luoghi…</small>}
            {searchState==='error' && <small role="status">Ricerca online temporaneamente non disponibile. Puoi usare i risultati locali o scegliere un punto sulla mappa.</small>}
            {externalQuery && searchState==='idle' && !matchingPlaces.length && !matchingPeaks.length && !externalPlaces.length && <small>Nessun luogo trovato.</small>}
          </div>
          <label className="cb-label" htmlFor="cb-name">DAI UN NOME AL PIANO</label>
          <input id="cb-name" className="cb-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
          <ol className="cb-point-list">
            {waypoints.map((point, index) => (
              <li key={index}>
                <span>{index === 0 ? 'Partenza' : index === waypoints.length - 1 ? 'Arrivo' : 'Tappa ' + index}</span>
                <small>{point.name ? `${point.name} · ` : ''}{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</small>
                <button type="button" aria-label={'Rimuovi punto ' + (index + 1)} onClick={() => {
                  setWaypoints((old) => old.filter((_, i) => i !== index)); setTrack(null);
                }}><AtlasIcon name="close" size={16}/></button>
              </li>
            ))}
          </ol>
          {waypoints.length === 0 && <div className="cb-empty">Tocca la mappa per scegliere il punto di partenza.</div>}
          <div className="cb-buttons">
            <button className="cb-action" type="button" disabled={!waypoints.length||busy} onClick={()=>{setWaypoints(old=>old.slice(0,-1));setTrack(null);}}><AtlasIcon name="undo" size={16}/> Annulla ultimo</button>
            <button className="cb-action" type="button" disabled={waypoints.length<2||busy} onClick={()=>{setWaypoints(old=>[...old].reverse());setTrack(null);}}><AtlasIcon name="swap" size={16}/> Inverti</button>
            <button className="cb-action primary" type="button" disabled={waypoints.length < 2 || busy} onClick={() => void calculate()}>
              {busy ? 'Calcolo in corso…' : 'Calcola itinerario'}
            </button>
            <button className="cb-action" type="button" disabled={waypoints.length < 2 || busy} onClick={() => {
              setWaypoints((old) => old.length > 2 ? [...old, { ...old[0] }] : old); setTrack(null);
            }}>Chiudi ad anello</button>
            <button className="cb-action" type="button" disabled={!waypoints.length || busy} onClick={() => {
              setWaypoints([]); setTrack(null); setMessage(null); setError(null);
            }}>Azzera</button>
          </div>
          {error && <div className="cb-message error" role="alert">{error}</div>}
          {message && <div className="cb-message" role="status">{message}</div>}
          {track && (
            <section className="cb-result">
              <h2>LA TUA PESSIMA IDEA, IN NUMERI.</h2>
              <div className="cb-stats">
                <div><strong>{(track.distanceM / 1000).toFixed(1)} km</strong><small>Lunghezza</small></div>
                <div><strong>{track.gainM == null ? 'n/d' : '+' + Math.round(track.gainM) + ' m'}</strong><small>Dislivello</small></div>
                <div><strong>{planTime || 'n/d'}</strong><small>Tempo stimato a piedi</small></div>
              </div>
              <div className="cb-buttons">
                <button className="cb-action primary" type="button" onClick={save}>Salva</button>
                <button className="cb-action" type="button" onClick={() => downloadGPX(name, track)}>Esporta GPX</button>
                <a className="cb-action" href={directionsToStart(waypoints[0])} target="_blank" rel="noopener noreferrer">Raggiungi la partenza</a>
              </div>
              <p className="cb-note">Tempo e dislivello sono indicativi. Traccia automatica e non verificata sul terreno. Controlla condizioni, difficoltà e restrizioni prima di partire. Le ferrate non vengono generate automaticamente.</p>
            </section>
          )}
          <p className="cb-note">Il pianificatore salva il percorso sul dispositivo. Puoi esportare il GPX e caricarlo nel tuo diario; il servizio di calcolo potrebbe non essere sempre disponibile.</p>
          <a href="#routes">Esplora i percorsi</a>
        </div>
    </AtlasShell>
  );
}
