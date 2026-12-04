import {useEffect,useRef,useState,type FormEvent} from 'react';
import {type Target,type Entry} from '../lib/editorialCms';
import {listDescriptionSubmissions,reviewDescriptionSubmission,type PendingProposal} from '../lib/organizationDescriptionReview';

export function OrganizationDescriptionReview({target,entry,busy,onBusy,onAdopt}:{target:Target;entry:Entry|null;busy:boolean;onBusy:(busy:boolean)=>void;onAdopt:(entry:Entry)=>void}) {
  const [rows,setRows]=useState<PendingProposal[]|null>(null);
  const [selected,setSelected]=useState<PendingProposal|null>(null);
  const [note,setNote]=useState('');
  const [action,setAction]=useState<'adopt'|'reject'>('adopt');
  const [confirmed,setConfirmed]=useState(false);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(false);
  const [stale,setStale]=useState(false);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>{
    const c=new AbortController();active.current=c;
    void listDescriptionSubmissions(target,c.signal).then(result=>{if(!c.signal.aborted)setRows(result);}).catch(()=>{});
    return()=>{c.abort();active.current=null;};
  },[target]);
  async function submit(event:FormEvent) {
    event.preventDefault();
    const c=active.current;
    if(!c||!selected||busy||pending||stale||!confirmed||(action==='adopt'&&!selected.can_adopt))return;
    setPending(true);onBusy(true);setMessage('');
    const id=selected.id;
    try{
      const changed=await reviewDescriptionSubmission(target,selected,action,entry,note,c.signal);
      if(c.signal.aborted)return;
      if(changed)onAdopt(changed);
      setMessage(changed?'Adottata come revisione privata. Nessuna pubblicazione.':'Proposta respinta.');
      setRows(rows=>rows?.filter(row=>row.id!==id)??null);
      setSelected(null);setNote('');setConfirmed(false);
    }catch(error){if(!c.signal.aborted){setStale(true);setMessage(error instanceof Error?error.message:'Esito non confermato.');}}
    finally{if(!c.signal.aborted){setPending(false);onBusy(false);}}
  }
  if(!rows)return null;
  return <section aria-label="Proposte di descrizione">
    <h4>Proposte di descrizione</h4>
    {message&&<p role="status">{message}</p>}
    {!rows.length&&<p>Nessuna proposta in revisione.</p>}
    {rows.length===30&&<p>Sono mostrate le prime 30 proposte. Riapri la scheda dopo la revisione.</p>}
    <ul>{rows.map((row,i)=><li key={row.id}><button type="button" disabled={busy||pending||stale}
      onClick={()=>{setSelected(row);setAction(row.can_adopt?'adopt':'reject');setNote('');setConfirmed(false);}}>
      Esamina proposta {i+1}
    </button></li>)}</ul>
    {selected&&<form onSubmit={submit}>
      <p>Revisione amministrativa corrente</p><pre>{entry?.content.description||'Nessuna bozza di descrizione'}</pre>
      <p>Testo proposto</p><pre>{selected.description}</pre>
      {!selected.can_adopt&&<p>Non adottabile: l’incarico o la bozza non è più corrente.</p>}
      <label>Decisione sulla proposta <select value={action} disabled={pending||stale} onChange={event=>{setAction(event.target.value==='reject'?'reject':'adopt');setConfirmed(false);}}>
        <option value="adopt" disabled={!selected.can_adopt}>Adotta come revisione privata</option><option value="reject">Respingi</option>
      </select></label>
      <label>Nota amministrativa privata <textarea value={note} maxLength={1000} disabled={pending||stale} onChange={event=>setNote(event.target.value)} /></label>
      <label><input type="checkbox" checked={confirmed} disabled={pending||stale} onChange={event=>setConfirmed(event.target.checked)} /> Confermo la decisione, senza pubblicare.</label>
      <button disabled={busy||pending||stale||!confirmed||(action==='adopt'&&!selected.can_adopt)}>Conferma decisione sulla proposta</button>
    </form>}
  </section>;
}
