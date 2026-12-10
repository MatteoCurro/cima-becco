import { useEffect, useState } from 'react';
import atlas from '../data/ferrataPatMappedGpxV1.json';
import { totalDistanceM } from '../lib/elevation';
import type { Route, RoutePoint } from '../types';
import { DownloadIcon } from './icons';

const DIRECTORY = 'data/ferrata-gpx/pat-trentino-v1/';
type Entry={id:string;slug:string;name:string};
export type MappedFerrata={filename:string;href:string;routes:Route[]};

/** Strictly validate the documented alignment; do not connect separate GPX segments. */
export function ferrataTrackSegments(xml:string, expectedCount:number):RoutePoint[][]|null {
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.documentElement.localName!=='gpx'||doc.querySelector('parsererror'))return null;
  const segments:RoutePoint[][]=[];
  for(const segment of Array.from(doc.getElementsByTagNameNS('*','trkseg'))){
    const points:RoutePoint[]=[];
    for(const node of Array.from(segment.children)){
      if(node.localName!=='trkpt')continue;
      const lat=node.getAttribute('lat'), lon=node.getAttribute('lon');
      if(!lat?.trim()||!lon?.trim())return null;
      const y=Number(lat),x=Number(lon);
      if(!Number.isFinite(y)||!Number.isFinite(x)||y<35||y>48.5||x<6||x>20)return null;
      points.push([x,y,0]);
    }
    if(points.length<2||!points.some(point=>point[0]!==points[0][0]||point[1]!==points[0][1]))return null;
    segments.push(points);
  }
  return segments.length>0&&segments.length<=22&&
    segments.reduce((count,points)=>count+points.length,0)===expectedCount?segments:null;
}

/** Only an exact dossier match loads and exposes the checked local asset. */
export function useFerrataMappedGpx({id,slug,name}:Entry):MappedFerrata|null {
  const match=atlas.entries.find(row=>row.id===id&&row.slug===slug);
  const href=match?import.meta.env.BASE_URL+DIRECTORY+match.filename:null;
  const [loaded,setLoaded]=useState<MappedFerrata|null>(null);
  useEffect(()=>{
    if(!match||!href)return;
    const controller=new AbortController();
    void fetch(href,{signal:controller.signal}).then(response=>{
      if(!response.ok)throw Error('GPX non disponibile');
      return response.text();
    }).then(xml=>{
      const segments=ferrataTrackSegments(xml,match.pointCount);
      if(!segments||controller.signal.aborted)return;
      const routes=segments.map((coordinates,i):Route=>({
        slug:slug+'-part-'+(i+1),name,source:'curated',activity:'ferrata',venueSlugs:[],
        coordinates,distanceM:Math.round(totalDistanceM(coordinates)),gainM:0,lossM:0,
        elevationAvailable:false,loop:false,
      }));
      setLoaded({filename:match.filename,href,routes});
    }).catch(()=>{ /* Keep the documented geographic reference if the track cannot load. */ });
    return ()=>controller.abort();
  },[href,match,name,slug]);
  return loaded?.href===href?loaded:null;
}

export function FerrataGpxAction({track}:{track:MappedFerrata|null}){
  if(!track)return null;
  return <a className="gpx-icon-btn cb-ferrata-gpx-action" aria-label="Scarica GPX"
    data-tip="Scarica GPX" href={track.href} download={track.filename}>
    <DownloadIcon size={16}/>
  </a>;
}

export function FerrataTrackCredit({track}:{track:MappedFerrata|null}){
  if(!track)return null;
  const match=atlas.entries.find(row=>row.filename===track.filename);
  return <section className="cb-location-muted-note cb-ferrata-track-credit" aria-label="Allineamento cartografico e GPX">
    <p>Traccia cartografica, non una registrazione GPS. Avvicinamento e rientro non sono inclusi come tracce separate.</p>
    <p>{match?.number} · accuratezza dichiarata {atlas.sourceAccuracyM} m · aggiornamento <time dateTime={atlas.sourceRevision}>{atlas.sourceRevision}</time>.</p>
  </section>;
}
