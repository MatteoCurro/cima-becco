import {useEffect,useState} from 'react';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {loadTrekkingStageTrack} from '../lib/trekkingStageGeometry';
import {candidatePoint,readArchivedRoute} from '../lib/atlasV2Workspace';
import type {Candidate} from '../lib/atlasV2Cms';
import type {Route} from '../types';
export function AtlasV2MapPreview({candidate}:{candidate:Candidate}){
 const [routes,setRoutes]=useState<Route[]>([]),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 const point=candidatePoint(candidate.payload);
 const p=candidate.payload;
 const trek=candidate.kind==='trekking';
 const geometry=trek&&typeof p.geometryPath==='string'&&p.quality&&typeof p.quality==='object'&&(p.quality as Record<string,unknown>).sourceGpxGeometryValidated===true?p.geometryPath:undefined;
 useEffect(()=>{const abort=new AbortController();setRoutes([]);setStatus('loading');const request=trek?loadTrekkingStageTrack(geometry,candidate.display_name,typeof p.sourceUrl==='string'?p.sourceUrl:'').then(r=>{if(geometry&&!r.length)throw Error('Missing stage geometry');return r;}):readArchivedRoute(candidate,abort.signal).then(r=>r?[r]:[]);void request.then(r=>{if(!abort.signal.aborted){setRoutes(r);setStatus('ready')}}).catch(()=>{if(!abort.signal.aborted)setStatus('error')});return()=>abort.abort();},[candidate.entity_id]);
 return <section aria-label="Anteprima cartografica">
 {status==='loading'?<p role="status">Lettura archivio geometrie…</p>:status==='error'?<p role="alert">Traccia non disponibile o integrità non verificata.</p>:null}
 {(routes.length>0||point)&&<AlpineAtlasMap places={[]} kind="borgo" routes={routes} selectedPoint={!routes.length&&point?{...point,name:candidate.display_name,icon:'mountain'}:undefined} caption={candidate.display_name} height="360px" presentation="detail"/>}
 {routes.length>0&&<div className="cb-editorial-catalog__metrics"><div><small>Distanza della traccia</small><strong>{(routes[0].distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:2})} km</strong></div><div><small>Dislivello positivo</small><strong>{routes[0].elevationAvailable===false?'Non disponibile':routes[0].gainM.toLocaleString('it-IT')+' m'}</strong></div><div><small>Punti</small><strong>{routes.reduce((n,r)=>n+r.coordinates.length,0).toLocaleString('it-IT')}</strong></div></div>}
 {status==='ready'&&!routes.length&&!point&&<p>{trek&&p.recordType==='project'?'Consulta le singole tappe nelle relazioni: il progetto non implica una traccia continua.':'Nessuna geometria o posizione disponibile per questa scheda.'}</p>}
 <p>Anteprima dei dati archiviati, senza ricampionare o sostituire l’originale.</p>
 </section>;
}
