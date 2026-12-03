import { useEffect,useState } from 'react';
import { adapters,fieldDefinitions,getEntry,type Entry } from '../lib/editorialCms';
import { proposalQueue,reviewProposal,type Proposal } from '../lib/editorialProposals';
import {activeTarget} from '../lib/organizationClaims';

export function OrganizationProposalQueue(){
  const [rows,setRows]=useState<Proposal[]|null>(null);
  const [epoch,setEpoch]=useState(0);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    proposalQueue().then(data=>{if(current)setRows(data);}).catch(()=>{if(current)setMessage('Coda non disponibile.');});
    return()=>{current=false;};
  },[epoch]);
  return <section aria-labelledby="proposal-queue-title">
    <h2 id="proposal-queue-title">Correzioni proposte</h2>
    <p>L’approvazione crea una nuova revisione nel CMS, senza pubblicare automaticamente la scheda.</p>
    <button onClick={()=>{setRows(null);setMessage('');setEpoch(n=>n+1);}}>Aggiorna coda</button>
    {message&&<p role="status">{message}</p>}
    {rows===null&&!message&&<p role="status">Caricamento…</p>}
    {rows?.length===0&&<p>Nessuna proposta in revisione.</p>}
    <div className="cb-org-admin__cards">{rows?.map(row=><ProposalReview key={row.id} proposal={row} onReviewed={decision=>{
      setRows(prev=>prev?.filter(r=>r.id!==row.id)??null);setMessage(decision==='approved'?'Proposta approvata.':'Proposta respinta.');
    }}/>)}</div>
  </section>;
}
function ProposalReview({proposal,onReviewed}:{proposal:Proposal;onReviewed:(decision:'approved'|'rejected')=>void}){
  const [open,setOpen]=useState(false);
  const [targetName,setTargetName]=useState('');
  const [entry,setEntry]=useState<Entry|null|undefined>(undefined);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(false);
  useEffect(()=>{
    if(!open)return;
    let current=true;
    activeTarget(proposal.kind,proposal.atlas_id).then(async t=>{
      if(!t){if(current)setMessage('La scheda non è più attiva.');return;}
      const row=await getEntry(t);
      if(current){setTargetName(t.display_name);setEntry(row);}
    }).catch(()=>{if(current)setMessage('Impossibile verificare la revisione corrente.');});
    return()=>{current=false;};
  },[proposal,open]);
  const stale=entry!==undefined&&(entry?.revision_id??null)!==proposal.base_revision_id;
  return <article>
    <h3>{targetName||proposal.atlas_id}</h3>
    <p>{new Date(proposal.created_at).toLocaleDateString('it-IT')}</p>
    <button type="button" disabled={pending} aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{open?'Chiudi confronto':'Esamina proposta'}</button>
    {open&&<>
    <h4>Motivo o fonte del contributo</h4><pre>{proposal.note}</pre>
    {adapters[proposal.kind]?.fields.filter(key=>Object.hasOwn(proposal.patch,key)).map(key=><section key={key}>
      <h4>{fieldDefinitions[key].label}</h4>
      <div className="cb-org-admin__cols"><div><strong>Revisione corrente</strong><pre>{entry===undefined?'Verifica in corso':entry?.content[key]??'Nessun valore editoriale'}</pre></div>
        <div><strong>Proposta</strong><pre>{proposal.patch[key]??'Rimuovere il valore editoriale'}</pre></div></div>
    </section>)}
    {stale&&<p>La revisione di partenza non è più quella corrente. Non puoi approvare questa proposta così com’è.</p>}
    {message&&<p role="status">{message}</p>}
    <form onSubmit={async e=>{
      e.preventDefault();
      const decision=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
      const reason=String(new FormData(e.currentTarget).get('reason')??'').trim();
      if(pending||!reason||(decision!=='approved'&&decision!=='rejected')||(decision==='approved'&&(entry===undefined||stale)))return;
      setPending(true);setMessage('');
      try{await reviewProposal(proposal.id,decision,reason);onReviewed(decision);}
      catch(error){setMessage(error instanceof Error?error.message:'Operazione non riuscita.');}
      finally{setPending(false);}
    }}>
      <label>Motivazione privata<textarea name="reason" maxLength={1000} required rows={2} /></label>
      <button value="approved" disabled={pending||entry===undefined||stale}>Approva</button>
      <button value="rejected" disabled={pending}>Respingi</button>
    </form>
    </>}
  </article>;
}
