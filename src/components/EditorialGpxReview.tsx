import {useEffect,useMemo,useRef,useState} from 'react';
import {fitGpxSketch,GPX_SKETCH_HEIGHT,GPX_SKETCH_WIDTH} from '../lib/gpxSketch';
import {getGpxReviewDetail,GpxReviewError,GPX_KIND_LABELS,GPX_REASON_LABELS,listGpxReviewQueue,saveGpxReview,
  type GpxReviewDecision,type GpxReviewDetail,type GpxReviewSummary} from './editorialGpxReviewApi';
import './GpxContribution.scss';

const date=new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'Europe/Rome'});
const distance=new Intl.NumberFormat('it-IT',{maximumFractionDigits:2});
const reasons=(values:string[])=>values.map(value=>GPX_REASON_LABELS[value]??'Controllo della geometria');
function Sketch({segments}:{segments:GpxReviewDetail['segments']}) {
  const shape=useMemo(()=>fitGpxSketch(segments),[segments]);
  return <svg viewBox={`0 0 ${GPX_SKETCH_WIDTH} ${GPX_SKETCH_HEIGHT}`}
    role="img" aria-label="Schema della traccia, senza mappa di sfondo"
    className="cb-gpx-photo-position__track cb-gpx-review-sketch">
    {shape.lines.map((line,i)=><path key={i} d={line} fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
  </svg>;
}
function summaryText(summary:GpxReviewSummary) {
  return `${GPX_KIND_LABELS[summary.kind]} · ${distance.format(summary.distanceM/1000)} km · ${summary.segmentCount} tratti`;
}

export function EditorialGpxReview({accountId}:{accountId:string}) {
  const [queue,setQueue]=useState<GpxReviewSummary[]|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const [detail,setDetail]=useState<GpxReviewDetail|null>(null);
  const [version,setVersion]=useState(0);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [blocked,setBlocked]=useState(false);
  const [decision,setDecision]=useState<GpxReviewDecision|null>(null);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const saveAttempt=useRef<AbortController|null>(null);
  const detailTitle=useRef<HTMLHeadingElement|null>(null);
  useEffect(()=>{ if(detail)detailTitle.current?.focus(); },[detail]);
  useEffect(()=>()=>{saveAttempt.current?.abort();},[]);
  const showError=(value:unknown)=>{
    const permission=value instanceof GpxReviewError&&value.kind==='permission';
    if(permission){setBlocked(true);setQueue([]);setSelected(null);setDetail(null);}
    setError(value instanceof Error?value.message:'Impossibile completare l’operazione.');
  };
  useEffect(()=>{
    const request=new AbortController();
    void listGpxReviewQueue(accountId,request.signal).then(result=>{
      if(!request.signal.aborted)setQueue(result);
    }).catch(value=>{if(!request.signal.aborted)showError(value);});
    return()=>request.abort();
  },[accountId,version]);
  useEffect(()=>{
    if(!selected)return;
    const request=new AbortController();
    void getGpxReviewDetail(accountId,selected,request.signal).then(result=>{
      if(!request.signal.aborted)setDetail(result);
    }).catch(value=>{if(!request.signal.aborted)showError(value);});
    return()=>request.abort();
  },[accountId,selected]);
  function select(id:string|null){
    if(id!==null&&id===selected)return;
    setError('');setNotice('');setDecision(null);setNote('');setDetail(null);setSelected(id);
  }
  function refresh(){
    select(null);setQueue(null);setBlocked(false);setVersion(v=>v+1);
  }
  async function save(){
    if(!detail||!decision||!note.trim()||saveAttempt.current)return;
    const request=new AbortController();
    saveAttempt.current=request;
    setBusy(true);setError('');setNotice('');
    try {
      const result=await saveGpxReview(accountId,detail.summary.id,decision,note,request.signal);
      if(request.signal.aborted)return;
      setQueue(items=>items?.filter(item=>item.id!==detail.summary.id)??null);
      select(null);
      setNotice(decision==='rejected'?'Traccia non approvata.':
        result.publiclyShared?'Traccia approvata e condivisa come richiesto dall’autore.':'Traccia approvata. Rimane privata.');
      setVersion(v=>v+1);
    }catch(value){
      if(!request.signal.aborted){
        // A lost response is not evidence that the server left the record unchanged.
        showError(value);setDetail(null);setDecision(null);
      }
    }finally{
      if(saveAttempt.current===request)saveAttempt.current=null;
      if(!request.signal.aborted)setBusy(false);
    }
  }

  return <section aria-label="Tracce da controllare">
    <p>Qui arrivano soltanto le tracce con anomalie. Quelle coerenti vengono approvate automaticamente.</p>
    <button type="button" className="btn btn-light" onClick={refresh} disabled={busy}>Ricarica la coda</button>
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
    {!queue&&!error&&<p role="status">Caricamento delle tracce…</p>}
    {!blocked&&queue?.length===0&&<p>Nessuna traccia da controllare.</p>}
    {!blocked&&queue?.length===100&&<p>Sono mostrate le prime 100 tracce, dalla meno recente.</p>}
    {!blocked&&queue&&queue.length>0&&<div className="cb-org-admin__cols">
      <ul className="cb-editorial-catalog__list" aria-label="Tracce in revisione">
        {queue.map(item=><li key={item.id}>
          <button type="button" className={selected===item.id?'btn btn-accent':'btn btn-light'} aria-pressed={selected===item.id}
            disabled={busy} onClick={()=>select(item.id)}>
            <span>{item.title}<br/><small>{summaryText(item)} · {date.format(new Date(item.createdAt))}</small></span>
          </button>
        </li>)}
      </ul>
      {selected&&!detail&&!error&&<p role="status">Caricamento del dettaglio…</p>}
      {detail&&<article className="cb-editorial-catalog__form">
        <h2 tabIndex={-1} ref={detailTitle}>{detail.summary.title}</h2>
        <p>{summaryText(detail.summary)} · {detail.summary.pointCount} punti</p>
        {(detail.gainM!==null||detail.lossM!==null)&&<p>
          {detail.gainM!==null&&`Salita: ${detail.gainM} m`}{detail.gainM!==null&&detail.lossM!==null&&' · '}
          {detail.lossM!==null&&`Discesa: ${detail.lossM} m`}
        </p>}
        {detail.description&&<p className="cb-gpx-review-description">{detail.description}</p>}
        <h3>Perché è qui</h3>
        <ul>{reasons(detail.summary.reasons).map((reason,index)=><li key={index}>{reason}</li>)}</ul>
        <Sketch segments={detail.segments}/>
        <p><small>Schema per la revisione, non utilizzabile per orientarsi.</small></p>
        <p>Il salvataggio e la condivisione sono separati: una traccia approvata resta privata senza il consenso dell’autore.</p>
        <div className="ac-savebar">
          <button type="button" className="btn btn-accent" disabled={busy} aria-pressed={decision==='approved'}
            onClick={()=>setDecision('approved')}>Approva</button>
          <button type="button" className="btn btn-light" disabled={busy} aria-pressed={decision==='rejected'}
            onClick={()=>setDecision('rejected')}>Non approvare</button>
        </div>
        {decision&&<form onSubmit={event=>{event.preventDefault();void save();}}>
          <label>Motivazione della decisione
            <textarea required value={note} maxLength={1000} rows={3} disabled={busy} onChange={event=>setNote(event.target.value)}/>
          </label>
          <button type="submit" className="btn btn-accent" disabled={busy||!note.trim()}>
            {busy?'Salvataggio…':decision==='approved'?'Conferma approvazione':'Conferma mancata approvazione'}
          </button>{' '}
          <button type="button" className="btn btn-light" disabled={busy} onClick={()=>{setDecision(null);setNote('');}}>Annulla</button>
        </form>}
      </article>}
    </div>}
  </section>;
}
