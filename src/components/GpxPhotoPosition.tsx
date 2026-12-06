import { useMemo, useState } from 'react';
import { nearestPhotoTrackPoint, type PhotoTrackPoint } from '../lib/gpxPhoto';
import type { ParsedGpx } from '../lib/gpx';
import {fitGpxSketch,GPX_SKETCH_HEIGHT as H,GPX_SKETCH_WIDTH as W} from '../lib/gpxSketch';
import { CheckIcon, LocationArrowIcon } from './icons';

export type PhotoTrack = Pick<ParsedGpx, 'points' | 'times' | 'segments' | 'elevations' | 'sourceQuality'>;

export function GpxPhotoPosition({track, value, suggested, onChange}: {
  track: PhotoTrack; value: PhotoTrackPoint | null;
  suggested: PhotoTrackPoint | null; onChange: (value: PhotoTrackPoint | null) => void;
}) {
  const [candidate, setCandidate] = useState<PhotoTrackPoint | null>(null);
  const [sample, setSample] = useState(0);
  const { project, unproject, lines, samples } = useMemo(() => {
    const samples = track.segments.flatMap((s, i) => s.endIndexExclusive - s.startIndex < 2 ? [] :
      track.points.slice(s.startIndex, s.endIndexExclusive).map(([lng,lat]) => ({lng,lat,segmentIndex:i,method:'manual'} as const)));
    const segments=track.segments.map(seg=>track.points.slice(seg.startIndex,seg.endIndexExclusive));
    return {...fitGpxSketch(segments),samples};
  }, [track]);
  const shown = candidate ?? value;
  const marker = shown ? project(shown.lng,shown.lat) : null;
  if (!samples.length) return <p>La traccia selezionata non ha un tratto continuo su cui fissare la foto.</p>;
  return <div className="cb-gpx-photo-position">
    <strong>Posizione della foto <small>(facoltativa)</small></strong>
    <p>Seleziona un punto sulla planimetria della traccia, oppure usa il cursore. La posizione non viene inviata finché non la confermi.</p>
    <svg viewBox={`0 0 ${W} ${H}`} className="cb-gpx-photo-position__track" role="img"
      aria-label="Planimetria della traccia senza mappa di sfondo"
      onClick={event=>{
        const box=event.currentTarget.getBoundingClientRect();
        const scale=Math.min(box.width/W,box.height/H);
        const x=(event.clientX-box.left-(box.width-W*scale)/2)/scale;
        const y=(event.clientY-box.top-(box.height-H*scale)/2)/scale;
        const point=nearestPhotoTrackPoint(track,...unproject(x,y));
        if (point) setCandidate(point);
      }}>
      {lines.map((d,i)=><path key={i} d={d} fill="none" stroke="currentColor" strokeWidth="4"
        vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/>)}
      {marker && <circle cx={marker[0]} cy={marker[1]} r="10" stroke="white" strokeWidth="2" fill="#c2185b"/>}
    </svg>
    <label>Punto lungo la traccia
      <input type="range" min="0" max={samples.length-1} value={sample}
        aria-valuetext={`Punto ${sample+1} di ${samples.length}`}
        onChange={event=>{const i=Number(event.target.value); setSample(i); setCandidate(samples[i]??null);}}/>
    </label>
    {suggested && !value && <button type="button" className="btn btn-light" onClick={()=>setCandidate(suggested)}>
      <LocationArrowIcon size={16}/> Mostra posizione suggerita
    </button>}
    {candidate && <button type="button" className="btn btn-light" onClick={()=>{onChange(candidate);setCandidate(null);}}>
      <CheckIcon size={16}/> Conferma posizione
    </button>}
    <button type="button" className="btn btn-light" onClick={()=>{setCandidate(null);onChange(null);}}>Nessuna posizione</button>
    <p role="status">{candidate ? 'Punto selezionato, da confermare.' : value ? 'Posizione confermata.' : 'La foto verrà inviata senza posizione.'}</p>
  </div>;
}
