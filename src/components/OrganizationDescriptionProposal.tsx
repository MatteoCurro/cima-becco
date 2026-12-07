import { useEffect, useRef, useState, type FormEvent } from 'react';
import { type ClaimScope } from '../lib/organizationClaimRequest';
import { getProposal, saveProposal, type Proposal } from '../lib/organizationDescriptionProposal';

import {DescriptionSubmissionAccessError,readOwnDescriptionSubmission,sendDescriptionSubmission,type Submission} from '../lib/organizationDescriptionReview';

import { dossierManagementHref } from '../lib/editorialNavigation';
import { EditorialField } from './EditorialFields';

const LABELS:Record<Submission['status'],string>={
  submitted:'In revisione',adopted:'Adottata nel CMS, non pubblicata automaticamente',
  rejected:'Respinta',superseded:'Sostituita da un invio più recente',
};

export function OrganizationDescriptionProposal({kind,atlasId,accountId,view='inline'}:
    ClaimScope & {accountId:string;view?:'inline'|'launcher'|'workspace'}) {
  const workspace=view==='workspace';
  const [loaded,setLoaded]=useState(false);
  const [proposal,setProposal]=useState<Proposal|null>(null);
  const [submission,setSubmission]=useState<Submission|null>(null);
  const [confirmSend,setConfirmSend]=useState(false);
  const [draft,setDraft]=useState('');
  const [opened,setOpened]=useState(workspace);
  const [message,setMessage]=useState('');
  const [stale,setStale]=useState(false);
  const [pending,setPending]=useState(false);
  const active=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    active.current=controller;
    void getProposal({kind,atlasId},accountId,controller.signal).then(result=>{
      if(!controller.signal.aborted) {
        setProposal(result);setDraft(result?.description ?? '');
        if(workspace && result) readSubmission();
      }
    }).catch(()=>{ /* No edit controls if the scoped service is unavailable. */ })
      .finally(()=>{if(!controller.signal.aborted)setLoaded(true);});
    function readSubmission(){
      void readOwnDescriptionSubmission({kind,atlasId},accountId,controller.signal).then(result=>{
        if(!controller.signal.aborted)setSubmission(result);
      }).catch(()=>{});
    }
    if(view==='inline') readSubmission();
    return ()=>{controller.abort();active.current=null;};
  },[kind,atlasId,accountId,view,workspace]);

  function deny(notice='L’incarico non è più attivo. Nessuna modifica salvata.') {
    setProposal(null);setDraft('');setStale(false);
    if(workspace){setSubmission(null);setConfirmSend(false);}
    else setOpened(false);
    setMessage(notice);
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

  async function send() {
    const controller=active.current;
    if(!controller||!proposal||stale||!confirmSend||inFlight.current||proposal.revision<1||draft.trim()!==proposal.description)return;
    inFlight.current=true;setPending(true);setMessage('');
    try {
      const result=await sendDescriptionSubmission({kind,atlasId},accountId,proposal,controller.signal);
      if(!controller.signal.aborted){setSubmission(result);setConfirmSend(false);}
    }catch(error){if(!controller.signal.aborted){
      const notice=error instanceof Error?error.message:'Invio non confermato.';
      if(workspace && error instanceof DescriptionSubmissionAccessError) deny(notice);
      else setMessage(notice);
    }}
    finally{inFlight.current=false;if(!controller.signal.aborted)setPending(false);}
  }
  if(view==='launcher')return proposal
    ? <a className="cb-dossier-manage-trigger" href={dossierManagementHref({kind,atlasId})}>Gestisci scheda</a>
    : null;
  if(!proposal&&!submission){
    if(message)return <p role="status">{message}</p>;
    if(!workspace)return null;
    return <p role="status">{loaded?'Non risulta un incarico attivo per questa scheda.':'Verifica dell’incarico in corso…'}</p>;
  }
  return <section className={workspace?"cb-organization-claim cb-private-board":"cb-organization-claim"} aria-label="Bozza di descrizione della scheda">
    <h3>Bozza di descrizione</h3>
    <p>Salva una bozza privata o inviala alla redazione. Nessuna di queste azioni modifica il sito.</p>
    {submission && <p role="status">Ultimo invio, versione {submission.revision}: {LABELS[submission.status]}.</p>}
    {message && <p role="status">{message}</p>}
    {proposal && (!opened ? <button type="button" onClick={()=>setOpened(true)}>Apri la bozza</button> : <form onSubmit={submit}>
      <EditorialField field="description" label="Testo della proposta" rows={5} required
        value={draft} disabled={pending} onChange={value => { setDraft(value); setConfirmSend(false); }} />
      {stale ? <button className="btn btn-light" type="button" disabled={pending} onClick={()=>void reload()}>Carica la versione salvata</button>
        : <button className="btn btn-accent" type="submit" disabled={pending || !draft.trim() || draft.trim()===proposal.description}>Salva la bozza</button>}
      {proposal.revision>0 && <details open={stale}>
        <summary>Versione salvata {proposal.revision}</summary><p>{proposal.description}</p>
      </details>}
    </form>)}
    {opened && proposal && proposal.revision>0 && draft.trim()===proposal.description &&
     !(submission?.current_assignment && submission.revision===proposal.revision) && !stale &&
      (confirmSend ? <div>
        <p>Invii alla redazione la versione salvata {proposal.revision} per questa scheda?</p>
        <button className="btn btn-accent" type="button" disabled={pending} onClick={()=>void send()}>Conferma invio alla redazione</button>{' '}
        <button className="btn btn-light" type="button" disabled={pending} onClick={()=>setConfirmSend(false)}>Annulla invio</button>
      </div> : <button className="btn btn-light" type="button" disabled={pending} onClick={()=>setConfirmSend(true)}>Invia la proposta alla redazione</button>)}
  </section>;
}
