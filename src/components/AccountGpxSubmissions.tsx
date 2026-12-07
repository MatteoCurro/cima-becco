import {useEffect,useRef,useState} from 'react';
import {listMyGpxSubmissions,makeMyGpxPrivate,type GpxSubmissionSummary} from './gpxContributionApi';

const STATUS = {
  pending:'Da controllare', approved:'Approvata', rejected:'Non approvata', withdrawn:'Ritirata',
} as const;
const ACTIVITY = {hike:'Escursione',trail:'Trail running',ferrata:'Ferrata'} as const;
const formatDate=new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'Europe/Rome'});

type State = {kind:'loading'|'unavailable'} | {kind:'ready';items:GpxSubmissionSummary[]};

export function AccountGpxSubmissions({accountId}:{accountId:string}) {
  const [state,setState]=useState<State>({kind:'loading'});
  const [attempt,setAttempt]=useState(0);
  const [change,setChange]=useState<{id:string;kind:'working'|'done'|'error'}|null>(null);
  const mutation=useRef<AbortController|null>(null);
  useEffect(()=>()=>{mutation.current?.abort();mutation.current=null;},[accountId]);
  useEffect(()=>{
    const controller=new AbortController();
    void listMyGpxSubmissions(accountId,controller.signal).then(items=>{
      if(!controller.signal.aborted)setState({kind:'ready',items});
    }).catch(()=>{
      if(!controller.signal.aborted)setState({kind:'unavailable'});
    });
    return()=>controller.abort();
  },[accountId,attempt]);

  async function makePrivate(item:GpxSubmissionSummary) {
    if(item.status!=='approved'||!item.publicId||mutation.current)return;
    const controller=new AbortController();
    mutation.current=controller;
    setChange({id:item.id,kind:'working'});
    try {
      await makeMyGpxPrivate(accountId,item.id,controller.signal);
      if(controller.signal.aborted)return;
      setState(current=>current.kind!=='ready'?current:{
        kind:'ready',items:current.items.map(row=>row.id===item.id?{...row,publicId:null}:row),
      });
      setChange({id:item.id,kind:'done'});
    } catch {
      if(!controller.signal.aborted)setChange({id:item.id,kind:'error'});
    } finally {
      if(mutation.current===controller)mutation.current=null;
    }
  }

  return <section className="ac-card" aria-label="Le mie tracce GPX">
    <h2 className="ac-h2">Le mie tracce GPX</h2>
    <p>Qui trovi lo stato delle tracce che hai salvato. Una traccia privata non compare nell’Atlante.</p>
    <a className="ac-btn soft" href={import.meta.env.BASE_URL+'#import'}>Importa un GPX</a>
    {state.kind==='loading'&&<p role="status">Caricamento delle tue tracce…</p>}
    {state.kind==='unavailable'&&<p role="alert">Non riesco a leggere le tue tracce. Verifica di aver confermato l’email.{' '}
      <button type="button" className="ac-btn soft" onClick={()=>{setState({kind:'loading'});setAttempt(i=>i+1);}}>Riprova</button>
    </p>}
    {state.kind==='ready'&&(state.items.length===0 ? <p>Non hai ancora salvato tracce GPX.</p> :
      <ul className="cb-my-content__assignments">{state.items.map(item=><li key={item.id}>
        <strong>{item.title}</strong>
        <small>{ACTIVITY[item.category]} · {STATUS[item.status]} · {' '}
          <time dateTime={item.createdAt}>{formatDate.format(new Date(item.createdAt))}</time>
          {' · '}{item.publicId?'Condivisione community attiva':'Non condivisa'}
        </small>
        {item.status==='approved'&&item.publicId&&<button type="button" className="ac-btn soft"
          disabled={change?.kind==='working'} onClick={()=>void makePrivate(item)}>
          {change?.id===item.id&&change.kind==='working'?'Cambio in corso…':'Rendi privata'}
        </button>}
        {change?.id===item.id&&change.kind==='done'&&<small role="status">La traccia ora è privata. Resta nel tuo storico.</small>}
        {change?.id===item.id&&change.kind==='error'&&<small role="alert">Non riesco a confermare il cambio. Aggiorna lo storico o riprova.</small>}
      </li>)}</ul>)}
  </section>;
}
