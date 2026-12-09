import {useEffect,useState} from 'react';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {candidatePoint,readArchivedRoute} from '../lib/atlasV2Workspace';
import type {Candidate} from '../lib/atlasV2Cms';
import type {Route} from '../types';
export function AtlasV2MapPreview({candidate}:{candidate:Candidate}){
 const [route,setRoute]=useState<Route|null>(null),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 const point=candidatePoint(candidate.payload);
 useEffect(()=>{const abort=new AbortController();setRoute(null);setStatus('loading');void readArchivedRoute(candidate,abort.signal).then(r=>{if(!abort.signal.aborted){setRoute(r);setStatus('ready')}}).catch(()=>{if(!abort.signal.aborted)setStatus('error')});return()=>abort.abort();},[candidate.entity_id]);
 return <section aria-label="Anteprima cartografica">
 {status==='loading'?<p role="status">Lettura archivio geometrie…</p>:status==='error'?<p role="alert">Traccia non disponibile o integrità non verificata.</p>:null}
 {(route||point)&&<AlpineAtlasMap places={[]} kind="borgo" routes={route?[route]:[]} selectedPoint={!route&&point?{...point,name:candidate.display_name,icon:'mountain'}:undefined} caption={candidate.display_name} height="360px" presentation="detail"/>}
 {route&&<div className="cb-editorial-catalog__metrics"><div><small>Distanza</small><strong>{(route.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:2})} km</strong></div><div><small>Dislivello positivo</small><strong>{route.gainM.toLocaleString('it-IT')} m</strong></div><div><small>Punti originali</small><strong>{route.coordinates.length.toLocaleString('it-IT')}</strong></div></div>}
 {status==='ready'&&!route&&!point&&<p>Nessuna geometria o posizione disponibile nel database per questa scheda.</p>}
 <p>Anteprima dei dati archiviati, senza ricampionare o sostituire l’originale.</p>
 </section>;
}
