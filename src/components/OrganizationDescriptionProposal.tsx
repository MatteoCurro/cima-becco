import { useEffect, useRef, useState, type FormEvent } from 'react';
import { type ClaimScope } from '../lib/organizationClaimRequest';
import { getProposal, saveProposal, type Proposal } from '../lib/organizationDescriptionProposal';

export function OrganizationDescriptionProposal({kind,atlasId,accountId}: ClaimScope & {accountId:string}) {
  const [proposal,setProposal]=useState<Proposal|null>(null);
  const [draft,setDraft]=useState('');
  const [opened,setOpened]=useState(false);
  const [message,setMessage]=useState('');
  const [stale,setStale]=useState(false);
  const [pending,setPending]=useState(false);
  const active=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    active.current=controller;
    void getProposal({kind,atlasId},accountId,controller.signal).then(result=>{
      if(!controller.signal.aborted) {setProposal(result);setDraft(result?.description ?? '');}
    }).catch(()=>{ /* No edit controls if the scoped service is unavailable. */ });
    return ()=>{controller.abort();active.current=null;};
  },[kind,atlasId,accountId]);

  function deny() {
    setProposal(null);setDraft('');setOpened(false);setStale(false);
    setMessage('L’incarico non è più attivo. Nessuna modifica salvata.');
  }

  async function submit(event:FormEvent) {
    event.preventDefault();
    const controller=active.current;
    const value=draft.trim();
    if (!controller || !proposal || stale || inFlight.current || !value || value.length>2000) return;
    inFlight.current=true; setPending(true);
    try {
      const result=await saveProposal({kind,atlasId},accountId,proposal,value,controller.signal);
      if(controller.signal.aborted) return;
      if(result.type==='saved') {
        setProposal(result.proposal);setDraft(result.proposal.description??'');
        setMessage('Bozza salvata. La descrizione pubblica non è cambiata.');
      } else if(result.type==='denied') deny();
      else if(result.type==='stale') {
        setMessage('C’è una versione più recente. Caricala per confrontarla con il testo che hai scritto.');setStale(true);
      } else if(result.type==='limit') setMessage('Limite delle versioni raggiunto. Nessuna modifica salvata.');
      else setMessage('Salvataggio non confermato. Il testo resta nel modulo.');
    } catch { if(!controller.signal.aborted) setMessage('Salvataggio non confermato. Il testo resta nel modulo.'); }
    finally {inFlight.current=false;if(!controller.signal.aborted)setPending(false);}
  }
  async function reload() {
    const controller=active.current;
    if(!controller || !proposal || inFlight.current) return;
    inFlight.current=true;setPending(true);
    try {
      const next=await getProposal({kind,atlasId},accountId,controller.signal);
      if(controller.signal.aborted) return;
      if(!next || next.assignment!==proposal.assignment) {deny();return;}
      setProposal(next);setStale(false);setMessage('Versione salvata aggiornata sotto il modulo. Il tuo testo non è stato sostituito.');
    } catch {if(!controller.signal.aborted)setMessage('Impossibile caricare la versione. Il tuo testo non è stato sostituito.');}
    finally {inFlight.current=false;if(!controller.signal.aborted)setPending(false);}
  }

  if(!proposal) return message?<p role="status">{message}</p>:null;
  return <section className="cb-organization-claim" aria-label="Bozza di descrizione della scheda">
    <h3>Bozza di descrizione</h3>
    <p>Salva una proposta privata per questa scheda. Non modifica il sito e non viene inviata alla redazione.</p>
    {message && <p role="status">{message}</p>}
    {!opened ? <button type="button" onClick={()=>setOpened(true)}>Apri la bozza</button> : <form onSubmit={submit}>
      <label>Testo della proposta
        <textarea required maxLength={2000} rows={5} value={draft} disabled={pending}
          onChange={event=>setDraft(event.target.value)} />
      </label>
      {stale ? <button type="button" disabled={pending} onClick={()=>void reload()}>Carica la versione salvata</button>
        : <button type="submit" disabled={pending || !draft.trim() || draft.trim()===proposal.description}>Salva la bozza</button>}
      {proposal.revision>0 && <details open={stale?undefined:true}>
        <summary>Versione salvata {proposal.revision}</summary><p>{proposal.description}</p>
      </details>}
    </form>}
  </section>;
}
