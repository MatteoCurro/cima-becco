import { useEffect, useState, type FormEvent } from 'react';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { useAuthUser } from '../lib/auth';
import { activeTarget, claimStatus, ownClaims, requestClaim, type Claim, type OrganizationKind } from '../lib/organizationClaims';
import { AuthModal } from './AuthModal';
import './organizationClaims.css';

export function OrganizationClaimPanel({ kind, atlasId }: {kind: OrganizationKind; atlasId: string}) {
  const user = useAuthUser();
  if (!COMMUNITY_ACCOUNTS_READY) return null;
  return <ClaimForm key={kind + ':' + atlasId + ':' + (user?.id ?? 'guest')} kind={kind} atlasId={atlasId} user={user?.id} />;
}

function ClaimForm({kind, atlasId, user}: {kind: OrganizationKind; atlasId: string; user?: string}) {
  const [available,setAvailable] = useState(false);
  const [claims,setClaims] = useState<Claim[] | null>(null);
  const [login,setLogin] = useState(false);
  const [busy,setBusy] = useState(false);
  const [note,setNote] = useState('');
  const [feedback,setFeedback] = useState('');
  useEffect(() => {
    let current = true;
    activeTarget(kind,atlasId).then(async target => {
      if (!current || !target) return;
      setAvailable(true);
      if (user) {
        const rows = await ownClaims(user,kind,atlasId);
        if (current) setClaims(rows);
      }
    }).catch(() => { if (current) setFeedback('Verifica non disponibile in questo momento.'); });
    return () => { current = false; };
  },[kind,atlasId,user]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user || busy || note.trim().length < 10) return;
    setBusy(true);setFeedback('');
    try {
      await requestClaim(kind,atlasId,note.trim());
      setNote('');
      setFeedback('Richiesta inviata.');
      setClaims(null);
      setClaims(await ownClaims(user,kind,atlasId));
    } catch { setFeedback('Non è stato possibile aggiornare lo stato. Ricarica per verificare prima di inviare di nuovo.'); }
    finally { setBusy(false); }
  }
  if (!available) return null;
  const last = claims?.[0];
  return <section className="cb-org-claims" aria-label="Gestione scheda">
    <h3>Gestisci questa scheda</h3>
    {!user ? <><p>Rappresenti questa organizzazione? Accedi per chiedere di gestire la scheda.</p>
      <button type="button" onClick={()=>setLogin(true)}>Accedi</button>
      {login && <AuthModal onClose={()=>setLogin(false)} />}</> : <>
      {last && <p>Ultima richiesta: <strong>{claimStatus[last.status]}</strong></p>}
      {claims && (!last || !['requested','approved'].includes(last.status)) && <form onSubmit={submit}>
        <label>Come possiamo verificare che rappresenti l’organizzazione?
          <textarea value={note} onChange={e=>setNote(e.target.value)} minLength={10} maxLength={1500} required rows={4} />
        </label>
        <p>Solo l’amministrazione può leggere questa nota. Indica un ruolo e, se possibile, un riferimento sul sito ufficiale. Non inviare documenti, password o dati sensibili.</p>
        <button disabled={busy || note.trim().length < 10}>Invia richiesta</button>
      </form>}
      {feedback && <p role="status">{feedback}</p>}
    </>}
  </section>;
}
