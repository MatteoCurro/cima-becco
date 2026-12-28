import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { canonicalClaimScope, readOwnClaim, sendOwnClaim, type ClaimAccess, type ClaimScope, type ClaimStatus } from '../lib/organizationClaimRequest';
import { DOSSIER_MANAGEMENT_ENABLED, dossierManagementHref } from '../lib/editorialNavigation';
import { OrganizationDescriptionProposal } from './OrganizationDescriptionProposal';
import './organizationClaimRequest.css';

const STATUS: Record<ClaimStatus, string> = {
  requested: 'Richiesta in verifica. La conferma dell’email non assegna la gestione.',
  approved: 'Richiesta approvata. L’esito non modifica automaticamente i dati pubblici.',
  rejected: 'Richiesta non approvata.',
  withdrawn: 'Richiesta ritirata.',
};

export function OrganizationClaimRequest({kind, atlasId}: ClaimScope) {
  const user = useAuthUser();
  if (!COMMUNITY_ACCOUNTS_READY || !user || !canonicalClaimScope({kind,atlasId})) return null;
  const key=user.id + ':' + kind + ':' + atlasId;
  return <><ClaimForAccount key={'claim:'+key} accountId={user.id} kind={kind} atlasId={atlasId} />
    {kind!=='refuge'&&<OrganizationDescriptionProposal key={'proposal:'+key} accountId={user.id} kind={kind} atlasId={atlasId}
      view={DOSSIER_MANAGEMENT_ENABLED?'launcher':'inline'} />}</>;
}

export function ClaimForAccount({kind, atlasId, accountId}: ClaimScope & {accountId: string}) {
  const [access, setAccess] = useState<ClaimAccess>();
  const [opened, setOpened] = useState(false);
  const [evidence, setEvidence] = useState('');
  const [message, setMessage] = useState('');
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const active = useRef<AbortController | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void readOwnClaim({kind,atlasId},accountId,controller.signal).then(result => {
      if (!controller.signal.aborted) setAccess(result);
    }).catch(() => {
      if (!controller.signal.aborted) setAccess({mode:'error'});
    });
    return () => { controller.abort(); active.current = null; };
  },[kind,atlasId,accountId,retry]);

  function refresh(notice: string) {
    setMessage(notice);
    setOpened(false);
    setLocked(true);
    setRetry(x => x + 1);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const controller = active.current;
    const note = evidence.trim();
    if (!controller || controller.signal.aborted || inFlight.current || locked ||
      access?.mode !== 'ready' || access.own || note.length < 10 || note.length > 1500) return;
    inFlight.current = true;
    setPending(true);
    setMessage('');
    try {
      const result = await sendOwnClaim({kind,atlasId},accountId,note,controller.signal);
      if (controller.signal.aborted) return;
      if (result === 'requested') {
        setEvidence(''); setOpened(false); setAccess({mode:'ready',own:{status:'requested'}});
      } else if (result === 'duplicate') refresh('Hai già inviato una richiesta per questa scheda.');
      else if (result === 'unverified') {
        setOpened(false); setEvidence(''); setAccess({mode:'unverified'});
      } else if (result === 'assigned') {
        setEvidence(''); setOpened(false); setLocked(true);
        setAccess({mode:'assigned'}); setMessage('Il tuo account ha già un incarico per questa scheda.');
      } else refresh('Invio non confermato. Controlla lo stato prima di riprovare.');
    } catch {
      if (!controller.signal.aborted) refresh('Invio non confermato. Controlla lo stato prima di riprovare.');
    } finally { inFlight.current = false; if (!controller.signal.aborted) setPending(false); }
  }

  if (!access || access.mode === 'inactive') return null;
  return <section className="cb-organization-claim" aria-label="Richiesta di gestione">
    <h3>Gestione della scheda</h3>
    {message && <p role="status">{message}</p>}
    {access.mode === 'error' ? <p role="alert">Impossibile verificare la gestione. <button type="button" onClick={()=>setRetry(x=>x+1)}>Riprova</button></p>
    : access.mode === 'assigned' ? <a href={dossierManagementHref({kind,atlasId})}>Gestisci la scheda</a>
    : access.mode === 'unverified' ? <p role="status">Conferma l’email del tuo account prima di inviare la richiesta.</p>
    : access.own ? <p role="status">{STATUS[access.own.status]}</p>
    : locked ? null
    : !opened ? <button type="button" onClick={()=>setOpened(true)}>Chiedi la gestione</button>
    : <form onSubmit={submit}>
      <p>Un amministratore verifica la delega. Non inserire recapiti personali, documenti o altri dati riservati.</p>
      <label>Prova di delega: breve testo o link alla fonte ufficiale
        <textarea required minLength={10} maxLength={1500} rows={3} value={evidence} disabled={pending}
          onChange={event=>setEvidence(event.target.value)} />
      </label>
      <button type="submit" disabled={pending || evidence.trim().length<10}>Invia richiesta</button>{' '}
      <button type="button" disabled={pending} onClick={()=>{setOpened(false);setEvidence('');}}>Annulla</button>
    </form>}
  </section>;
}
