import { useEffect,useRef,useState } from 'react';
import { changeBoardPublication, PRIVATE_BOARD_PUBLICATION_READY, readBoardPublication,
  type BoardPublicationAction,type BoardPublicationState } from '../lib/privateBoardPublication';
import type { BoardScope } from '../lib/privateOrganizationBoard';

type Props=BoardScope&{assignment:string;id:string;revision:number;disabled:boolean;hidePublish?:boolean;onPending?:(pending:boolean)=>void};

export function OrganizationBoardPublicationControls(props:Props){
  if(!PRIVATE_BOARD_PUBLICATION_READY)return null;
  return <ScopedPublication key={`${props.assignment}:${props.id}:${props.revision}`} {...props}/>;
}

function ScopedPublication({kind,atlasId,assignment,id,revision,disabled,hidePublish,onPending}:Props){
  const [state,setState]=useState<BoardPublicationState|null>(null);
  const [confirmation,setConfirmation]=useState<BoardPublicationAction|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<{status:'status'|'alert';text:string}|null>(null);
  const control=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  useEffect(()=>{
    const next=new AbortController();
    control.current=next;
    void readBoardPublication({kind,atlasId,assignment,id},next.signal).then(result=>{
      if(!next.signal.aborted&&result.status==='ok')setState(result.state);
    }).catch(()=>{ /* The publication UI stays closed until state is known. */ });
    return()=>{next.abort();control.current=null;};
  },[kind,atlasId,assignment,id]);

  async function checkAgain(){
    const active=control.current;
    if(!active||inFlight.current)return;
    inFlight.current=true;setBusy(true);
    try{
      const answer=await readBoardPublication({kind,atlasId,assignment,id},active.signal);
      if(active.signal.aborted)return;
      setState(answer.status==='ok'?answer.state:null);
      if(answer.status!=='ok')setMessage({status:'alert',text:'Stato della pubblicazione non disponibile per questo incarico.'});
      else setMessage(answer.state.draftRevision===revision?null:{status:'alert',text:'La bozza è cambiata. Riaprila per vedere la versione corrente.'});
    }catch{if(!active.signal.aborted)setMessage({status:'alert',text:'Stato della pubblicazione non disponibile.'});}
    finally{inFlight.current=false;if(!active.signal.aborted)setBusy(false);}
  }
  async function commitAction(){
    const active=control.current, action=confirmation, seen=state;
    if(!active||!action||!seen||seen.draftRevision!==revision||disabled||inFlight.current)return;
    inFlight.current=true;setBusy(true);onPending?.(true);setConfirmation(null);setMessage(null);
    const key={kind,atlasId,assignment,id};
    let answer:Awaited<ReturnType<typeof changeBoardPublication>>={status:'unknown'};
    try{
      try{answer=await changeBoardPublication(key,seen,action,active.signal);}catch{ /* Reread below. */ }
      if(active.signal.aborted)return;
      if(answer.status==='denied'){
        setState(null);setMessage({status:'alert',text:'L’incarico non consente più questa operazione.'});return;
      }
      const conflicted=answer.status==='stale';
      if(answer.status!=='ok'){
        try{answer=await readBoardPublication(key,active.signal);}catch{answer={status:'unknown'};}
      }
      if(active.signal.aborted)return;
      setState(answer.status==='ok'?answer.state:null);
      const synced=answer.status==='ok'&&answer.state.enabled&&
        answer.state.publicationGeneration===seen.publicationGeneration+1&&answer.state.publishedRevision===(action==='publish'?seen.draftRevision:null);
      if(!conflicted&&synced){
        setMessage({status:'status',text:action==='publish'?'Versione pubblicata nel dossier.':'Pubblicazione ritirata dal dossier.'});
        window.dispatchEvent(new CustomEvent('cb-organization-board-public-changed',{detail:{kind,atlasId}}));
      }else if(conflicted){
        setMessage({status:'alert',text:'La bozza o la pubblicazione è cambiata. Verifica la versione corrente prima di riprovare.'});
      }else{
        setMessage({status:'alert',text:'Operazione non confermata. Controlla lo stato prima di riprovare.'});
      }
    }finally{
      inFlight.current=false;
      if(!active.signal.aborted){setBusy(false);onPending?.(false);}
    }
  }

  if(!state?.enabled&&!message&&!busy)return null;
  if(hidePublish&&state?.publishedRevision===null&&!message&&!busy){
    return <p className="cb-private-board__status">Bozza privata</p>;
  }
  const canAct=!disabled&&!busy&&state?.draftRevision===revision;
  return <section className="cb-private-board__publication" aria-label="Pubblicazione della bacheca" aria-busy={busy}>
    <h4>Pubblicazione</h4>
    {state?.enabled&&(state.publishedRevision===null
      ? <p>Questo contenuto non è ancora visibile sulla scheda.</p>
      : <p>La versione pubblicata è visibile sulla scheda. Salvare una bozza non aggiorna la versione pubblica.</p>)}
    {busy&&<p role="status">Controllo della pubblicazione…</p>}
    {message&&<p role={message.status}>{message.text}</p>}
    {confirmation&&state?.enabled ? <div role="group" aria-label={confirmation==='publish'?'Conferma pubblicazione':'Conferma ritiro'}>
      <p>{confirmation==='publish'?`La versione salvata ${revision} sarà leggibile nel dossier. Verifica che il testo non contenga dati personali.`:
        'La versione pubblicata non sarà più restituita dalla bacheca. La bozza resta privata.'}</p>
      <button className="btn btn-accent" type="button" disabled={!canAct} onClick={()=>void commitAction()}>
        {confirmation==='publish'?'Conferma pubblicazione':'Conferma ritiro'}
      </button>
      <button className="btn btn-light" type="button" onClick={()=>setConfirmation(null)}>Annulla</button>
    </div>:<div className="cb-private-board__actions">
      {state?.enabled&&state.canPublish&&!hidePublish&&<button className="btn btn-accent" type="button" disabled={!canAct} onClick={()=>setConfirmation('publish')}>Pubblica</button>}
      {state?.enabled&&state.canWithdraw&&<button className="btn btn-light" type="button" disabled={!canAct} onClick={()=>setConfirmation('withdraw')}>Ritira</button>}
      {message?.status==='alert'&&<button className="btn btn-light" type="button" disabled={busy} onClick={()=>void checkAgain()}>Controlla pubblicazione</button>}
    </div>}
  </section>;
}
