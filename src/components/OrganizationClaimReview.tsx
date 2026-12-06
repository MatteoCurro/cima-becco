import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/api';
import type { Target } from '../lib/editorialCms';
import './organizationClaimReview.css';

const LIMIT = 20;
type Claim = { id: string; created_at: string; evidence_note: string };
type AccountMatch = { user_id: string; email: string };
type Review = { id: string; decision: 'approved'|'rejected'; note: string };
const EMPTY_REVIEW: Review = {id:'',decision:'approved',note:''};

/** Mount only after the parent site-admin check; remount on each active registry target. */
export function OrganizationClaimReview({target}:{target:Target}) {
  if (!target.active) return null;
  return <TargetClaimReview key={target.kind + ':' + target.atlas_id} target={target}/>;
}

function TargetClaimReview({target}:{target:Target}) {
  const [claims,setClaims] = useState<Claim[]>();
  const [queueError,setQueueError] = useState(false);
  const [review,setReview] = useState<Review>(EMPTY_REVIEW);
  const [epoch,setEpoch] = useState(0);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [email,setEmail] = useState('');
  const [account,setAccount] = useState<string>();
  const [reason,setReason] = useState('');
  const [confirmed,setConfirmed] = useState(false);

  useEffect(()=>{
    const controller = new AbortController();
    const load = async () => {
      try {
        const result = await supabase.from('cima_org_claims').select('id,created_at,evidence_note')
          .eq('kind',target.kind).eq('atlas_id',target.atlas_id).eq('status','requested')
          .order('created_at',{ascending:true}).order('id',{ascending:true}).limit(LIMIT+1).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (result.error || !Array.isArray(result.data)) throw new Error();
        setClaims(result.data);
      } catch {
        if (!controller.signal.aborted) setQueueError(true);
      }
    };
    void load();
    return ()=>controller.abort();
  },[target.kind,target.atlas_id,epoch]);

  function reload() { setQueueError(false); setClaims(undefined); setEpoch(x=>x+1); }

  async function submitReview(event:FormEvent) {
    event.preventDefault();
    if (busy || !review.note.trim() || !claims?.some(claim=>claim.id===review.id)) return;
    setBusy(true);setError('');setMessage('');
    try {
      const result = await supabase.rpc('cima_org_review_claim',{
        p_claim_id:review.id,p_decision:review.decision,p_review_note:review.note.trim(),p_role:'editor',
      });
      if (result.error?.code==='22023' && result.error.message==='active manager; use explicit reassignment') {
        setError('Questa scheda ha già un incarico incompatibile. Nessun incarico è stato sostituito.');
      } else if (result.error || !result.data) {
        setError('Revisione non confermata. Ricarica la coda prima di riprovare.');
        reload();
      } else {
        setMessage(review.decision==='approved'?'Richiesta approvata.':'Richiesta respinta.');
        setReview(EMPTY_REVIEW);reload();
      }
    } catch { setError('Revisione non confermata. Ricarica la coda prima di riprovare.'); reload(); }
    finally { setBusy(false); }
  }

  async function findAccount(event:FormEvent) {
    event.preventDefault();
    const address=email.trim();
    if (busy || address.length>254 || !/^[^@\s]+@[^@\s]+$/.test(address)) return;
    setBusy(true);setAccount(undefined);setConfirmed(false);setError('');setMessage('');
    try {
      const result = await supabase.rpc('cima_org_lookup_account',{p_email:address});
      if (result.error || !Array.isArray(result.data)) {
        setError('Verifica dell’account non disponibile.');
        return;
      }
      const matches = result.data as AccountMatch[];
      if (matches.length!==1 || !matches[0]?.user_id || matches[0]?.email?.toLowerCase()!==address.toLowerCase()) {
        setError('Nessuna corrispondenza univoca con un account verificato.');
        return;
      }
      setAccount(matches[0].user_id);
      setMessage('Account verificato.');
    } catch { setError('Verifica dell’account non disponibile.'); }
    finally { setBusy(false); }
  }

  async function assignProfile(event:FormEvent) {
    event.preventDefault();
    if (busy || !account || !confirmed || !reason.trim()) return;
    setBusy(true);setError('');setMessage('');
    try {
      const result = await supabase.rpc('cima_org_assign',{
        p_kind:target.kind,p_atlas_id:target.atlas_id,p_user_id:account,p_role:'editor',p_reason:reason.trim(),
      });
      if (result.error || !result.data) throw new Error();
      setAccount(undefined);setEmail('');setReason('');setConfirmed(false);
      setMessage('Gestione della scheda assegnata.');
    } catch {
      setAccount(undefined);setConfirmed(false);
      setError('Assegnazione non confermata. Verifica di nuovo l’account prima di riprovare.');
    } finally { setBusy(false); }
  }

  return <section className="cb-claim-review" aria-label="Gestione incarichi">
    <h3>Gestione incarichi</h3>
    <p>{target.display_name}. Le note non sono pubbliche. La verifica dell’account è riservata agli amministratori.</p>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    <section aria-label="Richieste in verifica">
      <h4>Richieste in verifica</h4>
      {queueError ? <p role="alert">Non è stato possibile leggere le richieste della scheda. <button type="button" onClick={reload}>Ricarica richieste</button></p>
        : !claims ? <p role="status">Caricamento delle richieste…</p>
        : <>
          {!claims.length && <p>Nessuna richiesta in verifica per questa scheda.</p>}
          {claims.length>LIMIT && <p>Sono mostrate le prime 20 richieste. Le successive compaiono dopo la revisione.</p>}
          {claims.slice(0,LIMIT).map(claim=><article key={claim.id}>
            <p>Ricevuta il <time dateTime={claim.created_at}>{new Date(claim.created_at).toLocaleDateString('it-IT')}</time></p>
            <p className="cb-claim-review__note">{claim.evidence_note}</p>
            {review.id!==claim.id ? <button type="button" disabled={busy} onClick={()=>setReview({...EMPTY_REVIEW,id:claim.id})}>Esamina richiesta</button>
              : <form onSubmit={submitReview}>
                <label>Esito<select disabled={busy} value={review.decision} onChange={event=>setReview({...review,decision:event.target.value==='approved'?'approved':'rejected'})}>
                  <option value="approved">Approva</option><option value="rejected">Respingi</option>
                </select></label>
                {review.decision==='approved' && <p>L’approvazione assegna la gestione di questa scheda.</p>}
                <label>Motivo della decisione<textarea disabled={busy} required maxLength={1000} value={review.note} onChange={event=>setReview({...review,note:event.target.value})}/></label>
                <button disabled={busy || !review.note.trim()}>Conferma esito</button>
                <button type="button" disabled={busy} onClick={()=>setReview(EMPTY_REVIEW)}>Annulla</button>
              </form>}
          </article>)}
        </>}
    </section>
    <section aria-label="Assegnazione diretta">
      <h4>Assegnazione diretta della gestione</h4>
      <p>Gli incarichi già assegnati non cambiano.</p>
      <form onSubmit={findAccount}>
        <label>Email esatta di un account già verificato<input type="email" autoComplete="off" required maxLength={254} disabled={busy} value={email}
          onChange={event=>{setEmail(event.target.value);setAccount(undefined);setReason('');setConfirmed(false);setMessage('');setError('');}}/></label>
        <button disabled={busy}>Verifica account</button>
      </form>
      {account && <form onSubmit={assignProfile}>
        <label>Motivo dell’assegnazione<textarea required maxLength={1000} disabled={busy} value={reason} onChange={event=>setReason(event.target.value)}/></label>
        <label><input type="checkbox" required disabled={busy} checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> Confermo che questo account deve poter gestire la scheda di {target.display_name}.</label>
        <button disabled={busy || !confirmed || !reason.trim()}>Assegna gestione scheda</button>
      </form>}
    </section>
  </section>;
}
