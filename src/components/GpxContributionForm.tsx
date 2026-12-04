import { useId, useMemo, useRef, useState } from 'react';
import { assessGpxReview } from '../lib/gpxReview';
import { parseGpx } from '../lib/gpx';
import { cumulativeDistances, computeGain, totalDistanceM } from '../lib/elevation';
import type { LoadedGpx } from './GpxDropzone';
import { readJpegCaptureTime, suggestPhotoTrackPoint, type PhotoTrackPoint } from '../lib/gpxPhoto';
import { GpxPhotoPosition, type PhotoTrack } from './GpxPhotoPosition';
import { useUnits } from './UnitsContext';
import './GpxContribution.scss';

import type { GpxProposal, GpxReceipt } from './gpxContributionApi';

export const GPX_ACTIVITIES = { hike: 'Escursionismo', trail: 'Trail running', ferrata: 'Via ferrata' } as const;

export function retainedPhotoTrack(loaded: LoadedGpx, keep: [number, number] | null): PhotoTrack {
  const { points, times, segments, elevations, sourceQuality } = parseGpx(loaded.originalGpx);
  if (!keep || points.length < 2) return { points, times, segments, elevations, sourceQuality };
  const dist = cumulativeDistances(points);
  const end = dist.at(-1) || 1;
  const previewDistances = cumulativeDistances(loaded.points);
  const previewLength = previewDistances.at(-1) || 1;
  const start = loaded.points[previewDistances.findIndex(d=>d/previewLength>=keep[0]-1e-9)];
  const finish = loaded.points[previewDistances.findIndex(d=>d/previewLength>=keep[1]-1e-9)];
  function exactIndex(point: typeof start, fraction:number) {
    if(!point)return -1;
    let best=-1,error=Infinity;
    for(let i=0;i<points.length;i++){
      if(points[i][0]!==point[0]||points[i][1]!==point[1])continue;
      const delta=Math.abs(dist[i]/end-fraction);
      if(delta<error){best=i;error=delta;}
    }
    return best;
  }
  const startIndex=exactIndex(start,keep[0]), stopIndex=exactIndex(finish,keep[1])+1;
  if(startIndex<0||stopIndex<=startIndex)return {points:[],times:[],segments:[]};
  return { points:points.slice(startIndex,stopIndex), times:times.slice(startIndex,stopIndex), elevations:elevations?.slice(startIndex,stopIndex), sourceQuality,
    segments:segments.flatMap(segment=>{
      const first=Math.max(segment.startIndex,startIndex), last=Math.min(segment.endIndexExclusive,stopIndex);
      return last-first>=2 ? [{startIndex:first-startIndex,endIndexExclusive:last-startIndex,trackIndex:segment.trackIndex}] : [];
    }) };
}

async function sanitizePhoto(file: File): Promise<Blob> {
  const bitmap=await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width*bitmap.height>48_000_000) throw Error('Scegli una foto da non più di 48 megapixel.');
    const ratio=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const context=canvas.getContext('2d',{alpha:false});
    if(!context) throw Error('Il browser non riesce a preparare la foto.');
    context.fillStyle='white'; context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Impossibile preparare la foto.')),'image/jpeg',.84));
  } finally { bitmap.close(); }
}

type Photo = { blob:Blob; suggestion:PhotoTrackPoint|null };
export type GpxFormDraft={title:string;kind:keyof typeof GPX_ACTIVITIES;description:string;license:boolean;sharePublicly:boolean};
export function GpxContributionForm({loaded,keep,photoEnabled=false,draft,onDraftChange,onSubmit,receipt,onReceipt,onWithdraw}:{loaded:LoadedGpx;keep:[number,number]|null;
  photoEnabled?:boolean;draft:GpxFormDraft;onDraftChange:(draft:GpxFormDraft)=>void;onSubmit:(value:GpxProposal)=>Promise<GpxReceipt>;
  receipt:GpxReceipt|null; onReceipt:(receipt:GpxReceipt, isPrivate:boolean)=>void; onWithdraw?:(receipt:GpxReceipt)=>Promise<void>;
}) {
  const id=useId();
  const units=useUnits();
  const {title,kind,description,license,sharePublicly}=draft;
  function change<K extends keyof GpxFormDraft>(key:K,value:GpxFormDraft[K]){
    onDraftChange({...draft,[key]:value});
  }
  const [photo,setPhoto]=useState<Photo|null>(null);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoKey,setPhotoKey]=useState(0);
  const [photoError,setPhotoError]=useState('');
  const [position,setPosition]=useState<PhotoTrackPoint|null>(null);
  const [busy,setBusy]=useState(false);
  const processing=useRef(false), sending=useRef(false);
  const [error,setError]=useState('');
  const [confirmWithdraw,setConfirmWithdraw]=useState(false);
  const [withdrawing,setWithdrawing]=useState(false);
  const withdrawingRef=useRef(false);
  const canWithdraw=Boolean(onWithdraw&&receipt?.status==='pending'&&!receipt.publicId);
  const locked=receipt?.status==='approved'||canWithdraw;
  async function withdraw(){
    if(!onWithdraw||!receipt||!canWithdraw||!confirmWithdraw||withdrawingRef.current)return;
    withdrawingRef.current=true;setWithdrawing(true);setError('');
    try { await onWithdraw(receipt); }
    catch (e) {setError(e instanceof Error?e.message:'Ritiro non confermato. Riprova.');}
    finally {withdrawingRef.current=false;setWithdrawing(false);}
  }
  const track=useMemo(()=>retainedPhotoTrack(loaded,keep),[loaded,keep]);
  const summary=useMemo(()=>{
    let distance=0,gain=0;
    for(const segment of track.segments){
      const ps=track.points.slice(segment.startIndex,segment.endIndexExclusive);
      distance+=totalDistanceM(ps);
      const measured=track.elevations?.slice(segment.startIndex,segment.endIndexExclusive);
      if(measured?.every(e=>e!=null))gain+=computeGain(ps).gainM;
    }
    const showGain=track.segments.length>0&&track.segments.every(seg=>
      track.elevations?.slice(seg.startIndex,seg.endIndexExclusive).every(e=>e!=null));
    return {distance,gain: showGain ? gain : null};
  },[track]);
  const advisory=useMemo(()=>assessGpxReview(track.segments.map(seg=>track.points.slice(seg.startIndex,seg.endIndexExclusive)),kind,track.sourceQuality),[track,kind]);
  const validTrack=track.segments.some(seg=>seg.endIndexExclusive-seg.startIndex>=2)&&summary.distance>0;
  async function addPhoto(file:File){
    if(processing.current)return;
    processing.current=true;setPhotoBusy(true);setPhotoError('');setPhoto(null);setPosition(null);setPhotoKey(x=>x+1);
    try {
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10_000_000)
        throw Error('Scegli una foto JPEG, PNG o WebP fino a 10 MB.');
      const [blob,exif]=await Promise.all([sanitizePhoto(file),readJpegCaptureTime(file).catch(()=>null)]);
      setPhoto({blob,suggestion:exif?suggestPhotoTrackPoint(track,exif):null});
    } catch (e) {setPhotoError(e instanceof Error?e.message:'Impossibile aprire la foto.');}
    finally {processing.current=false;setPhotoBusy(false);}
  }
  async function submit(){
    if(sending.current||processing.current||!validTrack||!license||locked||withdrawingRef.current)return;
    if(title.trim().length<3||description.trim().length<20){setError('Indica un titolo e una descrizione di almeno 20 caratteri.');return;}
    sending.current=true;setBusy(true);setError('');
    try {
      const confirmed=position ? {lng:position.lng,lat:position.lat} : null;
      const result=await onSubmit({title:title.trim(),kind,description:description.trim(),
        track,allowDeviceElevation:loaded.deviceElevation,sharePublicly, ...(photo?{photo:{blob:photo.blob,position:confirmed}}:{})});
      if(!result)throw Error('Non è arrivata una ricevuta. La proposta non risulta confermata.');
      onReceipt(result,!sharePublicly);
    } catch(e) {setError(e instanceof Error?e.message:'Invio non riuscito. Riprova.');}
    finally {sending.current=false;setBusy(false);}
  }
  const reasons:Record<string,string>={
    large_point_jump:'Alcuni punti consecutivi sono molto distanti.',
    large_segment_gap:'La distanza tra tratti consecutivi è inconsueta.',
    sparse_geometry:'Ci sono troppo pochi punti per la lunghezza della traccia.',
    ferrata_distance_review:'La lunghezza di questa traccia di ferrata richiede un controllo.',
  };
  return <form className="cb-gpx-contribute" onSubmit={event=>{event.preventDefault();void submit();}}>
    <p>Invia soltanto il tratto conservato. Il file originale, gli orari e i metadati della foto rimangono nel browser. Una traccia senza anomalie può essere approvata automaticamente.</p>
    {receipt && <div className="cb-gpx-contribute__receipt">
      <div role="status">
      <strong>{receipt.status==='pending'?'Proposta ricevuta, in attesa di controllo.':'Traccia approvata.'}</strong>
      {receipt.status==='pending' ? <>
        <p>La traccia è privata durante il controllo. {canWithdraw ? 'Puoi ritirare la proposta e correggere il ritaglio.' : 'Puoi tornare al ritaglio o modificare i campi.'}</p>
        {receipt.reasons.some(reason=>reasons[reason])&&<ul>{receipt.reasons.filter(reason=>reasons[reason]).map(reason=><li key={reason}>{reasons[reason]}</li>)}</ul>}
      </> : receipt.publicId ? <p>Condivisione autorizzata nella community. Traccia community, non itinerario ufficiale.</p> :
        <p>La traccia rimane privata.</p>}
      <p>Ricevuta: <span>{receipt.id}</span></p>
      </div>
      {canWithdraw && (confirmWithdraw ? <div role="group" aria-label="Conferma ritiro" aria-busy={withdrawing}>
        <p>La proposta privata uscirà dalla revisione. Il file e il ritaglio resteranno aperti in questa scheda.</p>
        <button className="btn btn-accent" type="button" disabled={withdrawing} onClick={()=>void withdraw()}>
          {withdrawing && <span className="cb-gpx-withdraw-spinner" aria-hidden="true" />}
          {withdrawing?'Ritiro in corso…':'Conferma ritiro'}
        </button>
        <button className="btn btn-light" type="button" disabled={withdrawing} onClick={()=>{setConfirmWithdraw(false);setError('');}}>Annulla</button>
      </div> : <button className="btn btn-light" type="button" onClick={()=>setConfirmWithdraw(true)}>Ritira e correggi</button>)}
    </div>}
    <fieldset disabled={busy||withdrawing||locked}>
      <label>Titolo<input value={title} onChange={event=>change('title',event.target.value)} minLength={3} maxLength={120} required /></label>
      <label>Tipo di percorso<select value={kind} onChange={event=>change('kind',event.target.value as keyof typeof GPX_ACTIVITIES)}>
        {Object.entries(GPX_ACTIVITIES).map(([v,label])=><option key={v} value={v}>{label}</option>)}
      </select></label>
      <label>Descrizione <textarea rows={4} value={description} onChange={event=>change('description',event.target.value)}
        placeholder="Descrivi il percorso e i riferimenti utili per orientarsi."
        minLength={20} maxLength={1600} required /></label>
      {validTrack ? <p className="cb-gpx-contribute__stats">Distanza {units.distance(summary.distance)}
        {summary.gain!=null ? <> · Dislivello positivo {units.height(summary.gain)}</> : null}
      </p> : <p role="alert">Conserva almeno due punti distinti dello stesso tratto prima di inviare.</p>}
      {advisory.reasons.length>0 && <p>La geometria selezionata presenta possibili anomalie. Puoi tornare al ritaglio o inviarla per il controllo.</p>}
      {advisory.discardedPointsWarning && <p>Il file contiene diversi punti non leggibili. Controlla che il tratto conservato sia quello voluto.</p>}
      {photoEnabled && <details>
        <summary>Aggiungi una foto (facoltativo)</summary>
        <label htmlFor={id+'-photo'}>Foto JPEG, PNG o WebP fino a 10 MB</label>
        <input id={id+'-photo'} type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} onChange={event=>{
          const file=event.target.files?.[0];event.target.value='';if(file)void addPhoto(file);
        }}/>
        {photoBusy&&<p role="status">Preparazione della foto…</p>}
        {photoError&&<p role="alert">{photoError}</p>}
        {photo&&<>
          <p>Foto pronta, senza metadati.</p>
          <GpxPhotoPosition key={photoKey} track={track} value={position} suggested={photo.suggestion} onChange={setPosition} />
          <button type="button" className="btn btn-light" onClick={()=>{setPhoto(null);setPosition(null);}}>Rimuovi foto</button>
        </>}
      </details>}
      <label className="cb-gpx-contribute__consent">
        <input type="checkbox" checked={license} onChange={event=>change('license',event.target.checked)} required/>
        <span>Ho il diritto di condividere ciò che invio. Se scelgo di pubblicarlo, accetto la licenza CC BY 4.0.</span>
      </label>
      <label className="cb-gpx-contribute__consent">
        <input type="checkbox" checked={sharePublicly} onChange={event=>change('sharePublicly',event.target.checked)}/>
        <span>Condividi nella community se approvata. Traccia community, non itinerario ufficiale.</span>
      </label>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    <button className="btn btn-accent" type="submit" disabled={busy||photoBusy||!validTrack||withdrawing||locked}>
      {busy?'Invio in corso…':'Invia proposta'}
    </button>
  </form>;
}
